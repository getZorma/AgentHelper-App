import { View, type StyleProp, type ViewStyle } from 'react-native';

import { useTheme } from '@/theme';

type Props = {
  /** Pegel 0 … 1, älteste zuerst. */
  levels: readonly number[];
  /** Anzahl Balken (fehlende werden links als Ruhelinie gezeigt). */
  bars?: number;
  height?: number;
  color?: string;
  /** Gedämpft darstellen (pausiert). */
  muted?: boolean;
  style?: StyleProp<ViewStyle>;
};

/** Live-Pegel als Balken – rein dekorativ (für Screenreader ausgeblendet). */
export function Waveform({ levels, bars = 32, height = 32, color, muted = false, style }: Props) {
  const { colors } = useTheme();
  const tint = color ?? colors.primary;
  const recent = levels.slice(-bars);
  const padded = Array.from({ length: bars - recent.length }, () => 0).concat(recent);
  return (
    <View
      style={[{ flexDirection: 'row', alignItems: 'center', height, gap: 2, flexShrink: 1, overflow: 'hidden' }, style]}
      accessibilityElementsHidden
      importantForAccessibility="no-hide-descendants"
      aria-hidden
      pointerEvents="none"
    >
      {padded.map((lvl, i) => (
        <View
          key={i}
          style={{
            width: 3,
            borderRadius: 2,
            height: Math.max(3, Math.round(lvl * height)),
            backgroundColor: tint,
            opacity: muted ? 0.35 : 0.5 + lvl * 0.5,
          }}
        />
      ))}
    </View>
  );
}
