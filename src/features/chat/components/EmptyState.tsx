import { Pressable, StyleSheet, Text, View } from 'react-native';

import { Icon } from '@/components/ui';
import { useTheme } from '@/theme';

import { useChatStrings } from '../strings';

/** Begrüßung bei leerem Verlauf mit Beispielfragen zum Antippen. */
export function EmptyState({
  agentName,
  hasAgent,
  onSuggestion,
}: {
  agentName: string | null;
  hasAgent: boolean;
  onSuggestion(text: string): void;
}) {
  const s = useChatStrings();
  const { colors, font, radius } = useTheme();
  return (
    <View style={styles.wrap}>
      <View style={[styles.avatar, { backgroundColor: colors.primarySoft }]}>
        <Icon name="agent" size={32} color="primaryText" />
      </View>
      <Text style={[font.title, { color: colors.text, textAlign: 'center' }]} accessibilityRole="header">
        {hasAgent && agentName ? s.emptyTitle(agentName) : s.emptyTitleNoAgent}
      </Text>
      <Text style={[font.body, { color: colors.textMuted, textAlign: 'center' }]}>
        {hasAgent ? s.emptyBody : s.emptyBodyNoAgent}
      </Text>
      {hasAgent ? (
        <View style={styles.suggestions}>
          {s.suggestions.map((q, i) => (
            <Pressable
              key={q}
              testID={`chat-suggestion-${i}`}
              onPress={() => onSuggestion(q)}
              accessibilityRole="button"
              style={({ pressed }) => [
                styles.suggestion,
                {
                  borderColor: colors.border,
                  backgroundColor: pressed ? colors.surfaceMuted : colors.surface,
                  borderRadius: radius.lg,
                },
              ]}
            >
              <Text style={[font.body, { color: colors.text, flex: 1 }]}>{q}</Text>
              <Icon name="send" size={16} color="primaryText" />
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { flex: 1, alignItems: 'center', justifyContent: 'center', gap: 12, paddingHorizontal: 24, paddingVertical: 32 },
  avatar: { width: 64, height: 64, borderRadius: 32, alignItems: 'center', justifyContent: 'center', marginBottom: 4 },
  suggestions: { alignSelf: 'stretch', gap: 8, marginTop: 12, maxWidth: 480, width: '100%' },
  suggestion: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    borderWidth: StyleSheet.hairlineWidth,
    paddingHorizontal: 16,
    paddingVertical: 12,
  },
});
