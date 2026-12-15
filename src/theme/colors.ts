/**
 * Farbwelt von AgentHelper: Indigo als Marke, dazu „Tinte“ (dunkles Indigo-Blau statt Schwarz) und kühles
 * Papierweiß. Alle Paare Text/Hintergrund erfüllen mindestens WCAG AA (4,5:1).
 */
export type ThemeColors = {
  /** Seitenhintergrund. */
  background: string;
  /** Flächen, die auf dem Hintergrund liegen (Gruppen, Eingabefelder, Antwortblasen). */
  surface: string;
  /** Leicht abgesetzte Fläche (gedrückter Zustand, Platzhalterflächen, Codeblöcke). */
  surfaceMuted: string;
  /** Feine Trennlinien und Feldränder. */
  border: string;
  /** Deutlichere Ränder (Fokus ohne Farbe, deaktivierte Umrisse). */
  borderStrong: string;

  /** Fließtext und Überschriften. */
  text: string;
  /** Sekundärer Text (Beschreibungen, Zeitstempel). */
  textMuted: string;
  /** Tertiärer Text (Platzhalter, Hinweise). */
  textSubtle: string;

  /** Markenfarbe für gefüllte Flächen (Buttons, eigene Chat-Blase). */
  primary: string;
  primaryPressed: string;
  /** Text/Icons auf `primary`. */
  onPrimary: string;
  /** Zarte Indigo-Fläche (ausgewählte Option, getönte Buttons). */
  primarySoft: string;
  /** Indigo als Text- oder Iconfarbe auf `background`/`surface`/`primarySoft`. */
  primaryText: string;

  danger: string;
  dangerSoft: string;
  warning: string;
  warningSoft: string;
  success: string;
  successSoft: string;

  /** Chat: eigene Nachricht. */
  bubbleUser: string;
  onBubbleUser: string;
  /** Chat: Antwort des Assistenten. */
  bubbleAssistant: string;
  onBubbleAssistant: string;

  /** Abdunklung hinter Dialogen. */
  overlay: string;
  /** Fokusring (Tastaturbedienung im Web). */
  focus: string;
};

export const BRAND_INDIGO = '#4f46e5';

export const lightColors: ThemeColors = {
  background: '#f6f6fa',
  surface: '#ffffff',
  surfaceMuted: '#ececf4',
  border: '#dcdce8',
  borderStrong: '#b4b4c8',

  text: '#17162b',
  textMuted: '#55546c',
  textSubtle: '#6c6b84',

  primary: BRAND_INDIGO,
  primaryPressed: '#4038c7',
  onPrimary: '#ffffff',
  primarySoft: '#ebeaff',
  primaryText: '#4338ca',

  danger: '#b4233c',
  dangerSoft: '#fdecef',
  warning: '#8a4b00',
  warningSoft: '#fff3d9',
  success: '#17754c',
  successSoft: '#e2f5ea',

  bubbleUser: BRAND_INDIGO,
  onBubbleUser: '#ffffff',
  bubbleAssistant: '#ffffff',
  onBubbleAssistant: '#17162b',

  overlay: 'rgba(23, 22, 43, 0.45)',
  focus: '#4f46e5',
};

export const darkColors: ThemeColors = {
  background: '#12111f',
  surface: '#1b1a2c',
  surfaceMuted: '#25243a',
  border: '#32314b',
  borderStrong: '#55546f',

  text: '#eeeef7',
  textMuted: '#b3b2ca',
  textSubtle: '#9392ad',

  primary: '#5f57ec',
  primaryPressed: BRAND_INDIGO,
  onPrimary: '#ffffff',
  primarySoft: '#27254d',
  primaryText: '#b0abff',

  danger: '#ff8a9b',
  dangerSoft: '#3b1722',
  warning: '#f2c46d',
  warningSoft: '#33270f',
  success: '#72d4a3',
  successSoft: '#12301f',

  bubbleUser: '#5f57ec',
  onBubbleUser: '#ffffff',
  bubbleAssistant: '#1b1a2c',
  onBubbleAssistant: '#eeeef7',

  overlay: 'rgba(5, 5, 12, 0.6)',
  focus: '#b0abff',
};
