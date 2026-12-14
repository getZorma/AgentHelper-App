import { useColorScheme } from 'react-native';

import { darkColors, lightColors, type ThemeColors } from './colors';
import { font, radius, spacing } from './tokens';

export type Scheme = 'light' | 'dark';

export type Theme = {
  colors: ThemeColors;
  spacing: typeof spacing;
  radius: typeof radius;
  font: typeof font;
  scheme: Scheme;
};

const lightTheme: Theme = { colors: lightColors, spacing, radius, font, scheme: 'light' };
const darkTheme: Theme = { colors: darkColors, spacing, radius, font, scheme: 'dark' };

/** Theme ohne Hook – für Stellen außerhalb von React (Tests, Navigationsthema). */
export function getTheme(scheme: Scheme | null | undefined): Theme {
  return scheme === 'dark' ? darkTheme : lightTheme;
}

/** Aktuelles Theme; folgt dem Hell-/Dunkelmodus des Systems. Die Objekte sind stabil (pro Modus eines). */
export function useTheme(): Theme {
  return getTheme(useColorScheme());
}

export { BRAND_INDIGO, darkColors, lightColors } from './colors';
export type { ThemeColors } from './colors';
export { contentMaxWidth, font, radius, spacing, touchTarget } from './tokens';
export type { FontVariant } from './tokens';
