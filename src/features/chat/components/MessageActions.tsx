import * as Clipboard from 'expo-clipboard';
import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { KeyboardAvoidingView, Modal, Platform, Pressable, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ApiError } from '@/api/client';
import type { Message } from '@/api/types';
import { Button, Icon, Text, TextField, type IconName } from '@/components/ui';
import { useApi } from '@/state/session';
import { useTheme } from '@/theme';

import { chatStrings, useChatStrings } from '../strings';
import { showToast } from '../toast';

/** Text, den „Kopieren“ übernimmt: bei Sprachnachrichten ohne Text das Transkript. */
export function copyableText(message: Message): string {
  return message.audio?.transcript && !message.text.trim() ? message.audio.transcript : message.text;
}

export async function copyMessage(message: Message) {
  await Clipboard.setStringAsync(copyableText(message));
  if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Medium).catch(() => {});
  showToast(chatStrings().copied);
}

/**
 * Aktionen zu einer Nachricht (langes Drücken): Text kopieren und – bei Antworten des Assistenten – „Antwort melden“
 * mit optionalem Grund. Google Play verlangt für KI-generierte Inhalte eine Meldemöglichkeit in der App.
 * Mit `key={message.id}` einbinden, damit jede Nachricht wieder mit dem Menü beginnt.
 */
export function MessageActions({ message, onClose }: { message: Message | null; onClose(): void }) {
  const s = useChatStrings();
  const api = useApi();
  const { colors, radius, spacing } = useTheme();
  const insets = useSafeAreaInsets();
  const [mode, setMode] = useState<'menu' | 'report'>('menu');
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const close = () => {
    if (!busy) onClose();
  };

  const submit = async () => {
    if (!message || busy) return;
    setBusy(true);
    setError(null);
    try {
      await api.reportMessage(message.id, reason);
      if (Platform.OS !== 'web') Haptics.notificationAsync(Haptics.NotificationFeedbackType.Success).catch(() => {});
      showToast(s.reportDone);
      setBusy(false);
      onClose();
    } catch (e) {
      setBusy(false);
      setError(e instanceof ApiError && e.kind === 'http' && e.message ? e.message : s.reportFailed);
    }
  };

  const canReport = message?.role === 'assistant';

  return (
    <Modal visible={!!message} transparent animationType="fade" statusBarTranslucent onRequestClose={close}>
      {/* Das Blatt rückt mit der Tastatur nach oben, damit das Feld für den Grund sichtbar bleibt. */}
      <KeyboardAvoidingView behavior={Platform.OS === 'ios' ? 'padding' : undefined} style={styles.fill}>
        <Pressable
          style={[StyleSheet.absoluteFill, { backgroundColor: colors.overlay }]}
          onPress={close}
          accessibilityLabel={s.close}
        />
        <View
          testID="message-actions"
          accessibilityViewIsModal
          style={[
            styles.sheet,
            {
              backgroundColor: colors.surface,
              borderTopLeftRadius: radius.xl,
              borderTopRightRadius: radius.xl,
              paddingBottom: Math.max(insets.bottom, 16),
              paddingHorizontal: spacing.lg,
              gap: spacing.sm,
            },
          ]}
        >
          <View style={[styles.grabber, { backgroundColor: colors.borderStrong }]} />
          {mode === 'menu' ? (
            <>
              <Action
                icon="copy"
                label={s.actionCopy}
                testID="message-action-copy"
                onPress={() => {
                  if (message) void copyMessage(message);
                  onClose();
                }}
              />
              {canReport ? (
                <Action icon="flag" label={s.actionReport} testID="message-action-report" danger onPress={() => setMode('report')} />
              ) : null}
            </>
          ) : (
            <View style={{ gap: spacing.md, paddingTop: spacing.xs }}>
              <Text variant="heading" accessibilityRole="header">
                {s.reportTitle}
              </Text>
              <Text color="textMuted">{s.reportBody}</Text>
              <TextField
                label={s.reportReasonLabel}
                placeholder={s.reportReasonPlaceholder}
                value={reason}
                onChangeText={setReason}
                maxLength={1000}
                multiline
                testID="report-reason"
              />
              {error ? (
                <Text color="danger" accessibilityLiveRegion="polite">
                  {error}
                </Text>
              ) : null}
              <View style={{ gap: spacing.sm }}>
                <Button title={s.reportSubmit} icon="flag" variant="danger" block loading={busy} onPress={() => void submit()} testID="report-submit" />
                <Button title={s.reportCancel} variant="ghost" block disabled={busy} onPress={close} testID="report-cancel" />
              </View>
            </View>
          )}
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

function Action({ icon, label, onPress, danger, testID }: { icon: IconName; label: string; onPress(): void; danger?: boolean; testID: string }) {
  const { colors, radius } = useTheme();
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      onPress={onPress}
      style={({ pressed }) => [styles.action, { borderRadius: radius.md, backgroundColor: pressed ? colors.surfaceMuted : 'transparent' }]}
    >
      <Icon name={icon} size={22} color={danger ? 'danger' : 'text'} />
      <Text variant="bodyStrong" color={danger ? 'danger' : 'text'}>
        {label}
      </Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  fill: { flex: 1, justifyContent: 'flex-end' },
  sheet: { paddingTop: 8, alignSelf: 'center', width: '100%', maxWidth: 640 },
  grabber: { alignSelf: 'center', width: 36, height: 5, borderRadius: 3, marginBottom: 4 },
  action: { flexDirection: 'row', alignItems: 'center', gap: 14, paddingHorizontal: 12, minHeight: 52 },
});
