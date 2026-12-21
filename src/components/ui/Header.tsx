import { type ReactNode } from 'react';
import { View } from 'react-native';

import { useStrings } from '@/i18n';
import { useTheme } from '@/theme';

import { IconButton } from './IconButton';
import { Text } from './Text';

export type HeaderProps = {
  title: string;
  /** Zweite, kleinere Zeile unter dem Titel. */
  subtitle?: string;
  /** Zeigt links einen Zurück-Button. */
  onBack?: () => void;
  backLabel?: string;
  /** Statt des Zurück-Buttons (z. B. „Schließen“ in einem Modal). */
  left?: ReactNode;
  /** Aktionen rechts, z. B. IconButtons. */
  right?: ReactNode;
};

/** Schlichte Kopfzeile für Seiten ohne nativen Navigationskopf. */
export function Header({ title, subtitle, onBack, backLabel, left, right }: HeaderProps) {
  const { spacing } = useTheme();
  const back = useStrings().common.back;
  const leading = left ?? (onBack ? <IconButton icon="back" accessibilityLabel={backLabel ?? back} onPress={onBack} testID="header-back" /> : null);

  return (
    <View
      style={{
        flexDirection: 'row',
        alignItems: 'center',
        minHeight: 56,
        paddingLeft: leading ? spacing.xs : spacing.lg,
        paddingRight: right ? spacing.xs : spacing.lg,
        gap: spacing.xs,
      }}
    >
      {leading}
      <View style={{ flex: 1, minWidth: 0, paddingVertical: spacing.xs }}>
        <Text variant="title" numberOfLines={1}>
          {title}
        </Text>
        {subtitle ? (
          <Text variant="caption" color="textMuted" numberOfLines={1}>
            {subtitle}
          </Text>
        ) : null}
      </View>
      {right ? <View style={{ flexDirection: 'row', alignItems: 'center' }}>{right}</View> : null}
    </View>
  );
}
