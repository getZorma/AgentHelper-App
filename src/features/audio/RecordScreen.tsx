/**
 * Lange Aufnahme (Besprechung, Notiz, Gedanken): Start/Pause/Fortsetzen/Beenden mit Timer und Pegel, läuft bei
 * gesperrtem Bildschirm weiter. Danach Vorhören, optionale Notiz („Was soll damit passieren?“), Senden
 * (`POST /audio`, `kind: 'recording'`), „Später senden“ oder Verwerfen. Gesendet wird über den Chat-Store – schließt
 * man die Seite während des Sendens, läuft es im Chat weiter.
 *
 * Beim Senden wandert die Aufnahme in die gespeicherten Aufnahmen (`saved.ts`) und bleibt dort, bis der Server sie hat.
 * Scheitert das Hochladen, kann man sie mit „Später senden“ liegen lassen; die Startansicht listet alles „Noch nicht
 * Gesendete“ des Kontos (anhören, senden, löschen).
 */
import { Stack, useNavigation, usePreventRemove, useRouter } from 'expo-router';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, View } from 'react-native';

import { Button, ConfirmDialog, Header, Icon, IconButton, Screen, Text, TextField } from '@/components/ui';
import { useChatStore } from '@/features/chat/store';
import { useLanguage } from '@/i18n/language';
import { useChatScope } from '@/state/session';
import { useTheme } from '@/theme';

import { deleteLocalAudio } from './files';
import { formatDuration, formatLimit, spokenDuration } from './format';
import { pause as pausePlayback, play, resume as resumePlayback, stop as stopPlayback, usePlayback } from './playback';
import { removeSavedRecording, saveRecording, useSavedRecordings, type SavedRecording, savedUri } from './saved';
import { newClientId, retryAudioPending, sendAudioMessage, sendSavedRecording, type AudioSendOutcome } from './send';
import { useAudioStrings } from './strings';
import { useRecorder, type AutoStopReason, type RecordingResult } from './useRecorder';
import { Waveform } from './Waveform';

type Sending = { clientId: string; status: 'sending' | 'failed'; error?: string };
type Confirm = { kind: 'discard' } | { kind: 'leave'; action: () => void } | { kind: 'deleteSaved'; clientId: string };

export function RecordScreen() {
  const s = useAudioStrings();
  const lang = useLanguage();
  const { colors, spacing, radius } = useTheme();
  const router = useRouter();
  const navigation = useNavigation();
  const scope = useChatScope();
  const saved = useSavedRecordings(scope);
  // Dauerhaft speichern geht nur mit Dateisystem (nicht im Web) und angemeldet.
  const canSave = Platform.OS !== 'web' && !!scope;

  const [result, setResult] = useState<RecordingResult | null>(null);
  const [note, setNote] = useState('');
  const [notice, setNotice] = useState<string | null>(null);
  const [sending, setSending] = useState<Sending | null>(null);
  const [confirm, setConfirm] = useState<Confirm | null>(null);
  const [finished, setFinished] = useState(false);
  const resultRef = useRef<RecordingResult | null>(null);
  const sentRef = useRef(false);
  const mountedRef = useRef(true);

  const recorder = useRecorder({
    background: true,
    levelHistory: 48,
    onAutoStop: (reason, r) => onAutoStop(reason, r),
  });

  function keepResult(r: RecordingResult | null) {
    resultRef.current = r;
    setResult(r);
  }

  function onAutoStop(reason: AutoStopReason, r: RecordingResult | null) {
    if (reason === 'limit') setNotice(s.limitReached(formatLimit(Math.round(recorder.limitMs / 1000), lang)));
    else if (reason === 'size') setNotice(s.sizeReached);
    else setNotice(s.recordFailed);
    if (r && r.durationMs > 500) keepResult(r);
    else deleteLocalAudio(r?.uri);
  }

  const phase = recorder.phase;
  const recording = phase === 'recording' || phase === 'paused' || phase === 'starting' || phase === 'stopping';
  const previewKey = result ? `preview:${result.uri}` : 'preview:none';
  const preview = usePlayback(previewKey);

  // Aufräumen: ungesendete Aufnahme löschen, Vorhören stoppen.
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      stopPlayback();
      if (!sentRef.current) deleteLocalAudio(resultRef.current?.uri);
    };
  }, []);

  // Zurück/Wischen/Android-Zurück: bei laufender oder ungesendeter Aufnahme nachfragen.
  const guard = !finished && (recording || (!!result && !sending));
  usePreventRemove(guard, ({ data }) => {
    setConfirm({ kind: 'leave', action: () => navigation.dispatch(data.action) });
  });

  const close = () => {
    if (router.canGoBack()) router.back();
    else router.replace('/chat');
  };

  useEffect(() => {
    if (finished) close();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- nur beim Wechsel auf „fertig“
  }, [finished]);

  // --- Aktionen ---------------------------------------------------------------------------------------------------

  const onStart = async () => {
    setNotice(null);
    await recorder.start();
  };

  const onStop = async () => {
    const r = await recorder.stop();
    if (r && r.durationMs > 300) keepResult(r);
    else deleteLocalAudio(r?.uri);
  };

  /** Aufnahme aus der Vorschau dauerhaft ablegen (Notiz dabei). `null`, wenn das nicht geht. */
  const saveCurrent = (): SavedRecording | null => {
    const r = resultRef.current;
    if (!r || !scope) return null;
    const item = saveRecording({ clientId: newClientId(), scope, uri: r.uri, durationMs: r.durationMs, note });
    if (!item) return null;
    // Die Datei gehört jetzt den gespeicherten Aufnahmen – hier nichts mehr aufräumen.
    keepResult(null);
    setNote('');
    return item;
  };

  const track = ({ clientId, done }: { clientId: string; done: Promise<AudioSendOutcome> }) => {
    sentRef.current = true;
    setNotice(null);
    setSending({ clientId, status: 'sending' });
    void done.then((outcome) => {
      if (!mountedRef.current) return;
      if (outcome.ok) {
        // Erst nach dem nächsten Rendern schließen, wenn die Rückfrage-Sperre aufgehoben ist.
        setFinished(true);
      } else {
        setSending({ clientId, status: 'failed', error: outcome.error });
      }
    });
  };

  const onSend = () => {
    stopPlayback();
    // Erneut senden: gleiche clientId (der Server antwortet idempotent) – über den Eintrag im Chat oder, wenn der
    // inzwischen weg ist, über die gespeicherte Aufnahme.
    const failedId = sending?.status === 'failed' ? sending.clientId : null;
    if (failedId) {
      const retry = retryAudioPending(failedId);
      const again = retry ? { clientId: failedId, done: retry } : sendSavedRecording(failedId);
      if (again) return track(again);
    }
    const r = resultRef.current;
    if (!r) return;
    // Erst sichern, dann hochladen: So übersteht die Aufnahme Verbindungsabbruch, abgelaufene Sitzung und App-Ende.
    const item = saveCurrent();
    const started = item ? sendSavedRecording(item.clientId) : null;
    track(started ?? sendAudioMessage({ kind: 'recording', uri: r.uri, durationMs: r.durationMs, note: note.trim() || undefined }));
  };

  const onSendSaved = (clientId: string) => {
    stopPlayback();
    const started = sendSavedRecording(clientId);
    if (started) track(started);
  };

  /** „Später senden“: Aufnahme bleibt gespeichert, zurück zur Startansicht mit der Liste. */
  const onSaveForLater = () => {
    stopPlayback();
    if (sending) {
      // Schon gespeichert (beim Senden). Den fehlgeschlagenen Eintrag im Chat braucht es dann nicht mehr.
      useChatStore.getState().removePending(sending.clientId);
      setSending(null);
      setNotice(s.recordSavedNotice);
      return;
    }
    setNotice(saveCurrent() ? s.recordSavedNotice : s.recordSaveFailed);
  };

  const discard = async () => {
    setConfirm(null);
    stopPlayback();
    if (recording) await recorder.cancel();
    const r = resultRef.current;
    if (sending) {
      useChatStore.getState().removePending(sending.clientId);
      removeSavedRecording(sending.clientId);
    }
    sentRef.current = false;
    deleteLocalAudio(r?.uri);
    keepResult(null);
    setSending(null);
    setNote('');
    setNotice(null);
  };

  const onConfirm = async () => {
    const c = confirm;
    if (c?.kind === 'deleteSaved') {
      setConfirm(null);
      stopPlayback();
      useChatStore.getState().removePending(c.clientId);
      removeSavedRecording(c.clientId);
      return;
    }
    await discard();
    if (c?.kind === 'leave') c.action();
  };

  const togglePreview = () => {
    if (!result) return;
    if (preview.phase === 'playing') return pausePlayback();
    if (preview.phase === 'paused') return resumePlayback();
    if (preview.phase === 'loading') return;
    void play({ key: previewKey, source: async () => ({ uri: result.uri }), durationHint: result.durationMs / 1000 });
  };

  // --- Darstellung ------------------------------------------------------------------------------------------------

  const header = (
    <Header
      title={s.recordTitle}
      left={
        <IconButton
          icon="close"
          accessibilityLabel={s.recordClose}
          testID="recorder-close"
          onPress={() => (sending?.status === 'sending' ? close() : navigation.goBack())}
        />
      }
    />
  );

  let body: React.ReactNode;
  let footer: React.ReactNode = null;

  const failedIsSaved = sending?.status === 'failed' && saved.some((x) => x.clientId === sending.clientId);

  if (sending) {
    body = (
      <View style={[styles.center, { gap: spacing.lg }]}>
        {sending.status === 'sending' ? (
          <>
            <ActivityIndicator size="large" color={colors.primary} />
            <Text variant="heading" align="center" accessibilityLiveRegion="polite">
              {s.recordSending}
            </Text>
            <Text color="textMuted" align="center">
              {s.recordSendingHint}
            </Text>
          </>
        ) : (
          <>
            <Icon name="error" size={40} color="danger" />
            <Text variant="heading" align="center" accessibilityLiveRegion="polite">
              {s.recordSendFailed}
            </Text>
            {sending.error ? (
              <Text color="textMuted" align="center">
                {sending.error}
              </Text>
            ) : null}
            {failedIsSaved ? (
              <Text variant="caption" color="textSubtle" align="center">
                {s.recordSavedHint}
              </Text>
            ) : null}
          </>
        )}
      </View>
    );
    footer =
      sending.status === 'failed' ? (
        <View style={[styles.footer, { gap: spacing.sm, paddingBottom: spacing.lg }]}>
          <Button title={s.recordRetry} icon="retry" block onPress={onSend} testID="recorder-send" />
          {failedIsSaved ? (
            <Button title={s.recordSaveForLater} icon="clock" variant="secondary" block onPress={onSaveForLater} testID="recorder-later" />
          ) : null}
          <Button title={s.recordDiscard} variant="ghost" block onPress={() => setConfirm({ kind: 'discard' })} testID="recorder-cancel" />
        </View>
      ) : null;
  } else if (result && !recording) {
    const total = preview.duration > 0 ? preview.duration : result.durationMs / 1000;
    const progress = total > 0 ? Math.min(1, preview.position / total) : 0;
    const previewActive = preview.phase !== 'idle' && preview.phase !== 'error';
    body = (
      <View style={{ gap: spacing.xl, paddingTop: spacing.lg }}>
        {notice ? <Notice text={notice} /> : null}
        <View style={[styles.previewCard, { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radius.lg, padding: spacing.lg, gap: spacing.md }]}>
          <Text variant="heading">{s.recordReady}</Text>
          <View style={[styles.previewRow, { gap: spacing.md }]}>
            <IconButton
              icon={preview.phase === 'playing' ? 'pause' : 'play'}
              variant="tinted"
              loading={preview.phase === 'loading'}
              accessibilityLabel={preview.phase === 'playing' ? s.recordPreviewPause : s.recordPreview}
              onPress={togglePreview}
              testID="recorder-preview"
            />
            <View style={{ flex: 1, gap: spacing.xs }}>
              <View style={[styles.track, { backgroundColor: colors.surfaceMuted }]}>
                <View style={[styles.track, styles.fill, { backgroundColor: colors.primary, width: `${Math.round(progress * 1000) / 10}%` }]} />
              </View>
              <Text variant="caption" color="textMuted" style={styles.tabular}>
                {previewActive ? `${formatDuration(preview.position * 1000)} / ` : ''}
                {formatDuration(result.durationMs)}
              </Text>
            </View>
          </View>
        </View>
        <TextField
          label={s.noteLabel}
          placeholder={s.notePlaceholder}
          value={note}
          onChangeText={setNote}
          multiline
          maxLength={4000}
          testID="recorder-note"
        />
      </View>
    );
    footer = (
      <View style={[styles.footer, { gap: spacing.sm, paddingBottom: spacing.lg }]}>
        <Button title={s.recordSend} icon="send" block onPress={onSend} testID="recorder-send" />
        {canSave ? (
          <Button title={s.recordSaveForLater} icon="clock" variant="secondary" block onPress={onSaveForLater} testID="recorder-later" />
        ) : null}
        <Button title={s.recordDiscard} variant="ghost" block onPress={() => setConfirm({ kind: 'discard' })} testID="recorder-cancel" />
      </View>
    );
  } else if (recording) {
    const paused = phase === 'paused';
    body = (
      <View style={[styles.center, { gap: spacing.xl }]}>
        <View style={[styles.statusRow, { gap: spacing.sm }]}>
          <View style={[styles.dot, { backgroundColor: paused ? colors.textSubtle : colors.danger }]} />
          <Text variant="label" color="textMuted" accessibilityLiveRegion="polite">
            {recorder.interrupted ? s.interrupted : paused ? s.recordPaused : s.recordRecording}
          </Text>
        </View>
        <Text
          style={[styles.bigTimer, { color: colors.text }]}
          accessibilityRole="timer"
          accessibilityLabel={spokenDuration(recorder.durationMs, lang)}
        >
          {formatDuration(recorder.durationMs)}
        </Text>
        <Waveform levels={recorder.levels} bars={48} height={64} muted={paused} />
        <Text variant="caption" color="textSubtle" align="center">
          {recorder.interrupted ? s.interruptedHint : `${s.recordBackgroundHint} ${s.recordMax(formatLimit(Math.round(recorder.limitMs / 1000), lang))}.`}
        </Text>
      </View>
    );
    footer = (
      <View style={[styles.controls, { gap: spacing.xxl, paddingBottom: spacing.xl }]}>
        <RoundButton
          icon={paused ? 'mic-filled' : 'pause'}
          label={paused ? s.recordResume : s.recordPause}
          onPress={() => (paused ? void recorder.resume() : recorder.pause())}
          disabled={phase === 'starting' || phase === 'stopping'}
          testID="recorder-pause"
        />
        <RoundButton
          icon="stop"
          label={s.recordStop}
          primary
          onPress={() => void onStop()}
          disabled={phase === 'starting' || phase === 'stopping'}
          testID="recorder-stop"
        />
      </View>
    );
  } else {
    const unavailable = !recorder.features.speechToText;
    const intro = (
      <>
        <Text color="textMuted" align="center">
          {unavailable ? s.micUnavailable : s.recordIntro}
        </Text>
        {!unavailable ? (
          <Text variant="caption" color="textSubtle" align="center">
            {`${s.recordBackgroundHint} ${s.recordMax(formatLimit(Math.round(recorder.limitMs / 1000), lang))}.`}
          </Text>
        ) : null}
      </>
    );
    body = saved.length ? (
      <View style={{ gap: spacing.xl, paddingTop: spacing.lg }}>
        {notice ? <Notice text={notice} /> : null}
        <View style={{ gap: spacing.sm }} testID="recorder-saved">
          <Text variant="heading" accessibilityRole="header">
            {s.savedTitle}
          </Text>
          <Text variant="caption" color="textMuted">
            {s.savedHint}
          </Text>
          {saved.map((item) => (
            <SavedRow
              key={item.clientId}
              item={item}
              onSend={() => onSendSaved(item.clientId)}
              onDelete={() => setConfirm({ kind: 'deleteSaved', clientId: item.clientId })}
            />
          ))}
        </View>
        <View style={{ gap: spacing.sm }}>{intro}</View>
      </View>
    ) : (
      <View style={[styles.center, { gap: spacing.lg }]}>
        {notice ? <Notice text={notice} /> : null}
        <Icon name="waveform" size={48} color="primaryText" />
        {intro}
      </View>
    );
    footer = (
      <View style={[styles.controls, { paddingBottom: spacing.xl }]}>
        <RoundButton icon="mic-filled" label={s.recordStart} primary large onPress={() => void onStart()} disabled={unavailable} testID="recorder-start" />
      </View>
    );
  }

  return (
    <>
      <Stack.Screen options={{ gestureEnabled: !guard }} />
      <Screen header={header} footer={footer} scroll testID="recorder-screen">
        {body}
      </Screen>
      <ConfirmDialog
        visible={!!confirm}
        title={confirm?.kind === 'leave' && recording ? s.closeWhileRecordingTitle : s.discardTitle}
        message={confirm?.kind === 'leave' && recording ? s.closeWhileRecordingMessage : s.discardMessage}
        confirmLabel={s.discardConfirm}
        cancelLabel={s.discardKeep}
        destructive
        onConfirm={() => void onConfirm()}
        onCancel={() => setConfirm(null)}
        testID="recorder-discard"
      />
    </>
  );
}

/** Eine gespeicherte, noch nicht gesendete Aufnahme: anhören, senden, löschen. */
function SavedRow({ item, onSend, onDelete }: { item: SavedRecording; onSend: () => void; onDelete: () => void }) {
  const s = useAudioStrings();
  const lang = useLanguage();
  const { colors, radius, spacing } = useTheme();
  const key = `saved:${item.clientId}`;
  const st = usePlayback(key);
  const when = formatSavedDate(item.createdAt, lang);
  const duration = spokenDuration(item.durationMs, lang);

  const toggle = () => {
    if (st.phase === 'playing') return pausePlayback();
    if (st.phase === 'paused') return resumePlayback();
    if (st.phase === 'loading') return;
    void play({ key, source: async () => ({ uri: savedUri(item) }), durationHint: item.durationMs / 1000, playbackError: s.audioLoadFailed });
  };

  const active = st.phase === 'playing' || st.phase === 'paused';
  return (
    <View
      testID={`recorder-saved-${item.clientId}`}
      style={[
        styles.savedRow,
        { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radius.lg, padding: spacing.md, gap: spacing.sm },
      ]}
    >
      <IconButton
        icon={st.phase === 'playing' ? 'pause' : 'play'}
        variant="tinted"
        size="sm"
        loading={st.phase === 'loading'}
        accessibilityLabel={`${st.phase === 'playing' ? s.recordPreviewPause : s.recordPreview}: ${when}, ${duration}`}
        onPress={toggle}
      />
      <View style={styles.savedText}>
        <Text variant="bodyStrong" numberOfLines={1}>
          {when}
        </Text>
        <Text variant="caption" color={st.phase === 'error' ? 'danger' : 'textMuted'} numberOfLines={2} style={styles.tabular}>
          {st.phase === 'error'
            ? (st.error ?? s.audioLoadFailed)
            : `${active ? `${formatDuration(st.position * 1000)} / ` : ''}${formatDuration(item.durationMs)}${item.note ? ` · ${item.note}` : ''}`}
        </Text>
      </View>
      <IconButton icon="trash" size="sm" accessibilityLabel={`${s.savedDelete}: ${when}`} onPress={onDelete} testID={`recorder-saved-${item.clientId}-delete`} />
      <IconButton
        icon="send"
        variant="filled"
        size="sm"
        accessibilityLabel={`${s.savedSend}: ${when}`}
        onPress={onSend}
        testID={`recorder-saved-${item.clientId}-send`}
      />
    </View>
  );
}

function formatSavedDate(iso: string, lang: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  try {
    return d.toLocaleString(lang, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  } catch {
    return d.toLocaleString();
  }
}

function Notice({ text }: { text: string }) {
  const { colors, radius, spacing } = useTheme();
  return (
    <View
      accessibilityLiveRegion="polite"
      style={{ flexDirection: 'row', gap: spacing.sm, alignItems: 'flex-start', backgroundColor: colors.warningSoft, borderRadius: radius.md, padding: spacing.md }}
    >
      <Icon name="info" size={20} color="warning" />
      <Text variant="label" color="warning" style={{ flex: 1 }}>
        {text}
      </Text>
    </View>
  );
}

function RoundButton({
  icon,
  label,
  onPress,
  primary = false,
  large = false,
  disabled = false,
  testID,
}: {
  icon: 'mic-filled' | 'pause' | 'stop';
  label: string;
  onPress: () => void;
  primary?: boolean;
  large?: boolean;
  disabled?: boolean;
  testID: string;
}) {
  const { colors, spacing } = useTheme();
  const size = large ? 88 : 72;
  return (
    <View style={{ alignItems: 'center', gap: spacing.sm }}>
      <Pressable
        testID={testID}
        onPress={onPress}
        disabled={disabled}
        accessibilityRole="button"
        accessibilityLabel={label}
        accessibilityState={{ disabled }}
        style={({ pressed }) => ({
          width: size,
          height: size,
          borderRadius: size / 2,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: primary ? (pressed ? colors.primaryPressed : colors.primary) : pressed ? colors.surfaceMuted : colors.primarySoft,
          opacity: disabled ? 0.4 : 1,
        })}
      >
        <Icon name={icon} size={large ? 36 : 30} color={primary ? colors.onPrimary : 'primaryText'} />
      </Pressable>
      <Text variant="label" color="textMuted" accessible={false}>
        {label}
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  center: { flex: 1, alignItems: 'center', justifyContent: 'center', paddingVertical: 24 },
  statusRow: { flexDirection: 'row', alignItems: 'center' },
  dot: { width: 10, height: 10, borderRadius: 5 },
  bigTimer: { fontSize: 56, lineHeight: 64, fontWeight: '300', fontVariant: ['tabular-nums'], letterSpacing: -1 },
  controls: { flexDirection: 'row', justifyContent: 'center', alignItems: 'flex-start', paddingTop: 16 },
  footer: { paddingTop: 12 },
  previewCard: { borderWidth: StyleSheet.hairlineWidth },
  savedRow: { flexDirection: 'row', alignItems: 'center', borderWidth: StyleSheet.hairlineWidth },
  savedText: { flex: 1, gap: 2 },
  previewRow: { flexDirection: 'row', alignItems: 'center' },
  track: { height: 4, borderRadius: 2, width: '100%' },
  fill: { position: 'absolute', left: 0, top: 0 },
  tabular: { fontVariant: ['tabular-nums'] },
});
