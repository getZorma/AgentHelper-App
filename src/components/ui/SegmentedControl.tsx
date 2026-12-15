import { Pressable, View } from 'react-native';

import { useTheme } from '@/theme';

import { focusRing, webCursor, type PressState } from './pressable';
import { Text } from './Text';

export type SegmentedOption<T extends string | number> = {
  value: T;
  label: string;
  /** Ausgeschriebene Fassung für Screenreader, falls `label` abgekürzt ist („1,5×“ → „anderthalbfach“). */
  accessibilityLabel?: string;
};

export type SegmentedControlProps<T extends string | number> = {
  options: readonly SegmentedOption<T>[];
  value: T;
  onChange(value: T): void;
  /** Name der Gruppe für Screenreader. */
  accessibilityLabel: string;
  disabled?: boolean;
  /** `<testID>` an der Gruppe, `<testID>-<value>` an jeder Option. */
  testID?: string;
};

/** Auswahl aus wenigen, kurzen Werten in einer Zeile. Für längere Beschriftungen besser eine Liste. */
export function SegmentedControl<T extends string | number>({
  options,
  value,
  onChange,
  accessibilityLabel,
  disabled = false,
  testID,
}: SegmentedControlProps<T>) {
  const { colors, radius, spacing } = useTheme();

  return (
    <View
      testID={testID}
      accessibilityRole="radiogroup"
      accessibilityLabel={accessibilityLabel}
      style={{
        flexDirection: 'row',
        backgroundColor: colors.surfaceMuted,
        borderRadius: radius.md,
        padding: 3,
        gap: 2,
        opacity: disabled ? 0.5 : 1,
      }}
    >
      {options.map((option) => {
        const selected = option.value === value;
        return (
          <Pressable
            key={String(option.value)}
            testID={testID ? `${testID}-${option.value}` : undefined}
            disabled={disabled}
            onPress={() => {
              if (!selected) onChange(option.value);
            }}
            accessibilityRole="radio"
            accessibilityLabel={option.accessibilityLabel ?? option.label}
            accessibilityState={{ selected, checked: selected, disabled }}
            style={(state) => [
              {
                flex: 1,
                minHeight: 42,
                paddingHorizontal: spacing.xs,
                paddingVertical: spacing.sm,
                borderRadius: radius.md - 3,
                alignItems: 'center',
                justifyContent: 'center',
                backgroundColor: selected ? colors.surface : state.pressed ? colors.border : 'transparent',
                borderWidth: 1,
                borderColor: selected ? colors.border : 'transparent',
              },
              webCursor(disabled),
              focusRing(state as PressState, colors.focus),
            ]}
          >
            <Text variant="label" color={selected ? 'primaryText' : 'textMuted'} align="center" style={selected ? { fontWeight: '600' } : null}>
              {option.label}
            </Text>
          </Pressable>
        );
      })}
    </View>
  );
}
