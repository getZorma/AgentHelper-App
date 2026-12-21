/**
 * Älteste Server-Version, mit der diese App richtig arbeitet. Ab 0.12.0 hat jeder Agent seinen eigenen Chat
 * (`agent` an `/messages`); ältere Server ignorieren das Feld und zeigten in jedem Chat denselben Verlauf.
 *
 * Eigene Datei ohne Importe, damit die Texte (`i18n/de.ts`) sie ohne Import-Zyklus über `client.ts` nutzen können.
 */
export const MIN_SERVER_VERSION = '0.12.0';
