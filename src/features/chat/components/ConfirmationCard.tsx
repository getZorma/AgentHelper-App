import * as Haptics from 'expo-haptics';
import { useEffect, useState } from 'react';
import { Platform, StyleSheet, Text, View } from 'react-native';

import { ApiError } from '@/api/client';
import type { ConfirmationDecision, ConfirmationRequest } from '@/api/types';
import { maybeAutoPlay } from '@/features/audio';
import { Button, Icon } from '@/components/ui';
import { useApi } from '@/state/session';
import { useTheme } from '@/theme';

import { Markdown } from '../markdown';
import { formatTime } from '../rows';
import { activeChat, useChatStore } from '../store';
import { useChatStrings } from '../strings';

/** Wird true, sobald `expiresAt` erreicht ist (rendert dann von selbst neu). */
function useExpired(expiresAt: string) {
  const at = Date.parse(expiresAt);
  const [expired, setExpired] = useState(() => Number.isFinite(at) && at <= Date.now());
  useEffect(() => {
    if (!Number.isFinite(at)) return;
    // setTimeout verträgt höchstens ~24 Tage.
    const ms = Math.min(Math.max(0, at - Date.now()), 2 ** 31 - 1);
    const t = setTimeout(() => setExpired(true), ms);
    return () => clearTimeout(t);
  }, [at]);
  return expired;
}

/** Bestätigungsanfrage des Agenten (z. B. „Ticket anlegen?“) mit Ausführen/Abbrechen, bei MCP-Tools zusätzlich „Immer erlauben“. */
export function ConfirmationCard({ confirmation }: { confirmation: ConfirmationRequest }) {
  const s = useChatStrings();
  const api = useApi();
  const { colors, font, radius } = useTheme();
  const decided = useChatStore((st) => st.decided[confirmation.id]);
  const expired = useExpired(confirmation.expiresAt);
  const [busy, setBusy] = useState<ConfirmationDecision | null>(null);
  const [error, setError] = useState<string | null>(null);

  const decide = async (decision: ConfirmationDecision) => {
    if (busy) return;
    setBusy(decision);
    setError(null);
    if (Platform.OS !== 'web') Haptics.impactAsync(Haptics.ImpactFeedbackStyle.Light).catch(() => {});
    // Die Karte steht im offenen Chat – dorthin gehört auch die Antwort, selbst wenn inzwischen gewechselt wurde
    const chat = activeChat();
    try {
      const r = await api.decideConfirmation(confirmation.id, decision);
      const st = useChatStore.getState();
      st.markDecided(confirmation.id, { settled: r.settled, notice: r.notice });
      st.mergeMessages(chat, r.replies);
      if (r.replies.length) maybeAutoPlay(r.replies, { triggeredByVoice: false });
    } catch (e) {
      setError(e instanceof ApiError && e.kind === 'http' ? e.message : s.confirmationFailed);
    } finally {
      setBusy(null);
    }
  };

  const inactive = expired || !!decided;
  const settledIcon =
    decided?.settled === 'approved' ? 'check-circle' : decided?.settled === 'denied' ? 'close' : 'clock';

  return (
    <View
      style={[
        styles.card,
        {
          borderColor: colors.border,
          backgroundColor: colors.background,
          borderRadius: radius.md,
          opacity: expired && !decided ? 0.55 : 1,
        },
      ]}
    >
      <View style={styles.header}>
        <Icon name="shield" size={16} color="primaryText" />
        <Text style={[font.caption, { color: colors.textMuted, flex: 1 }]}>
          {expired && !decided ? s.confirmationExpired : s.confirmationExpiresAt(formatTime(confirmation.expiresAt))}
        </Text>
      </View>
      <Markdown text={confirmation.text} tone="assistant" />

      {decided ? (
        <View style={[styles.result, { backgroundColor: colors.surfaceMuted, borderRadius: radius.sm }]}>
          <Icon
            name={settledIcon}
            size={18}
            color={decided.settled === 'approved' ? 'success' : decided.settled === 'denied' ? 'textMuted' : 'warning'}
          />
          <Text style={[font.label, { color: colors.text, flex: 1 }]}>{decided.notice}</Text>
        </View>
      ) : (
        <View style={styles.actions}>
          <View style={styles.buttons}>
            <Button
              testID={`confirmation-deny-${confirmation.id}`}
              title={confirmation.denyLabel}
              variant="secondary"
              size="sm"
              disabled={inactive || (!!busy && busy !== 'deny')}
              loading={busy === 'deny'}
              onPress={() => decide('deny')}
              style={styles.button}
            />
            <Button
              testID={`confirmation-approve-${confirmation.id}`}
              title={confirmation.approveLabel}
              variant="primary"
              size="sm"
              disabled={inactive || (!!busy && busy !== 'approve')}
              loading={busy === 'approve'}
              onPress={() => decide('approve')}
              style={styles.button}
            />
          </View>
          {confirmation.alwaysLabel ? (
            <Button
              testID={`confirmation-always-${confirmation.id}`}
              title={confirmation.alwaysLabel}
              variant="secondary"
              size="sm"
              accessibilityHint={s.confirmationAlwaysHint}
              disabled={inactive || (!!busy && busy !== 'always')}
              loading={busy === 'always'}
              onPress={() => decide('always')}
              style={styles.always}
            />
          ) : null}
        </View>
      )}
      {error ? <Text style={[font.caption, { color: colors.danger }]}>{error}</Text> : null}
    </View>
  );
}

const styles = StyleSheet.create({
  card: { borderWidth: StyleSheet.hairlineWidth * 2, padding: 12, gap: 10 },
  header: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  buttons: { flexDirection: 'row', gap: 8 },
  actions: { gap: 8 },
  button: { flex: 1, minHeight: 44 },
  always: { minHeight: 44 },
  result: { flexDirection: 'row', alignItems: 'center', gap: 8, padding: 10 },
});
