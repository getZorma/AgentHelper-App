/**
 * Mikrofon-Berechtigung mit Erklärung: Vor der Systemabfrage sagen wir, wozu; bei endgültiger Ablehnung
 * führen wir in die Einstellungen.
 */
import { getRecordingPermissionsAsync, requestRecordingPermissionsAsync } from 'expo-audio';
import { Alert, Linking, Platform } from 'react-native';

import { audioStrings } from './strings';

type Choice = { label: string; style?: 'cancel' | 'destructive' | 'default'; value: string };

/** Einfache Rückfrage – nativ als Alert, im Web über `window.confirm`/`alert`. */
export function ask(title: string, message: string, choices: Choice[]): Promise<string | null> {
  if (Platform.OS === 'web') {
    const w = globalThis as { confirm?: (m: string) => boolean; alert?: (m: string) => void };
    const primary = choices.find((c) => c.style !== 'cancel');
    const cancel = choices.find((c) => c.style === 'cancel');
    if (!primary || !cancel) {
      w.alert?.(`${title}\n\n${message}`);
      return Promise.resolve(primary?.value ?? cancel?.value ?? null);
    }
    return Promise.resolve(w.confirm?.(`${title}\n\n${message}`) ? primary.value : cancel.value);
  }
  return new Promise((resolve) => {
    Alert.alert(
      title,
      message,
      choices.map((c) => ({ text: c.label, style: c.style, onPress: () => resolve(c.value) })),
      { cancelable: true, onDismiss: () => resolve(null) },
    );
  });
}

export function notify(title: string, message: string): void {
  void ask(title, message, [{ label: audioStrings().ok, value: 'ok', style: 'default' }]);
}

let explained = false;

/**
 * Stellt sicher, dass das Mikrofon erlaubt ist. Fragt bei Bedarf (mit Erklärung vorab) nach.
 * Gibt `true` zurück, wenn aufgenommen werden darf.
 */
export async function ensureMicPermission(): Promise<boolean> {
  const s = audioStrings();
  try {
    const current = await getRecordingPermissionsAsync();
    if (current.granted) return true;

    if (current.canAskAgain) {
      // Im Web übernimmt der Browser die Erklärung; nativ erklären wir einmal pro App-Start vorab.
      if (Platform.OS !== 'web' && !explained) {
        const choice = await ask(s.permissionTitle, s.permissionExplain, [
          { label: s.permissionCancel, style: 'cancel', value: 'cancel' },
          { label: s.permissionContinue, style: 'default', value: 'go' },
        ]);
        if (choice !== 'go') return false;
        explained = true;
      }
      const res = await requestRecordingPermissionsAsync();
      if (res.granted) return true;
      if (res.canAskAgain) return false;
    }

    if (Platform.OS === 'web') {
      notify(s.permissionDeniedTitle, s.permissionDenied);
      return false;
    }
    const choice = await ask(s.permissionDeniedTitle, s.permissionDenied, [
      { label: s.permissionCancel, style: 'cancel', value: 'cancel' },
      { label: s.permissionOpenSettings, style: 'default', value: 'settings' },
    ]);
    if (choice === 'settings') void Linking.openSettings().catch(() => {});
    return false;
  } catch {
    return false;
  }
}

/** Ohne Rückfrage: ist das Mikrofon schon erlaubt? */
export async function hasMicPermission(): Promise<boolean> {
  try {
    return (await getRecordingPermissionsAsync()).granted;
  } catch {
    return false;
  }
}
