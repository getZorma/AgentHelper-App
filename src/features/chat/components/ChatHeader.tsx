import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { Me } from '@/api/types';
import { Icon, IconButton } from '@/components/ui';
import { useTheme } from '@/theme';

import { chatStrings as s } from '../strings';

/** Kopfzeile: aktueller Agent (antippen = wechseln) und Einstellungen. */
export function ChatHeader({
  me,
  topInset,
  onPickAgent,
  onSettings,
}: {
  me: Me | null;
  topInset: number;
  onPickAgent(): void;
  onSettings(): void;
}) {
  const { colors, font, radius } = useTheme();
  const agent = me?.currentAgent ?? null;
  const name = agent?.name ?? (me ? s.noAgent : s.headerFallback);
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
        accessibilityLabel={`${name}. ${s.headerHint}`}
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
          </View>
          {agent?.description ? (
            <Text style={[font.caption, { color: colors.textMuted }]} numberOfLines={1}>
              {agent.description}
            </Text>
          ) : null}
        </View>
      </Pressable>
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
});
