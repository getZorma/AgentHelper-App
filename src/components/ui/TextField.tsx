import { useState, type ReactNode, type Ref } from 'react';
import {
  Platform,
  TextInput,
  View,
  type StyleProp,
  type TextInputInstance,
  type TextInputProps,
  type TextStyle,
  type ViewStyle,
} from 'react-native';

import { touchTarget, useTheme } from '@/theme';

import { Icon } from './Icon';
import { Text } from './Text';

export type TextFieldProps = Omit<TextInputProps, 'style'> & {
  /** Sichtbare Beschriftung über dem Feld; dient auch als `accessibilityLabel`. */
  label: string;
  /** Hilfetext unter dem Feld („z. B. …“). Wird durch `error` ersetzt. */
  hint?: string;
  /** Fehlertext unter dem Feld; färbt den Rand rot. */
  error?: string | null;
  /** Rand rot färben, ohne hier einen Text zu zeigen (der Fehler steht dann an anderer Stelle). */
  invalid?: boolean;
  /** Element am rechten Rand im Feld, z. B. ein IconButton „Passwort anzeigen“. */
  right?: ReactNode;
  /** Inhalt unter dem Feld statt `hint` (z. B. Status einer Prüfung). */
  below?: ReactNode;
  ref?: Ref<TextInputInstance>;
  containerStyle?: StyleProp<ViewStyle>;
  inputStyle?: StyleProp<TextStyle>;
};

export function TextField({
  label,
  hint,
  error,
  invalid = false,
  right,
  below,
  ref,
  containerStyle,
  inputStyle,
  editable = true,
  onFocus,
  onBlur,
  multiline,
  ...rest
}: TextFieldProps) {
  const { colors, radius, spacing, font } = useTheme();
  const [focused, setFocused] = useState(false);

  const bad = !!error || invalid;
  const borderColor = bad ? colors.danger : focused ? colors.primary : colors.border;

  return (
    <View style={[{ gap: spacing.xs + 2 }, containerStyle]}>
      <Text variant="label" color="textMuted" accessible={false} importantForAccessibility="no">
        {label}
      </Text>

      <View
        style={{
          flexDirection: 'row',
          alignItems: multiline ? 'flex-end' : 'center',
          minHeight: touchTarget + 4,
          borderRadius: radius.md,
          // Rand bleibt gleich breit; der Fokus zeigt sich über Farbe und einen zweiten, inneren Ring.
          borderWidth: 1,
          borderColor,
          backgroundColor: editable ? colors.surface : colors.surfaceMuted,
          boxShadow: focused || bad ? `0 0 0 1px ${borderColor}` : undefined,
        }}
      >
        <TextInput
          ref={ref}
          {...rest}
          multiline={multiline}
          editable={editable}
          accessibilityLabel={rest.accessibilityLabel ?? label}
          accessibilityHint={rest.accessibilityHint ?? error ?? hint}
          aria-invalid={bad ? true : undefined}
          placeholderTextColor={colors.textSubtle}
          selectionColor={colors.primary}
          cursorColor={colors.primary}
          onFocus={(e) => {
            setFocused(true);
            onFocus?.(e);
          }}
          onBlur={(e) => {
            setFocused(false);
            onBlur?.(e);
          }}
          style={[
            font.body,
            {
              flex: 1,
              minWidth: 0,
              color: colors.text,
              paddingHorizontal: spacing.lg,
              paddingVertical: spacing.md,
              // Android zentriert einzeilige Felder sonst nicht sauber.
              textAlignVertical: multiline ? 'top' : 'center',
            },
            // Zeilenhöhe in einzeiligen iOS-Feldern weglassen, sonst sitzt der Text zu tief.
            !multiline && Platform.OS === 'ios' ? { lineHeight: undefined } : null,
            // Der Browser-Fokusrahmen entfällt; den Fokus zeigt der Feldrand.
            Platform.OS === 'web' ? ({ outlineStyle: 'none' } as unknown as TextStyle) : null,
            inputStyle,
          ]}
        />
        {right ? <View style={{ paddingRight: spacing.xs }}>{right}</View> : null}
      </View>

      {error ? (
        <View style={{ flexDirection: 'row', gap: spacing.xs + 2, alignItems: 'flex-start' }} accessibilityLiveRegion="polite">
          <Icon name="error" size={16} color="danger" style={{ marginTop: 1 }} />
          <Text variant="caption" color="danger" style={{ flex: 1 }} testID={rest.testID ? `${rest.testID}-error` : undefined}>
            {error}
          </Text>
        </View>
      ) : below ? (
        below
      ) : hint ? (
        <Text variant="caption" color="textSubtle">
          {hint}
        </Text>
      ) : null}
    </View>
  );
}
