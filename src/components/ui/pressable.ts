import { Platform, type PressableStateCallbackType, type ViewStyle } from 'react-native';

/** react-native-web kennt zusätzlich `hovered` und `focused`. */
export type PressState = PressableStateCallbackType & { hovered?: boolean; focused?: boolean };

// Web: Fokusring nur bei Tastaturbedienung zeigen (wie :focus-visible), nicht nach einem Klick.
let keyboardUser = false;
if (Platform.OS === 'web' && typeof document !== 'undefined') {
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Tab') keyboardUser = true;
  }, true);
  document.addEventListener('pointerdown', () => {
    keyboardUser = false;
  }, true);
}

/** Sichtbarer Fokusring für Tastaturbedienung (nur Web; nativ zeigt das System den Fokus). */
export function focusRing(state: PressState, color: string): ViewStyle | null {
  if (Platform.OS !== 'web' || !state.focused || !keyboardUser) return null;
  return { outlineStyle: 'solid', outlineWidth: 2, outlineColor: color, outlineOffset: 2 };
}

export const webCursor = (disabled?: boolean | null): ViewStyle | null =>
  Platform.OS === 'web' ? ({ cursor: disabled ? 'not-allowed' : 'pointer' } as ViewStyle) : null;
