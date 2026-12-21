/**
 * Mikrofon im Eingabefeld des Chats.
 *
 * - Tippen = Diktat: Aufnahme mit Live-Pegel und Timer (Leiste über dem Eingabefeld), Haken → `/transcribe` →
 *   `onTranscript(text)`, X → verwerfen.
 * - Gedrückt halten = Sprachnachricht: Loslassen sendet, nach links wischen bricht ab (mit Haptik).
 *   Für Screenreader gibt es die Aktion „Sprachnachricht aufnehmen“ (dann mit Senden-/Verwerfen-Buttons).
 *
 * Die Leiste liegt absolut links neben dem Button und überdeckt das Eingabefeld; sie nimmt keine Berührungen an
 * (`pointerEvents="none"`), alle Bedienelemente liegen im eigenen Layout des Bausteins.
 */
import * as Haptics from 'expo-haptics';
import { useEffect, useRef, useState } from 'react';
import {
  AccessibilityInfo,
  ActivityIndicator,
  Platform,
  StyleSheet,
  View,
  useWindowDimensions,
  type AccessibilityActionEvent,
  type GestureResponderEvent,
  type LayoutChangeEvent,
  type ViewInstance,
} from 'react-native';

import { ApiError } from '@/api/client';
import { Icon, IconButton, Text } from '@/components/ui';
import { useLanguage } from '@/i18n/language';
import { useApi } from '@/state/session';
import { contentMaxWidth, useTheme } from '@/theme';

import { deleteLocalAudio } from './files';
import { formatDuration, formatLimit, spokenDuration } from './format';
import { toUploadFile } from './recordingOptions';
import { sendAudioMessage } from './send';
import { useAudioStrings } from './strings';
import { useRecorder, type AutoStopReason, type RecordingResult } from './useRecorder';
import { Waveform } from './Waveform';

export type ComposerMicProps = {
  onTranscript(text: string): void;
  disabled?: boolean;
};

type Mode = 'idle' | 'dictating' | 'transcribing' | 'voice' | 'voiceLocked';

/** Ab dieser Haltedauer wird aus dem Tippen eine Sprachnachricht. */
const HOLD_MS = 250;
/** So weit nach links wischen, um abzubrechen. */
const CANCEL_DX = 110;
/** Kürzere Sprachnachrichten werden verworfen. */
const MIN_VOICE_MS = 800;
const MIN_DICTATION_MS = 400;
const BUTTON = 40;

type Rectish = {
  getBoundingClientRect?: () => { left: number; width: number };
  parentElement?: Rectish | null;
  previousElementSibling?: Rectish | null;
};

function rect(el: Rectish | null | undefined): { left: number; width: number } | null {
  try {
    const r = el?.getBoundingClientRect?.();
    return r && Number.isFinite(r.left) ? r : null;
  } catch {
    return null;
  }
}
const GAP = 6;

function haptic(kind: 'start' | 'cancel' | 'send') {
  if (Platform.OS === 'web') return;
  const p =
    kind === 'start'
      ? Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium)
      : kind === 'cancel'
        ? Haptics.notificationAsync(Haptics.NotificationFeedbackType.Warning)
        : Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light);
  void p.catch(() => {});
}

export function ComposerMic({ onTranscript, disabled = false }: ComposerMicProps) {
  const s = useAudioStrings();
  const lang = useLanguage();
  const { colors, radius, spacing } = useTheme();
  const api = useApi();
  const win = useWindowDimensions();

  const [mode, setModeState] = useState<Mode>('idle');
  const [dx, setDx] = useState(0);
  const [hint, setHint] = useState<string | null>(null);
  const [layout, setLayout] = useState({ extent: 200, width: BUTTON });

  const modeRef = useRef<Mode>('idle');
  const gesture = useRef({
    startX: 0,
    holdTimer: null as ReturnType<typeof setTimeout> | null,
    /** Finger ist (noch) unten. */
    down: false,
    /** Sprachnachricht wurde durch Halten ausgelöst (Start läuft oder läuft schon). */
    holding: false,
    /** Aufnahme der Sprachnachricht läuft tatsächlich. */
    started: false,
    cancelArmed: false,
  });
  const abortRef = useRef<AbortController | null>(null);
  const hintTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const rootRef = useRef<ViewInstance>(null);
  const transcriptCb = useRef(onTranscript);

  const setMode = (m: Mode) => {
    modeRef.current = m;
    setModeState(m);
  };

  const showHint = (text: string) => {
    setHint(text);
    AccessibilityInfo.announceForAccessibility(text);
    if (hintTimer.current) clearTimeout(hintTimer.current);
    hintTimer.current = setTimeout(() => setHint(null), 2800);
  };

  const recorder = useRecorder({
    onAutoStop: (reason, result) => handleAutoStop(reason, result),
    onInterrupted: () => handleAutoStop('background', null),
  });
  const features = recorder.features;
  const unavailable = !features.speechToText;

  useEffect(() => {
    transcriptCb.current = onTranscript;
  });

  useEffect(() => {
    const g = gesture.current;
    return () => {
      if (g.holdTimer) clearTimeout(g.holdTimer);
      if (hintTimer.current) clearTimeout(hintTimer.current);
      abortRef.current?.abort();
    };
  }, []);

  // --- Diktat ---------------------------------------------------------------------------------------------------

  const transcribe = async (result: RecordingResult) => {
    setMode('transcribing');
    const controller = new AbortController();
    abortRef.current = controller;
    try {
      const { text } = await api.transcribe(toUploadFile(result.uri, 'dictation'), controller.signal);
      if (controller.signal.aborted) return;
      setMode('idle');
      if (text?.trim()) transcriptCb.current(text.trim());
      else showHint(s.nothingRecognized);
    } catch (e) {
      if (controller.signal.aborted) return;
      setMode('idle');
      if (e instanceof ApiError && e.kind === 'aborted') return;
      showHint(e instanceof ApiError && e.message ? e.message : s.transcribeFailed);
    } finally {
      if (abortRef.current === controller) abortRef.current = null;
      deleteLocalAudio(result.uri);
    }
  };

  const startDictation = async () => {
    measure();
    setMode('dictating');
    const ok = await recorder.start();
    if (!ok) {
      if (modeRef.current === 'dictating') setMode('idle');
      return;
    }
    if (modeRef.current !== 'dictating') {
      // Inzwischen abgebrochen.
      await recorder.cancel();
    }
  };

  const finishDictation = async () => {
    if (modeRef.current !== 'dictating') return;
    const result = await recorder.stop();
    if (!result || result.durationMs < MIN_DICTATION_MS) {
      deleteLocalAudio(result?.uri);
      setMode('idle');
      if (result) showHint(s.tooShort);
      return;
    }
    await transcribe(result);
  };

  const cancelActive = async () => {
    abortRef.current?.abort();
    abortRef.current = null;
    setMode('idle');
    await recorder.cancel();
  };

  // --- Sprachnachricht ------------------------------------------------------------------------------------------

  const startVoice = async (locked: boolean) => {
    measure();
    setMode(locked ? 'voiceLocked' : 'voice');
    const ok = await recorder.start();
    if (!ok) {
      gesture.current.holding = false;
      if (modeRef.current === 'voice' || modeRef.current === 'voiceLocked') setMode('idle');
      return;
    }
    gesture.current.started = true;
    haptic('start');
    // Schon losgelassen, während die Aufnahme vorbereitet wurde?
    if (!locked && !gesture.current.down) {
      void finishVoice(gesture.current.cancelArmed);
    }
  };

  const finishVoice = async (cancel: boolean) => {
    const m = modeRef.current;
    if (m !== 'voice' && m !== 'voiceLocked') return;
    gesture.current.holding = false;
    gesture.current.started = false;
    setDx(0);
    setMode('idle');
    if (cancel) {
      await recorder.cancel();
      haptic('cancel');
      return;
    }
    const result = await recorder.stop();
    if (!result || result.durationMs < MIN_VOICE_MS) {
      deleteLocalAudio(result?.uri);
      showHint(s.holdHint);
      return;
    }
    haptic('send');
    sendAudioMessage({ kind: 'voice', uri: result.uri, durationMs: result.durationMs });
  };

  // --- Automatisch beendet (Limit, Größe, Hintergrund, Unterbrechung, Fehler) -------------------------------------

  function handleAutoStop(reason: AutoStopReason, result: RecordingResult | null) {
    const m = modeRef.current;
    const limitText =
      reason === 'limit' ? s.limitReached(formatLimit(Math.round(recorder.limitMs / 1000), lang)) : reason === 'size' ? s.sizeReached : null;
    if (m === 'dictating') {
      if (result && result.durationMs >= MIN_DICTATION_MS && reason !== 'error') {
        if (limitText) showHint(limitText);
        void transcribe(result);
        return;
      }
      deleteLocalAudio(result?.uri);
      setMode('idle');
      if (reason === 'error') showHint(s.recordFailed);
      return;
    }
    if (m === 'voice' || m === 'voiceLocked') {
      gesture.current.holding = false;
      gesture.current.started = false;
      setDx(0);
      setMode('idle');
      // Im Hintergrund / bei Unterbrechung hält niemand mehr den Finger drauf → verwerfen.
      if (result && (reason === 'limit' || reason === 'size') && result.durationMs >= MIN_VOICE_MS) {
        if (limitText) showHint(limitText);
        sendAudioMessage({ kind: 'voice', uri: result.uri, durationMs: result.durationMs });
        return;
      }
      deleteLocalAudio(result?.uri);
      if (result && reason === 'error') showHint(s.recordFailed);
      return;
    }
    deleteLocalAudio(result?.uri);
  }

  // --- Gesten ---------------------------------------------------------------------------------------------------

  const blockedReason = (): string | null => {
    if (disabled) return null;
    if (unavailable) return s.micUnavailable;
    return null;
  };

  const onGrant = (e: GestureResponderEvent) => {
    const g = gesture.current;
    g.startX = e.nativeEvent.pageX;
    g.down = true;
    g.holding = false;
    g.started = false;
    g.cancelArmed = false;
    if (disabled || unavailable || modeRef.current !== 'idle') return;
    if (g.holdTimer) clearTimeout(g.holdTimer);
    g.holdTimer = setTimeout(() => {
      g.holdTimer = null;
      if (!g.down) return;
      g.holding = true;
      void startVoice(false);
    }, HOLD_MS);
  };

  const onMove = (e: GestureResponderEvent) => {
    const g = gesture.current;
    if (!g.holding) return;
    const d = Math.min(0, e.nativeEvent.pageX - g.startX);
    const armed = d <= -CANCEL_DX;
    if (armed !== g.cancelArmed) {
      g.cancelArmed = armed;
      if (armed) haptic('cancel');
    }
    setDx(Math.max(d, -CANCEL_DX * 1.4));
  };

  const onRelease = () => {
    const g = gesture.current;
    g.down = false;
    if (g.holdTimer) {
      clearTimeout(g.holdTimer);
      g.holdTimer = null;
    }
    if (g.holding) {
      // Start läuft evtl. noch – dann beendet startVoice selbst, sobald die Aufnahme steht.
      if (g.started && modeRef.current === 'voice') void finishVoice(g.cancelArmed);
      return;
    }
    // Kurzes Tippen
    if (disabled) return;
    const blocked = blockedReason();
    if (blocked) {
      showHint(blocked);
      return;
    }
    if (modeRef.current === 'idle') void startDictation();
  };

  const onTerminate = () => {
    const g = gesture.current;
    g.down = false;
    if (g.holdTimer) clearTimeout(g.holdTimer);
    g.holdTimer = null;
    if (g.holding && modeRef.current === 'voice') void finishVoice(true);
  };

  const onAccessibilityAction = (e: AccessibilityActionEvent) => {
    if (disabled) return;
    const blocked = blockedReason();
    if (blocked) {
      showHint(blocked);
      return;
    }
    if (modeRef.current !== 'idle') return;
    if (e.nativeEvent.actionName === 'activate') void startDictation();
    if (e.nativeEvent.actionName === 'longpress') void startVoice(true);
  };

  // --- Darstellung ----------------------------------------------------------------------------------------------

  /**
   * Breite der Leiste: bis zum linken Rand des Eingabefelds (das Element vor dem Container des Bausteins,
   * über die DOM-artige Element-API von RN bzw. im Web direkt). Ersatzweise bis zum Rand der Inhaltsspalte.
   */
  const measure = (width?: number) => {
    const el = rootRef.current as unknown as Rectish | null;
    if (!el) return;
    const own = rect(el);
    const field = rect(el.parentElement?.previousElementSibling);
    if (own && field && own.left - field.left >= 120) {
      setLayout({ extent: own.left - field.left, width: width ?? own.width });
      return;
    }
    rootRef.current?.measureInWindow((x, _y, w) => {
      if (!Number.isFinite(x)) return;
      const columnLeft = Math.max(0, (win.width - contentMaxWidth) / 2);
      setLayout({ extent: Math.max(160, x - columnLeft - 8 - GAP), width: width ?? w });
    });
  };

  const onLayout = (e: LayoutChangeEvent) => measure(e.nativeEvent.layout.width);

  const barExtent = layout.extent;

  const active = mode !== 'idle';
  const showBar = active;
  const isVoice = mode === 'voice' || mode === 'voiceLocked';
  const armed = isVoice && dx <= -CANCEL_DX;
  const paused = recorder.phase === 'paused';

  const barContent = (() => {
    if (mode === 'transcribing') {
      return (
        <View style={styles.barRow}>
          <ActivityIndicator color={colors.primary} size="small" />
          <Text variant="label" color="textMuted" numberOfLines={1}>
            {s.transcribing}
          </Text>
        </View>
      );
    }
    return (
      <View style={styles.barRow}>
        <View style={[styles.dot, { backgroundColor: paused ? colors.textSubtle : colors.danger }]} />
        <Text variant="label" color="text" style={styles.timer} accessibilityLabel={spokenDuration(recorder.durationMs, lang)}>
          {formatDuration(recorder.durationMs)}
        </Text>
        {mode === 'voice' ? (
          <View style={[styles.slide, { transform: [{ translateX: dx * 0.5 }] }]}>
            <Icon name="chevron-right" size={14} color={armed ? 'danger' : 'textSubtle'} style={{ transform: [{ scaleX: -1 }] }} />
            <Text variant="caption" color={armed ? 'danger' : 'textMuted'} numberOfLines={1}>
              {armed ? s.releaseToCancel : s.slideToCancel}
            </Text>
          </View>
        ) : (
          <Waveform levels={recorder.levels} bars={28} height={24} muted={paused} style={styles.wave} />
        )}
      </View>
    );
  })();

  return (
    <View ref={rootRef} onLayout={onLayout} style={styles.root}>
      {showBar ? (
        <View
          pointerEvents="none"
          accessibilityLiveRegion="polite"
          style={[
            styles.bar,
            {
              left: -barExtent,
              right: layout.width + GAP,
              backgroundColor: armed ? colors.dangerSoft : colors.surface,
              borderColor: armed ? colors.danger : colors.border,
              borderRadius: radius.xl,
              paddingHorizontal: spacing.md,
            },
          ]}
        >
          {barContent}
        </View>
      ) : null}

      {hint ? (
        <View
          pointerEvents="none"
          accessibilityLiveRegion="polite"
          style={[styles.hint, { backgroundColor: colors.text, borderRadius: radius.md }]}
        >
          <Text variant="caption" style={{ color: colors.background }}>
            {hint}
          </Text>
        </View>
      ) : null}

      {mode === 'dictating' || mode === 'transcribing' || mode === 'voiceLocked' ? (
        <>
          <IconButton
            testID="chat-mic-cancel"
            icon="close"
            size="sm"
            variant="plain"
            accessibilityLabel={mode === 'voiceLocked' ? s.voiceLockedCancel : s.dictationCancel}
            onPress={() => void cancelActive()}
          />
          <IconButton
            testID="chat-mic"
            icon={mode === 'voiceLocked' ? 'send' : 'check'}
            size="sm"
            variant="filled"
            loading={mode === 'transcribing' || recorder.phase === 'starting'}
            accessibilityLabel={mode === 'voiceLocked' ? s.voiceLockedSend : s.dictationStop}
            onPress={() => void (mode === 'voiceLocked' ? finishVoice(false) : finishDictation())}
          />
        </>
      ) : (
        <View
          testID="chat-mic"
          accessible
          accessibilityRole="button"
          accessibilityLabel={s.micLabel}
          accessibilityHint={unavailable ? s.micUnavailable : s.micHint}
          accessibilityState={{ disabled: disabled || unavailable }}
          accessibilityActions={[{ name: 'activate' }, { name: 'longpress', label: s.micActionVoice }]}
          onAccessibilityAction={onAccessibilityAction}
          onStartShouldSetResponder={() => true}
          onMoveShouldSetResponder={() => false}
          onResponderTerminationRequest={() => !gesture.current.holding}
          onResponderGrant={onGrant}
          onResponderMove={onMove}
          onResponderRelease={onRelease}
          onResponderTerminate={onTerminate}
          style={[
            styles.mic,
            {
              borderRadius: radius.full,
              backgroundColor: isVoice ? (armed ? colors.danger : colors.primary) : 'transparent',
              opacity: disabled || unavailable ? 0.4 : 1,
              transform: isVoice ? [{ translateX: dx }, { scale: 1.35 }] : undefined,
            },
            Platform.OS === 'web' ? ({ cursor: disabled ? 'default' : 'pointer', userSelect: 'none' } as object) : null,
          ]}
        >
          <Icon
            name={isVoice ? (armed ? 'trash' : 'mic-filled') : unavailable ? 'mic-off' : 'mic'}
            size={22}
            color={isVoice ? colors.onPrimary : 'text'}
          />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  root: { flexDirection: 'row', alignItems: 'center', gap: GAP },
  mic: { width: BUTTON, height: BUTTON, alignItems: 'center', justifyContent: 'center' },
  bar: {
    position: 'absolute',
    bottom: -2,
    height: 44,
    borderWidth: StyleSheet.hairlineWidth,
    justifyContent: 'center',
    overflow: 'hidden',
  },
  barRow: { flexDirection: 'row', alignItems: 'center', gap: 10 },
  dot: { width: 10, height: 10, borderRadius: 5 },
  timer: { fontVariant: ['tabular-nums'], minWidth: 44 },
  wave: { flex: 1 },
  slide: { flex: 1, flexDirection: 'row', alignItems: 'center', justifyContent: 'flex-end', gap: 4 },
  hint: {
    position: 'absolute',
    bottom: BUTTON + 10,
    right: 0,
    width: 240,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
});
