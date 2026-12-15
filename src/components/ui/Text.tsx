import { Text as RNText, type ColorValue, type TextProps as RNTextProps } from 'react-native';

import { useTheme, type FontVariant, type ThemeColors } from '@/theme';

export type TextProps = RNTextProps & {
  /** Schriftstil aus dem Theme. Standard: `body`. */
  variant?: FontVariant;
  /** Farbname aus dem Theme oder ein Farbwert. Standard: `text`. */
  color?: keyof ThemeColors | (ColorValue & {});
  align?: 'left' | 'center' | 'right';
};

/**
 * Text im Schriftsystem der App. Skaliert mit der Systemschriftgröße (Dynamic Type) – deshalb nie
 * `allowFontScaling={false}` setzen und um Text herum keine festen Höhen bauen.
 */
export function Text({ variant = 'body', color = 'text', align, style, ...rest }: TextProps) {
  const { colors, font } = useTheme();
  const resolved = typeof color === 'string' && color in colors ? colors[color as keyof ThemeColors] : (color as ColorValue);
  return (
    <RNText
      {...rest}
      accessibilityRole={rest.accessibilityRole ?? (variant === 'display' || variant === 'title' ? 'header' : undefined)}
      style={[font[variant], { color: resolved }, align ? { textAlign: align } : null, style]}
    />
  );
}
