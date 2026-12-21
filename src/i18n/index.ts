/**
 * Globale Texte der App in der aktuellen Sprache (siehe `language.ts`).
 *
 *   const t = useStrings();     // in Komponenten (rendert bei Sprachwechsel neu)
 *   strings().api.network       // außerhalb von React, beim Aufruf
 */
import { de, type Strings } from './de';
import { en } from './en';
import { getLanguage, localized, useLanguage, useLocalized, type Language } from './language';

export type { Strings } from './de';
export * from './language';

const texts = { de, en };

export function useStrings(): Strings {
  return useLocalized(texts);
}

export function strings(): Strings {
  return localized(texts);
}

/** Dezimalzahl in der Schreibweise der Sprache (1.25 → „1,25“ bzw. „1.25“). */
export function formatNumber(value: number, language: Language = getLanguage()): string {
  return language === 'de' ? String(value).replace('.', ',') : String(value);
}

/** `formatNumber` als Hook (aktuelle Sprache). */
export function useFormatNumber(): (value: number) => string {
  const language = useLanguage();
  return (value) => formatNumber(value, language);
}
