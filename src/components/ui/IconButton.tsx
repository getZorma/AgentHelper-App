import { ActivityIndicator, Pressable, type ColorValue, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';

import { useTheme, type ThemeColors } from '@/theme';

import { Icon, type IconName } from './Icon';
import { focusRing, webCursor, type PressState } from './pressable';

export type IconButtonVariant = 'plain' | 'tinted' | 'filled' | 'danger';

export type IconButtonProps = Omit<PressableProps, 'children' | 'style' | 'accessibilityLabel'> & {
  icon: IconName;
  /** Pflicht: Ein Icon allein sagt einem Screenreader nichts. */
  accessibilityLabel: string;
  /** `plain` ohne Fläche (Kopfzeilen), `tinted` zart Indigo, `filled` Markenfarbe (Senden), `danger` rot getönt. */
  variant?: IconButtonVariant;
  /** Durchmesser: `sm` 40 (Trefferfläche wird auf 48 erweitert), `md` 48, `lg` 56. */
  size?: 'sm' | 'md' | 'lg';
  /** Überschreibt die Iconfarbe (Theme-Name oder Farbwert). */
  color?: keyof ThemeColors | (ColorValue & {});
  loading?: boolean;
  style?: StyleProp<ViewStyle>;
};

const DIAMETER = { sm: 40, md: 48, lg: 56 } as const;
const GLYPH = { sm: 20, md: 24, lg: 26 } as const;

export function IconButton({
  icon,
  accessibilityLabel,
  variant = 'plain',
  size = 'md',
  color,
  loading = false,
  disabled,
  style,
  hitSlop,
  ...rest
}: IconButtonProps) {
  const { colors, radius } = useTheme();
  const inactive = !!disabled || loading;
  const diameter = DIAMETER[size];

  const palette = {
    plain: { bg: 'transparent', pressed: colors.surfaceMuted, fg: colors.text },
    tinted: { bg: colors.primarySoft, pressed: colors.surfaceMuted, fg: colors.primaryText },
    filled: { bg: colors.primary, pressed: colors.primaryPressed, fg: colors.onPrimary },
    danger: { bg: colors.dangerSoft, pressed: colors.surfaceMuted, fg: colors.danger },
  }[variant];

  return (
    <Pressable
      {...rest}
      disabled={inactive}
      hitSlop={hitSlop ?? (size === 'sm' ? 4 : undefined)}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel}
      accessibilityState={{ disabled: inactive, busy: loading }}
      style={(state) => [
        {
          width: diameter,
          height: diameter,
          borderRadius: radius.full,
          alignItems: 'center',
          justifyContent: 'center',
          backgroundColor: state.pressed ? palette.pressed : palette.bg,
          opacity: inactive && !loading ? 0.4 : 1,
        },
        webCursor(inactive),
        focusRing(state as PressState, colors.focus),
        style,
      ]}
    >
      {loading ? <ActivityIndicator color={palette.fg} /> : <Icon name={icon} size={GLYPH[size]} color={color ?? palette.fg} />}
    </Pressable>
  );
}
