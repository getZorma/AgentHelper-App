import * as Linking from 'expo-linking';
import * as WebBrowser from 'expo-web-browser';
import { Platform } from 'react-native';

/** Öffnet eine Webseite: nativ im In-App-Browser, im Web in einem neuen Tab. Schlägt still fehl. */
export async function openExternal(url: string): Promise<void> {
  try {
    if (Platform.OS === 'web') {
      globalThis.open?.(url, '_blank', 'noopener,noreferrer');
      return;
    }
    await WebBrowser.openBrowserAsync(url);
  } catch {
    try {
      await Linking.openURL(url);
    } catch {
      // Kein Browser verfügbar – nichts zu tun.
    }
  }
}
