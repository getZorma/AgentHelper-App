import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { AgentSummary, Me } from '@/api/types';
import { Icon, IconButton } from '@/components/ui';
import { useTheme } from '@/theme';

import { useChatStrings } from '../strings';
import { ServerButton } from './ServerSheet';

/**
 * Kopfzeile: Agent des offenen Chats (antippen = anderen Chat öffnen) und Einstellungen.
 * `unreadElsewhere`: In einem anderen Chat wartet eine ungelesene Antwort (Punkt am Pfeil).
 * `onPickServer`: Server-Menü öffnen (Knopf vor den Einstellungen – bewusst getrennt von der Agentenwahl).
 */
export function ChatHeader({
  me,
  agent,
  unreadElsewhere = false,
  topInset,
  onPickAgent,
  onPickServer,
  onSettings,
}: {
  me: Me | null;
  agent: AgentSummary | null;
  unreadElsewhere?: boolean;
  topInset: number;
  onPickAgent(): void;
  onPickServer?(): void;
  onSettings(): void;
}) {
  const s = useChatStrings();
  const { colors, font, radius } = useTheme();
  const name = agent?.name ?? (me ? (me.agents.length ? s.headerFallback : s.noAgent) : s.headerFallback);
  const canPick = (me?.agents.length ?? 0) > 0;

  return (
    <View
      style={[
        styles.bar,
        { paddingTop: topInset + 4, backgroundColor: colors.background, borderBottomColor: colors.border },
      ]}
    >
      <Pressable
        testID="chat-agent-button"
        onPress={onPickAgent}
        disabled={!canPick}
        accessibilityRole="button"
        accessibilityLabel={`${name}. ${unreadElsewhere ? `${s.unreadElsewhere}. ` : ''}${s.headerHint}`}
        style={({ pressed }) => [
          styles.agentButton,
          { borderRadius: radius.md, backgroundColor: pressed ? colors.surfaceMuted : 'transparent' },
        ]}
      >
        <View style={[styles.avatar, { backgroundColor: colors.primary }]}>
          <Icon name="agent" size={18} color={colors.onPrimary} />
        </View>
        <View style={styles.titleBox}>
          <View style={styles.titleRow}>
            <Text style={[font.heading, { color: colors.text, flexShrink: 1 }]} numberOfLines={1}>
              {name}
            </Text>
            {canPick ? <Icon name="chevron-down" size={16} color="textMuted" /> : null}
            {unreadElsewhere ? (
              <View testID="chat-unread-elsewhere" style={[styles.dot, { backgroundColor: colors.primary }]} />
            ) : null}
          </View>
          {agent?.description ? (
            <Text style={[font.caption, { color: colors.textMuted }]} numberOfLines={1}>
              {agent.description}
            </Text>
          ) : null}
        </View>
      </Pressable>
      {onPickServer ? <ServerButton onPress={onPickServer} /> : null}
      <IconButton testID="settings-button" icon="settings" accessibilityLabel={s.settings} onPress={onSettings} />
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'center',
    paddingHorizontal: 8,
    paddingBottom: 6,
    borderBottomWidth: StyleSheet.hairlineWidth,
    gap: 4,
  },
  agentButton: { flex: 1, flexDirection: 'row', alignItems: 'center', gap: 10, paddingHorizontal: 6, paddingVertical: 4 },
  avatar: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  titleBox: { flex: 1 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 4 },
  dot: { width: 8, height: 8, borderRadius: 4 },
});
