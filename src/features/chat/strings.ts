/** Texte des Chats (Deutsch, Du-Form). */
export const chatStrings = {
  headerFallback: 'AgentHelper',
  headerHint: 'Agent wechseln',
  noAgent: 'Kein Agent freigeschaltet',
  settings: 'Einstellungen',

  inputPlaceholder: 'Nachricht schreiben …',
  send: 'Senden',
  record: 'Lange Aufnahme starten',
  typing: 'schreibt …',

  today: 'Heute',
  yesterday: 'Gestern',

  loadingOlder: 'Ältere Nachrichten werden geladen …',
  loadOlderFailed: 'Ältere Nachrichten konnten nicht geladen werden.',
  loadFailed: 'Der Verlauf konnte nicht geladen werden.',
  retry: 'Erneut versuchen',
  beginning: 'Anfang der Unterhaltung',

  sending: 'Wird gesendet …',
  failed: 'Nicht gesendet',
  resend: 'Erneut senden',
  discard: 'Verwerfen',
  sendFailed: 'Senden hat nicht geklappt. Prüfe deine Verbindung.',
  stillWorking: 'Die Antwort braucht noch etwas – sie erscheint, sobald sie da ist.',

  copied: 'Text kopiert',
  copyCode: 'Kopieren',
  codeCopied: 'Kopiert',
  sources: 'Quellen',
  transcriptShow: 'Transkript anzeigen',
  transcriptHide: 'Transkript ausblenden',
  voiceMessage: 'Sprachnachricht',
  recording: 'Aufnahme',

  confirmationExpired: 'Abgelaufen',
  confirmationExpiresAt: (time: string) => `Gültig bis ${time}`,
  confirmationFailed: 'Die Entscheidung konnte nicht übermittelt werden.',

  agentSheetTitle: 'Mit wem möchtest du sprechen?',
  agentPersonal: 'Persönlich',
  agentCurrent: 'Aktiv',
  agentDefault: 'Standard-Agent',
  agentDefaultHint: 'Zurück zur Voreinstellung',
  agentSwitched: (name: string) => `Du sprichst jetzt mit ${name}.`,
  agentSwitchFailed: 'Der Agent konnte nicht gewechselt werden.',
  close: 'Schließen',

  emptyTitle: (name: string) => `Hallo! Ich bin ${name}.`,
  emptyTitleNoAgent: 'Hallo!',
  emptyBody: 'Schreib mir einfach, sprich eine Nachricht ein oder nimm etwas Längeres auf.',
  emptyBodyNoAgent:
    'Für dich ist noch kein Agent freigeschaltet. Bitte wende dich an die Person, die AgentHelper bei euch betreut.',
  suggestions: [
    'Was kannst du für mich tun?',
    'Wie komme ich ins VPN?',
    'Erinnere mich morgen um 9 Uhr an das Team-Meeting.',
  ],
};
