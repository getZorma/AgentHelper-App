/**
 * Sprache der App: Deutsch oder Englisch. Einstellung `language` in den Preferences (`system` = wie das Gerät:
 * Deutsch, wenn die bevorzugte Gerätesprache Deutsch ist, sonst Englisch).
 *
 * Texte liegen je Bereich als `{ de, en }` vor (z. B. `src/i18n/de.ts` + `en.ts`, `features/chat/strings.ts`).
 * - In Komponenten: `useLocalized(texts)` – rendert bei einem Sprachwechsel neu.
 * - Außerhalb von React (Fehler, Hinweise, Store): `localized(texts)` – liest die aktuelle Sprache beim Aufruf.
 *   Nie auf Modulebene auflösen, sonst bleibt die Sprache beim Start hängen.
 *
 * Diese Datei importiert keine Texte (sonst Import-Zyklen über `api/client`).
 */
import { getLocales } from 'expo-localization';

import { usePreferences, type LanguagePreference } from '@/state/preferences';

export type Language = 'de' | 'en';
export const LANGUAGES: readonly Language[] = ['de', 'en'];

export type Localized<T> = { de: T; en: T };

/** Gerätesprache: Deutsch, wenn Deutsch an erster Stelle steht, sonst Englisch. */
export function deviceLanguage(): Language {
  try {
    return getLocales()[0]?.languageCode === 'de' ? 'de' : 'en';
  } catch {
    return 'de';
  }
}

export function resolveLanguage(pref: LanguagePreference): Language {
  return pref === 'de' || pref === 'en' ? pref : deviceLanguage();
}

/** Aktuelle Sprache (außerhalb von React). */
export function getLanguage(): Language {
  return resolveLanguage(usePreferences.getState().language);
}

/** Aktuelle Sprache als Hook – rendert bei einem Wechsel neu. */
export function useLanguage(): Language {
  const pref = usePreferences((s) => s.language);
  return resolveLanguage(pref);
}

export function localized<T>(texts: Localized<T>): T {
  return texts[getLanguage()];
}

export function useLocalized<T>(texts: Localized<T>): T {
  return texts[useLanguage()];
}

/** Locale für `Intl` bzw. `toLocale…String`. */
export function localeOf(language: Language): string {
  return language === 'de' ? 'de-DE' : 'en-US';
}
