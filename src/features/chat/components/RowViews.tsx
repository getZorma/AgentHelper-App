import { ActivityIndicator, Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/ui';
import { useTheme } from '@/theme';

import { Markdown } from '../markdown';
import { formatDuration } from '../rows';
import type { PendingItem } from '../store';
import { useChatStrings } from '../strings';

export function DateSeparator({ label }: { label: string }) {
  const { colors, font, radius } = useTheme();
  return (
    <View style={styles.dateRow} accessibilityRole="header">
      <Text
        style={[
          font.caption,
          styles.datePill,
          { color: colors.textMuted, backgroundColor: colors.surfaceMuted, borderRadius: radius.full },
        ]}
      >
        {label}
      </Text>
    </View>
  );
}

export function NoticeRow({ text }: { text: string }) {
  const { colors, font } = useTheme();
  return (
    <View style={styles.noticeRow} accessibilityLiveRegion="polite">
      <Icon name="info" size={14} color="textMuted" />
      <Text style={[font.caption, { color: colors.textMuted, textAlign: 'center', flexShrink: 1 }]}>{text}</Text>
    </View>
  );
}

/** Eigene Nachricht, die noch unterwegs ist oder nicht gesendet werden konnte. */
export function PendingBubble({
  item,
  continued,
  onResend,
  onDiscard,
}: {
  item: PendingItem;
  continued: boolean;
  onResend(clientId: string): void;
  onDiscard(clientId: string): void;
}) {
  const s = useChatStrings();
  const { colors, font, radius } = useTheme();
  const failed = item.status === 'failed';
  const isAudio = item.kind !== 'text';
  const canResend = failed && (item.kind === 'text' || !!item.localAudioUri);

  return (
    <View style={[styles.pendingRow, { paddingTop: continued ? 3 : 10 }]}>
      <View
        style={[
          styles.bubble,
          {
            backgroundColor: colors.bubbleUser,
            borderRadius: radius.xl,
            borderBottomRightRadius: 6,
            opacity: failed ? 0.75 : 0.88,
          },
        ]}
      >
        {isAudio ? (
          <View style={styles.audioRow}>
            <Icon name={item.kind === 'voice' ? 'mic-filled' : 'waveform'} size={18} color={colors.onBubbleUser} />
            <Text style={[font.bodyStrong, { color: colors.onBubbleUser }]}>
              {item.kind === 'voice' ? s.voiceMessage : s.recording}
              {item.durationMs != null ? ` · ${formatDuration(item.durationMs)}` : ''}
            </Text>
          </View>
        ) : null}
        {item.text.trim() ? <Markdown text={item.text} tone="user" /> : null}
      </View>
      <View style={styles.status}>
        {failed ? (
          <>
            <Icon name="error" size={14} color="danger" />
            <Text style={[font.caption, { color: colors.danger, flexShrink: 1 }]} numberOfLines={2}>
              {item.error ? `${s.failed}: ${item.error}` : s.failed}
            </Text>
          </>
        ) : (
          <>
            <ActivityIndicator size="small" color={colors.textSubtle} />
            <Text style={[font.caption, { color: colors.textSubtle }]}>{s.sending}</Text>
          </>
        )}
      </View>
      {failed ? (
        <View style={styles.actions}>
          <Pressable
            onPress={() => onDiscard(item.clientId)}
            accessibilityRole="button"
            hitSlop={6}
            style={({ pressed }) => [styles.action, pressed && { opacity: 0.6 }]}
          >
            <Text style={[font.label, { color: colors.textMuted }]}>{s.discard}</Text>
          </Pressable>
          {canResend ? (
            <Pressable
              onPress={() => onResend(item.clientId)}
              accessibilityRole="button"
              hitSlop={6}
              style={({ pressed }) => [
                styles.action,
                { backgroundColor: colors.primarySoft, borderRadius: radius.full },
                pressed && { opacity: 0.7 },
              ]}
            >
              <Icon name="retry" size={14} color="primaryText" />
              <Text style={[font.label, { color: colors.primaryText, fontWeight: '600' }]}>{s.resend}</Text>
            </Pressable>
          ) : null}
        </View>
      ) : null}
    </View>
  );
}

export function ListHeader({
  state,
  hasMore,
  showBeginning = true,
  onRetry,
}: {
  state: 'idle' | 'loading' | 'error';
  hasMore: boolean;
  /** Hinweis „Anfang der Unterhaltung“ – bei sehr kurzen Verläufen überflüssig. */
  showBeginning?: boolean;
  onRetry(): void;
}) {
  const s = useChatStrings();
  const { colors, font } = useTheme();
  if (state === 'loading') {
    return (
      <View style={styles.header} accessibilityLabel={s.loadingOlder}>
        <ActivityIndicator color={colors.textSubtle} />
      </View>
    );
  }
  if (state === 'error') {
    return (
      <Pressable onPress={onRetry} accessibilityRole="button" style={styles.header}>
        <Text style={[font.caption, { color: colors.danger }]}>{s.loadOlderFailed}</Text>
        <Text style={[font.label, { color: colors.primaryText }]}>{s.retry}</Text>
      </Pressable>
    );
  }
  if (!hasMore && showBeginning) {
    return (
      <View style={styles.header}>
        <Text style={[font.caption, { color: colors.textSubtle }]}>{s.beginning}</Text>
      </View>
    );
  }
  return <View style={styles.header} />;
}

const styles = StyleSheet.create({
  dateRow: { alignItems: 'center', paddingTop: 18, paddingBottom: 4 },
  datePill: { paddingHorizontal: 10, paddingVertical: 3, overflow: 'hidden', fontWeight: '500' },
  noticeRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    paddingHorizontal: 32,
    paddingVertical: 10,
  },
  pendingRow: { paddingHorizontal: 12, alignItems: 'flex-end' },
  bubble: { paddingHorizontal: 14, paddingVertical: 10, gap: 8, maxWidth: '86%' },
  audioRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  status: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 4, paddingHorizontal: 6 },
  actions: { flexDirection: 'row', gap: 8, marginTop: 6 },
  action: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingHorizontal: 12, paddingVertical: 6 },
  header: { alignItems: 'center', justifyContent: 'center', gap: 4, minHeight: 48, paddingTop: 8 },
});
