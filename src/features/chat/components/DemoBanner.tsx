import { Pressable, StyleSheet, Text } from 'react-native';

import { Icon } from '@/components/ui';
import { useTheme } from '@/theme';

import { useChatStrings } from '../strings';

/** Leiste unter der Kopfzeile im Demo-Modus: Die Antworten sind Beispiele; antippen führt zu „Demo beenden“. */
export function DemoBanner({ onPress }: { onPress(): void }) {
  const s = useChatStrings();
  const { colors, font } = useTheme();
  return (
    <Pressable
      testID="chat-demo-banner"
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={s.demoBanner}
      accessibilityHint={s.demoBannerHint}
      style={({ pressed }) => [styles.bar, { backgroundColor: colors.primarySoft, opacity: pressed ? 0.7 : 1 }]}
    >
      <Icon name="info" size={16} color="primaryText" />
      <Text style={[font.caption, { color: colors.primaryText, flex: 1 }]}>{s.demoBanner}</Text>
      <Text style={[font.caption, { color: colors.primaryText, fontWeight: '600' }]}>{s.demoBannerAction}</Text>
    </Pressable>
  );
}

const styles = StyleSheet.create({
  bar: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 16, paddingVertical: 8, minHeight: 36 },
});
