import { ActivityIndicator, Pressable, View, type PressableProps, type StyleProp, type ViewStyle } from 'react-native';

import { touchTarget, useTheme } from '@/theme';

import { Icon, type IconName } from './Icon';
import { focusRing, webCursor, type PressState } from './pressable';
import { Text } from './Text';

export type ButtonVariant = 'primary' | 'secondary' | 'ghost' | 'danger';

export type ButtonProps = Omit<PressableProps, 'children' | 'style'> & {
  /** Beschriftung – sagt, was beim Antippen passiert („Anmelden“, nicht „OK“). */
  title: string;
  variant?: ButtonVariant;
  /** `md` 48 pt hoch (Standard), `sm` 40 pt für Nebenaktionen in dichten Bereichen. */
  size?: 'sm' | 'md';
  icon?: IconName;
  /** Zeigt einen Fortschrittskreis und sperrt den Button. */
  loading?: boolean;
  /** Volle Breite des Containers. */
  block?: boolean;
  style?: StyleProp<ViewStyle>;
};

export function Button({
  title,
  variant = 'primary',
  size = 'md',
  icon,
  loading = false,
  block = false,
  disabled,
  style,
  accessibilityLabel,
  ...rest
}: ButtonProps) {
  const { colors, radius, spacing } = useTheme();
  const inactive = !!disabled || loading;

  const palette = {
    primary: { bg: colors.primary, pressed: colors.primaryPressed, fg: colors.onPrimary, border: 'transparent' },
    secondary: { bg: colors.surface, pressed: colors.surfaceMuted, fg: colors.text, border: colors.border },
    ghost: { bg: 'transparent', pressed: colors.surfaceMuted, fg: colors.primaryText, border: 'transparent' },
    danger: { bg: colors.dangerSoft, pressed: colors.dangerSoft, fg: colors.danger, border: 'transparent' },
  }[variant];

  return (
    <Pressable
      {...rest}
      disabled={inactive}
      accessibilityRole="button"
      accessibilityLabel={accessibilityLabel ?? title}
      accessibilityState={{ disabled: inactive, busy: loading }}
      style={(state) => [
        {
          minHeight: size === 'sm' ? 40 : touchTarget,
          paddingHorizontal: size === 'sm' ? spacing.md : spacing.xl,
          paddingVertical: size === 'sm' ? spacing.sm : spacing.md,
          borderRadius: radius.md,
          borderWidth: 1,
          borderColor: palette.border,
          backgroundColor: state.pressed ? palette.pressed : palette.bg,
          alignItems: 'center',
          justifyContent: 'center',
          alignSelf: block ? 'stretch' : 'flex-start',
          opacity: inactive && !loading ? 0.45 : state.pressed && variant === 'danger' ? 0.7 : 1,
        },
        webCursor(inactive),
        focusRing(state as PressState, colors.focus),
        style,
      ]}
    >
      {/* Der Text bleibt beim Laden im Layout, damit der Button seine Breite nicht ändert. */}
      <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.sm, opacity: loading ? 0 : 1 }}>
        {icon ? <Icon name={icon} size={20} color={palette.fg} /> : null}
        <Text variant={size === 'sm' ? 'label' : 'bodyStrong'} color={palette.fg} align="center" style={{ flexShrink: 1 }}>
          {title}
        </Text>
      </View>
      {loading ? (
        <View style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, alignItems: 'center', justifyContent: 'center' }}>
          <ActivityIndicator color={palette.fg} />
        </View>
      ) : null}
    </Pressable>
  );
}
