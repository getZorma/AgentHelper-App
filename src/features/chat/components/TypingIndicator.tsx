import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, {
  cancelAnimation,
  useAnimatedStyle,
  useSharedValue,
  withDelay,
  withRepeat,
  withSequence,
  withTiming,
} from 'react-native-reanimated';

import { useTheme } from '@/theme';

import { useChatStrings } from '../strings';

function Dot({ delay, color }: { delay: number; color: string }) {
  const v = useSharedValue(0.3);
  useEffect(() => {
    v.value = withDelay(
      delay,
      withRepeat(withSequence(withTiming(1, { duration: 380 }), withTiming(0.3, { duration: 380 })), -1),
    );
    return () => cancelAnimation(v);
  }, [delay, v]);
  const style = useAnimatedStyle(() => ({ opacity: v.value, transform: [{ translateY: (1 - v.value) * 2 }] }));
  return <Animated.View style={[styles.dot, { backgroundColor: color }, style]} />;
}

/** „<Agent> schreibt …“ mit drei pulsierenden Punkten. */
export function TypingIndicator({ agentName }: { agentName: string | null }) {
  const s = useChatStrings();
  const { colors, font, radius } = useTheme();
  const label = `${agentName ?? ''} ${s.typing}`.trim();
  return (
    <View style={styles.row} accessibilityLabel={label} accessibilityLiveRegion="polite">
      <View
        style={[
          styles.bubble,
          { backgroundColor: colors.bubbleAssistant, borderColor: colors.border, borderRadius: radius.xl },
        ]}
      >
        <Dot delay={0} color={colors.textMuted} />
        <Dot delay={160} color={colors.textMuted} />
        <Dot delay={320} color={colors.textMuted} />
      </View>
      <Text style={[font.caption, { color: colors.textMuted }]}>{label}</Text>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 8, paddingHorizontal: 12, paddingTop: 8, paddingBottom: 4 },
  bubble: {
    flexDirection: 'row',
    gap: 5,
    paddingHorizontal: 14,
    paddingVertical: 13,
    borderWidth: StyleSheet.hairlineWidth,
    borderBottomLeftRadius: 6,
  },
  dot: { width: 7, height: 7, borderRadius: 4 },
});
