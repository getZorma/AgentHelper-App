/** Kleine, kurz eingeblendete Rückmeldung im Chat (z. B. „Text kopiert“). */
import { useEffect } from 'react';
import { StyleSheet, Text, View } from 'react-native';
import Animated, { FadeIn, FadeOut } from 'react-native-reanimated';
import { create } from 'zustand';

import { useTheme } from '@/theme';

type ToastState = { text: string | null; seq: number };
const useToastStore = create<ToastState>()(() => ({ text: null, seq: 0 }));

export function showToast(text: string) {
  useToastStore.setState((s) => ({ text, seq: s.seq + 1 }));
}

export function ChatToast() {
  const { colors, font, radius } = useTheme();
  const text = useToastStore((s) => s.text);
  const seq = useToastStore((s) => s.seq);

  useEffect(() => {
    if (!text) return;
    const t = setTimeout(() => useToastStore.setState({ text: null }), 1800);
    return () => clearTimeout(t);
  }, [text, seq]);

  if (!text) return null;
  return (
    <View pointerEvents="none" style={styles.wrap}>
      <Animated.View
        key={seq}
        entering={FadeIn.duration(150)}
        exiting={FadeOut.duration(200)}
        accessibilityLiveRegion="polite"
        style={[styles.toast, { backgroundColor: colors.text, borderRadius: radius.full }]}
      >
        <Text style={[font.label, { color: colors.background }]}>{text}</Text>
      </Animated.View>
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { position: 'absolute', left: 0, right: 0, top: 12, alignItems: 'center' },
  toast: { paddingHorizontal: 16, paddingVertical: 8 },
});
