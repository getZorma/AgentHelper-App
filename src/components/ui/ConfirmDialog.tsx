import { Modal, Pressable, View } from 'react-native';

import { useTheme } from '@/theme';

import { Button } from './Button';
import { Text } from './Text';

export type ConfirmDialogProps = {
  visible: boolean;
  title: string;
  message?: string;
  /** Beschriftung der bestätigenden Aktion – dasselbe Wort wie auf dem auslösenden Button. */
  confirmLabel: string;
  cancelLabel?: string;
  /** Färbt die bestätigende Aktion rot (Löschen, Abmelden). */
  destructive?: boolean;
  /** Zeigt Fortschritt auf dem Bestätigen-Button und sperrt beide Buttons. */
  busy?: boolean;
  onConfirm(): void;
  onCancel(): void;
  /** Präfix für testIDs: `<testID>`, `<testID>-confirm`, `<testID>-cancel`. */
  testID?: string;
};

/**
 * Rückfrage als eigener Dialog statt `Alert.alert` – sieht auf iOS, Android und im Web gleich aus
 * (im Web gibt es `Alert.alert` nicht) und lässt sich über testIDs bedienen.
 */
export function ConfirmDialog({
  visible,
  title,
  message,
  confirmLabel,
  cancelLabel = 'Abbrechen',
  destructive = false,
  busy = false,
  onConfirm,
  onCancel,
  testID,
}: ConfirmDialogProps) {
  const { colors, radius, spacing } = useTheme();

  return (
    <Modal visible={visible} transparent animationType="fade" statusBarTranslucent onRequestClose={busy ? undefined : onCancel}>
      <View style={{ flex: 1, justifyContent: 'center', alignItems: 'center', padding: spacing.xl }}>
        {/* Antippen außerhalb schließt den Dialog. */}
        <Pressable
          onPress={busy ? undefined : onCancel}
          accessible={false}
          importantForAccessibility="no"
          style={{ position: 'absolute', top: 0, right: 0, bottom: 0, left: 0, backgroundColor: colors.overlay }}
        />
        <View
          testID={testID}
          accessibilityViewIsModal
          accessibilityRole="alert"
          style={{
            width: '100%',
            maxWidth: 380,
            backgroundColor: colors.surface,
            borderRadius: radius.xl,
            borderWidth: 1,
            borderColor: colors.border,
            padding: spacing.xl,
            gap: spacing.sm,
          }}
        >
          <Text variant="heading">{title}</Text>
          {message ? (
            <Text variant="body" color="textMuted">
              {message}
            </Text>
          ) : null}
          <View style={{ marginTop: spacing.lg, gap: spacing.sm }}>
            <Button
              title={confirmLabel}
              variant={destructive ? 'danger' : 'primary'}
              block
              loading={busy}
              onPress={onConfirm}
              testID={testID ? `${testID}-confirm` : undefined}
            />
            <Button
              title={cancelLabel}
              variant="ghost"
              block
              disabled={busy}
              onPress={onCancel}
              testID={testID ? `${testID}-cancel` : undefined}
            />
          </View>
        </View>
      </View>
    </Modal>
  );
}
