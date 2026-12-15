import { Platform, type TextStyle } from 'react-native';

/** Abstände im 4er-Raster. */
export const spacing = {
  none: 0,
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  xxxl: 48,
} as const;

/**
 * Radien nach Rolle statt „überall gleich“: Felder und Buttons `md`, Gruppen `lg`, Chat-Blasen `xl`,
 * runde Icon-Buttons `full`.
 */
export const radius = {
  xs: 6,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 22,
  full: 999,
} as const;

/** Mindestgröße für alles, was man antippt (Apple HIG 44, Material 48). */
export const touchTarget = 48;

/** Maximale Inhaltsbreite auf Tablet und im Web. */
export const contentMaxWidth = 560;

const mono = Platform.select({ ios: 'Menlo', android: 'monospace', default: 'ui-monospace, Menlo, Consolas, monospace' });

/**
 * Schriftstile. Bewusst die Systemschrift (San Francisco / Roboto): Sie folgt der Schriftgröße, die sich die
 * Person im System eingestellt hat, und fühlt sich auf beiden Plattformen heimisch an. Größen wachsen mit
 * Dynamic Type – keine festen Höhen um Text herum bauen.
 */
export const font = {
  /** Große Seitenüberschrift (Login). */
  display: { fontSize: 30, lineHeight: 36, fontWeight: '700', letterSpacing: -0.6 },
  /** Titel im Kopf einer Seite. */
  title: { fontSize: 20, lineHeight: 26, fontWeight: '600', letterSpacing: -0.2 },
  /** Abschnittsüberschrift. */
  heading: { fontSize: 17, lineHeight: 24, fontWeight: '600', letterSpacing: -0.1 },
  /** Fließtext, Chat-Nachrichten, Eingaben. */
  body: { fontSize: 16, lineHeight: 24, fontWeight: '400' },
  bodyStrong: { fontSize: 16, lineHeight: 24, fontWeight: '600' },
  /** Feldbeschriftungen, Button-Text klein, Listenzusätze. */
  label: { fontSize: 14, lineHeight: 20, fontWeight: '500' },
  /** Hinweise, Zeitstempel. */
  caption: { fontSize: 13, lineHeight: 18, fontWeight: '400' },
  /** Code und technische Angaben. */
  mono: { fontSize: 14, lineHeight: 21, fontWeight: '400', fontFamily: mono },
} as const satisfies Record<string, TextStyle>;

export type FontVariant = keyof typeof font;
export type Spacing = typeof spacing;
export type Radius = typeof radius;
