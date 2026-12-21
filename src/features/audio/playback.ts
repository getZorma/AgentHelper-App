/**
 * Zentraler Wiedergabe-Manager: Es spielt immer höchstens eine Sache (Vorlesen einer Antwort oder eigene
 * Aufnahme). Jede Wiedergabe hat einen `key` (z. B. `speech:123`, `audio:<id>`), über den die Bausteine ihren
 * Zustand abfragen. `play()` liefert ein Promise, das mit dem Ende der Wiedergabe auflöst – damit lässt sich
 * später der Gesprächsmodus bauen (vorlesen → danach wieder zuhören).
 *
 * Unterbrechungen: Pausiert das System die Wiedergabe (Anruf, Kopfhörer abgezogen, andere App), wechselt der
 * Zustand auf `paused` und man kann fortsetzen. Startet eine Aufnahme, wird die Wiedergabe beendet.
 */
import { createAudioPlayer, type AudioPlayer, type AudioSource, type AudioStatus } from 'expo-audio';
import { Platform } from 'react-native';
import { create } from 'zustand';
import { useShallow } from 'zustand/react/shallow';

import { onRecordingChange, isRecordingActive, setMode } from './audioMode';
import { audioStrings } from './strings';

export type PlaybackPhase = 'idle' | 'loading' | 'playing' | 'paused' | 'error';
export type PlayOutcome = 'finished' | 'stopped' | 'error';

type PlaybackState = {
  key: string | null;
  phase: PlaybackPhase;
  /** Sekunden. */
  position: number;
  /** Sekunden (0 = unbekannt). */
  duration: number;
  error: string | null;
};

const idle: PlaybackState = { key: null, phase: 'idle', position: 0, duration: 0, error: null };

export const usePlaybackStore = create<PlaybackState>()(() => idle);

export type PlayRequest = {
  key: string;
  /** Liefert die Quelle (z. B. nach dem Laden in den Cache). Darf werfen – die Meldung wird angezeigt. */
  source: () => Promise<AudioSource>;
  /** Wiedergabetempo (0,5 … 2). */
  rate?: number;
  /**
   * Anzeige auf dem Sperrbildschirm / in der Mediensteuerung (nur nativ). Braucht auf Android den
   * Wiedergabe-Dienst des Config-Plugins (`enableBackgroundPlayback: true`) – derzeit aus, daher ungenutzt.
   */
  lockScreen?: { title: string; artist?: string };
  /** Bekannte Dauer in Sekunden, bis der Player sie selbst kennt. */
  durationHint?: number;
  /** Fehlermeldung, wenn die Quelle geladen wurde, aber nicht abspielbar ist. */
  playbackError?: string;
};

type Session = {
  token: number;
  key: string;
  player: AudioPlayer | null;
  started: boolean;
  userPaused: boolean;
  notPlayingCount: number;
  rate: number;
  rateApplied: boolean;
  lockScreen: boolean;
  playbackError: string;
  loadTimer: ReturnType<typeof setTimeout> | null;
  resolve: (o: PlayOutcome) => void;
  removeListener: (() => void) | null;
};

const LOAD_TIMEOUT_MS = 30_000;
let session: Session | null = null;
let counter = 0;

function set(patch: Partial<PlaybackState>) {
  usePlaybackStore.setState(patch);
}

function release(s: Session) {
  if (s.loadTimer) clearTimeout(s.loadTimer);
  s.loadTimer = null;
  s.removeListener?.();
  s.removeListener = null;
  const p = s.player;
  s.player = null;
  if (!p) return;
  try {
    p.pause();
  } catch {
    // schon freigegeben
  }
  if (s.lockScreen) {
    try {
      p.clearLockScreenControls();
    } catch {
      // egal
    }
  }
  try {
    p.remove();
  } catch {
    // egal
  }
}

function finish(s: Session, outcome: PlayOutcome, error?: string) {
  if (session !== s) return;
  session = null;
  release(s);
  if (outcome === 'error') set({ key: s.key, phase: 'error', position: 0, duration: 0, error: error ?? null });
  else set(idle);
  s.resolve(outcome);
}

function onStatus(s: Session, st: AudioStatus) {
  if (session !== s) return;
  if (st.error) {
    finish(s, 'error', s.playbackError);
    return;
  }
  if (st.didJustFinish) {
    finish(s, 'finished');
    return;
  }
  if (st.isLoaded && !s.rateApplied && s.player && s.rate !== 1) {
    s.rateApplied = true;
    try {
      s.player.shouldCorrectPitch = true;
      s.player.setPlaybackRate(s.rate, 'high');
    } catch {
      // Tempo ist Komfort
    }
  }
  let phase = usePlaybackStore.getState().phase;
  if (st.playing) {
    s.started = true;
    if (s.loadTimer) {
      clearTimeout(s.loadTimer);
      s.loadTimer = null;
    }
    phase = 'playing';
    s.notPlayingCount = 0;
  } else if (s.started && !st.isBuffering) {
    // Gestartet, aber nicht mehr am Spielen: selbst pausiert – oder vom System (Anruf, Kopfhörer weg). Kurze
    // Aussetzer (z. B. direkt nach dem Start) erst nach mehreren Meldungen als Pause werten.
    s.notPlayingCount++;
    if (s.userPaused || s.notPlayingCount >= 3) phase = 'paused';
  }
  set({
    phase,
    position: Number.isFinite(st.currentTime) ? st.currentTime : 0,
    duration: st.duration > 0 && Number.isFinite(st.duration) ? st.duration : usePlaybackStore.getState().duration,
  });
}

/**
 * Spielt eine Quelle ab und beendet vorher jede andere Wiedergabe.
 * Löst mit `finished` (zu Ende gespielt), `stopped` (abgebrochen/ersetzt) oder `error` auf. Wirft nie.
 */
export function play(req: PlayRequest): Promise<PlayOutcome> {
  stop();
  const token = ++counter;
  return new Promise<PlayOutcome>((resolve) => {
    const s: Session = {
      token,
      key: req.key,
      player: null,
      started: false,
      userPaused: false,
      notPlayingCount: 0,
      rate: clampRate(req.rate ?? 1),
      rateApplied: false,
      lockScreen: false,
      playbackError: req.playbackError ?? audioStrings().playbackFailed,
      loadTimer: null,
      resolve,
      removeListener: null,
    };
    session = s;
    set({ key: req.key, phase: 'loading', position: 0, duration: req.durationHint ?? 0, error: null });

    void (async () => {
      let source: AudioSource;
      try {
        source = await req.source();
      } catch (e) {
        finish(s, 'error', e instanceof Error && e.message ? e.message : s.playbackError);
        return;
      }
      if (session !== s) return;
      if (isRecordingActive()) {
        finish(s, 'stopped');
        return;
      }
      await setMode('playback');
      if (session !== s) return;

      try {
        const p = createAudioPlayer(source, { updateInterval: 200 });
        s.player = p;
        const sub = p.addListener('playbackStatusUpdate', (st) => onStatus(s, st));
        s.removeListener = () => sub.remove();
        if (s.rate !== 1) {
          try {
            p.shouldCorrectPitch = true;
            p.setPlaybackRate(s.rate, 'high');
          } catch {
            // wird nach dem Laden erneut versucht
          }
        }
        if (req.lockScreen && Platform.OS !== 'web') {
          try {
            p.setActiveForLockScreen(true, { title: req.lockScreen.title, artist: req.lockScreen.artist });
            s.lockScreen = true;
          } catch {
            // Sperrbildschirm-Steuerung ist Komfort
          }
        }
        s.loadTimer = setTimeout(() => {
          if (session === s && !s.started) finish(s, 'error', s.playbackError);
        }, LOAD_TIMEOUT_MS);
        p.play();
      } catch {
        finish(s, 'error', s.playbackError);
      }
    })();
  });
}

function clampRate(r: number): number {
  return Number.isFinite(r) ? Math.min(2, Math.max(0.5, r)) : 1;
}

/** Laufende Wiedergabe beenden (falls vorhanden). */
export function stop(): void {
  if (session) finish(session, 'stopped');
  else if (usePlaybackStore.getState().phase === 'error') set(idle);
}

export function pause(): void {
  const s = session;
  if (!s?.player) return;
  s.userPaused = true;
  try {
    s.player.pause();
  } catch {
    // egal
  }
  if (s.started) set({ phase: 'paused' });
}

export function resume(): void {
  const s = session;
  if (!s?.player) return;
  s.userPaused = false;
  void setMode('playback').then(() => {
    if (session !== s || !s.player) return;
    try {
      s.player.play();
    } catch {
      finish(s, 'error', s.playbackError);
    }
  });
}

export function seek(seconds: number): void {
  const p = session?.player;
  if (!p) return;
  void p.seekTo(Math.max(0, seconds)).catch(() => {});
}

/** Tempo der laufenden Wiedergabe ändern (z. B. wenn die Einstellung geändert wird). */
export function setRate(rate: number): void {
  const s = session;
  if (!s) return;
  s.rate = clampRate(rate);
  if (!s.player) return;
  try {
    s.player.setPlaybackRate(s.rate, 'high');
  } catch {
    // egal
  }
}

/** Aktuell aktiver Schlüssel (für Code außerhalb von React). */
export function currentKey(): string | null {
  return session?.key ?? null;
}

/** Wiedergabe-Zustand für einen Schlüssel; für alle anderen Schlüssel `idle`. */
export function usePlayback(key: string): PlaybackState {
  return usePlaybackStore(
    useShallow((st) => (st.key === key ? st : idle)),
  );
}

// Aufnahme hat Vorrang: Wiedergabe beenden, sobald das Mikrofon an ist.
onRecordingChange((active) => {
  if (active) stop();
});
