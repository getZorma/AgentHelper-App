/**
 * Gemeinsame Aufnahme-Logik für Diktat, Sprachnachricht und lange Aufnahme.
 *
 * - Berechtigung (mit Erklärung), Audio-Modus, AAC/m4a mono 48 kbit/s, Pegel für die Wellenanzeige.
 * - Höchstdauer aus `me.features.maxAudioSeconds` (nativ zusätzlich über `record({ forDuration })`, damit das
 *   Limit auch im Hintergrund greift) und Größe gegen `maxAudioBytes`.
 * - Unterbrechungen (Anruf, andere App, Medienserver-Neustart), App im Hintergrund (ohne `background`)
 *   und Verlassen des Bildschirms beenden bzw. pausieren die Aufnahme sauber – nichts bleibt hängen.
 *
 * Bausteine für den späteren Gesprächsmodus: `start()`/`stop()` sind Promise-basiert und unabhängig von UI.
 */
import { useAudioRecorder, type RecordingStatus } from 'expo-audio';
import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { AppState, Platform } from 'react-native';

import type { Features } from '@/api/types';
import { useMe } from '@/state/me';

import { claimRecording, notifyRecording, setMode } from './audioMode';
import { adoptRecording, cleanupAudioCacheOnce, deleteLocalAudio, fileSize } from './files';
import { effectiveLimitMs, meteringToLevel, pushLevel } from './format';
import { ensureMicPermission } from './permissions';
import { SPEECH_BIT_RATE, speechRecordingOptions } from './recordingOptions';

export type RecorderPhase = 'idle' | 'starting' | 'recording' | 'paused' | 'stopping';

/** Warum eine Aufnahme ohne Zutun beendet wurde. */
export type AutoStopReason = 'limit' | 'size' | 'background' | 'error';

export type RecordingResult = {
  uri: string;
  durationMs: number;
  /** Bytes, falls bekannt (nativ). */
  size: number | null;
};

export type RecorderOptions = {
  /** Läuft bei gesperrtem Bildschirm / im Hintergrund weiter (lange Aufnahme). */
  background?: boolean;
  /**
   * Aufnahme wurde ohne Zutun beendet (Limit, Größe, App im Hintergrund, Fehler). `result` ist die bis dahin
   * aufgenommene Datei (oder `null`); der Aufrufer entscheidet, ob er sie nutzt oder löscht.
   */
  onAutoStop?: (reason: AutoStopReason, result: RecordingResult | null) => void;
  /** Das System hat die Aufnahme pausiert (z. B. Anruf). */
  onInterrupted?: () => void;
  /** Anzahl Pegelwerte für die Wellenanzeige. */
  levelHistory?: number;
};

export type RecorderState = {
  phase: RecorderPhase;
  durationMs: number;
  /** Aktueller Pegel 0 … 1. */
  level: number;
  /** Letzte Pegelwerte (älteste zuerst). */
  levels: number[];
  /** Vom System pausiert (Anruf o. Ä.). */
  interrupted: boolean;
  /** Wirksame Höchstdauer in ms. */
  limitMs: number;
};

const DEFAULT_FEATURES: Features = { speechToText: true, textToSpeech: true, maxAudioSeconds: 3600, maxAudioBytes: 26_214_400 };
const POLL_MS = 100;
/** So lange darf `isRecording` ausbleiben, bevor wir eine Unterbrechung annehmen. */
const INTERRUPT_GRACE_MS = 1200;

/** Server-Funktionen aus `GET /me` (mit Standardwerten, solange noch nicht geladen). */
export function useAudioFeatures(): Features & { loaded: boolean } {
  const { me } = useMe();
  return useMemo(() => ({ ...(me?.features ?? DEFAULT_FEATURES), loaded: !!me }), [me]);
}

export function useRecorder(options: RecorderOptions = {}) {
  const { background = false, levelHistory = 40 } = options;
  const features = useAudioFeatures();
  const recordingOptions = useMemo(() => speechRecordingOptions(), []);
  const recorder = useAudioRecorder(recordingOptions);

  const limitMs = effectiveLimitMs(features, SPEECH_BIT_RATE);
  const maxBytes = features.maxAudioBytes;

  const [state, setState] = useState<RecorderState>({
    phase: 'idle',
    durationMs: 0,
    level: 0,
    levels: [],
    interrupted: false,
    limitMs,
  });

  // Veränderliche Laufzeitdaten (nicht für das Rendern).
  const rt = useRef({
    phase: 'idle' as RecorderPhase,
    durationMs: 0,
    notRecordingSince: 0,
    interrupted: false,
    release: null as null | (() => void),
    poll: null as null | ReturnType<typeof setInterval>,
    levels: [] as number[],
    mounted: true,
    limitMs,
    maxBytes,
  });
  const callbacks = useRef(options);

  useEffect(() => {
    callbacks.current = options;
    rt.current.limitMs = limitMs;
    rt.current.maxBytes = maxBytes;
  });

  const update = useCallback((patch: Partial<RecorderState>) => {
    if (!rt.current.mounted) return;
    if (patch.phase) rt.current.phase = patch.phase;
    setState((prev) => ({ ...prev, ...patch }));
  }, []);

  const stopPolling = useCallback(() => {
    if (rt.current.poll) clearInterval(rt.current.poll);
    rt.current.poll = null;
  }, []);

  const releaseOwnership = useCallback(() => {
    if (rt.current.release) {
      rt.current.release();
      rt.current.release = null;
      notifyRecording(false);
    }
  }, []);

  /** Aufnahme beenden und Datei übernehmen. Gibt `null` zurück, wenn nichts aufgenommen wurde. */
  const finalize = useCallback(async (): Promise<RecordingResult | null> => {
    const r = rt.current;
    if (r.phase === 'idle' || r.phase === 'stopping') return null;
    if (r.phase === 'starting') {
      // Noch in der Berechtigungsabfrage / Vorbereitung: `start()` bricht dann selbst ab.
      update({ phase: 'idle' });
      return null;
    }
    r.phase = 'stopping';
    update({ phase: 'stopping' });
    stopPolling();
    let durationMs = r.durationMs;
    try {
      const st = recorder.getStatus();
      if (st.durationMillis > 0) durationMs = st.durationMillis;
    } catch {
      // Recorder evtl. schon freigegeben
    }
    let uri: string | null = null;
    try {
      await recorder.stop();
    } catch {
      // Datei kann trotzdem brauchbar sein
    }
    try {
      uri = recorder.uri ?? recorder.getStatus().url;
    } catch {
      uri = null;
    }
    releaseOwnership();
    void setMode('playback');
    r.phase = 'idle';
    r.durationMs = 0;
    r.levels = [];
    r.interrupted = false;
    update({ phase: 'idle', durationMs: 0, level: 0, levels: [], interrupted: false });
    if (!uri) return null;
    const adopted = adoptRecording(uri);
    return { uri: adopted, durationMs, size: fileSize(adopted) };
  }, [recorder, releaseOwnership, stopPolling, update]);

  const autoStop = useCallback(
    async (reason: AutoStopReason) => {
      const result = await finalize();
      callbacks.current.onAutoStop?.(reason, result);
      if (!callbacks.current.onAutoStop) deleteLocalAudio(result?.uri);
    },
    [finalize],
  );

  /** Aufnahme verwerfen (Datei löschen). */
  const cancel = useCallback(async () => {
    const result = await finalize();
    deleteLocalAudio(result?.uri);
  }, [finalize]);

  const tick = useCallback(() => {
    const r = rt.current;
    if (r.phase !== 'recording' && r.phase !== 'paused') return;
    let st;
    try {
      st = recorder.getStatus();
    } catch {
      void autoStop('error');
      return;
    }
    if (st.mediaServicesDidReset) {
      void autoStop('error');
      return;
    }
    r.durationMs = st.durationMillis;

    if (r.phase === 'recording') {
      if (st.isRecording) {
        r.notRecordingSince = 0;
        const level = meteringToLevel(st.metering);
        r.levels = pushLevel(r.levels, level, levelHistory);
        if (st.durationMillis >= r.limitMs) {
          void autoStop('limit');
          return;
        }
        if (r.maxBytes > 0 && st.fileSize > r.maxBytes * 0.97) {
          void autoStop('size');
          return;
        }
        update({ durationMs: st.durationMillis, level, levels: r.levels });
        return;
      }
      // Nicht mehr am Aufnehmen, obwohl wir es erwarten.
      const now = Date.now();
      if (!r.notRecordingSince) r.notRecordingSince = now;
      if (st.durationMillis >= r.limitMs - 1500) {
        // Natives Limit (forDuration) hat gegriffen.
        void autoStop('limit');
        return;
      }
      if (now - r.notRecordingSince > INTERRUPT_GRACE_MS) {
        r.interrupted = true;
        update({ phase: 'paused', interrupted: true, level: 0, durationMs: st.durationMillis });
        callbacks.current.onInterrupted?.();
      }
      return;
    }
    update({ durationMs: st.durationMillis, level: 0 });
  }, [autoStop, levelHistory, recorder, update]);

  // Statusmeldungen des nativen Recorders (Fehler, Medienserver-Neustart, natives Ende).
  useEffect(() => {
    const sub = recorder.addListener('recordingStatusUpdate', (status: RecordingStatus) => {
      const r = rt.current;
      if (r.phase !== 'recording' && r.phase !== 'paused') return;
      if (status.hasError || status.mediaServicesDidReset) void autoStop('error');
      else if (status.isFinished) void autoStop(r.durationMs >= r.limitMs - 1500 ? 'limit' : 'error');
    });
    return () => sub.remove();
  }, [autoStop, recorder]);

  const startPolling = useCallback(() => {
    stopPolling();
    rt.current.poll = setInterval(tick, POLL_MS);
  }, [stopPolling, tick]);

  /**
   * Aufnahme starten (fragt bei Bedarf nach der Berechtigung). Gibt `false` zurück, wenn es nicht geht.
   * Eine andere laufende Aufnahme der App wird dabei verworfen.
   */
  const start = useCallback(async (): Promise<boolean> => {
    const r = rt.current;
    if (r.phase !== 'idle') return false;
    r.phase = 'starting';
    update({ phase: 'starting', durationMs: 0, level: 0, levels: [], interrupted: false, limitMs: r.limitMs });
    const fail = () => {
      releaseOwnership();
      r.phase = 'idle';
      update({ phase: 'idle' });
      void setMode('playback');
      return false;
    };
    if (!(await ensureMicPermission())) return fail();
    if (!r.mounted || r.phase !== 'starting') return fail();

    r.release = claimRecording(() => void cancel());
    notifyRecording(true);
    cleanupAudioCacheOnce();
    await setMode(background ? 'recordBackground' : 'record');
    try {
      await recorder.prepareToRecordAsync();
      if (!r.mounted || r.phase !== 'starting') {
        try {
          await recorder.stop();
        } catch {
          // egal
        }
        return fail();
      }
      recorder.record({ forDuration: Math.max(1, Math.floor(r.limitMs / 1000)) });
    } catch (e) {
      if (__DEV__) console.warn('[audio] Aufnahme konnte nicht starten', e);
      return fail();
    }
    r.durationMs = 0;
    r.levels = [];
    r.notRecordingSince = 0;
    r.interrupted = false;
    update({ phase: 'recording' });
    startPolling();
    return true;
  }, [background, cancel, recorder, releaseOwnership, startPolling, update]);

  const pause = useCallback(() => {
    const r = rt.current;
    if (r.phase !== 'recording') return;
    try {
      recorder.pause();
    } catch {
      return;
    }
    update({ phase: 'paused', level: 0, interrupted: false });
  }, [recorder, update]);

  const resume = useCallback(async () => {
    const r = rt.current;
    if (r.phase !== 'paused') return;
    await setMode(background ? 'recordBackground' : 'record');
    try {
      // Ohne Optionen: das Limit von `forDuration` bleibt bestehen (Pausen zählen nicht).
      recorder.record();
    } catch {
      void autoStop('error');
      return;
    }
    r.notRecordingSince = 0;
    r.interrupted = false;
    update({ phase: 'recording', interrupted: false });
  }, [autoStop, background, recorder, update]);

  // App in den Hintergrund: ohne Hintergrund-Aufnahme sauber beenden (das System würde sie sonst abwürgen).
  useEffect(() => {
    if (background) return;
    const sub = AppState.addEventListener('change', (next) => {
      if (next === 'active') return;
      if (Platform.OS === 'web') return;
      const ph = rt.current.phase;
      if (ph === 'recording' || ph === 'paused') void autoStop('background');
    });
    return () => sub.remove();
  }, [autoStop, background]);

  // Bildschirm verlassen: laufende Aufnahme verwerfen.
  useEffect(() => {
    const r = rt.current;
    r.mounted = true;
    return () => {
      r.mounted = false;
      if (r.poll) clearInterval(r.poll);
      r.poll = null;
      if (r.phase !== 'idle') {
        r.phase = 'idle';
        try {
          void recorder.stop().catch(() => {});
        } catch {
          // schon freigegeben
        }
        try {
          deleteLocalAudio(recorder.uri);
        } catch {
          // egal
        }
        if (r.release) {
          r.release();
          r.release = null;
          notifyRecording(false);
        }
        void setMode('playback');
      }
    };
  }, [recorder]);

  return {
    ...state,
    limitMs,
    features,
    isActive: state.phase !== 'idle',
    start,
    stop: finalize,
    pause,
    resume,
    cancel,
  };
}

export type Recorder = ReturnType<typeof useRecorder>;
