/** Texte des Chats (Deutsch und Englisch, Du-Form). */
import { localized, useLocalized, type Localized } from '@/i18n/language';

const de = {
  headerFallback: 'AgentHelper',
  headerHint: 'Anderen Agenten öffnen – jeder hat seinen eigenen Chat',
  unreadElsewhere: 'Neue Antwort in einem anderen Chat',
  noAgent: 'Kein Agent freigeschaltet',
  settings: 'Einstellungen',

  inputPlaceholder: 'Nachricht schreiben …',
  send: 'Senden',
  record: 'Lange Aufnahme starten',
  typing: 'schreibt …',

  today: 'Heute',
  yesterday: 'Gestern',
  weekdays: ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'],
  months: ['Januar', 'Februar', 'März', 'April', 'Mai', 'Juni', 'Juli', 'August', 'September', 'Oktober', 'November', 'Dezember'],
  /** Datum ohne Jahr, z. B. „3. März“. */
  dayMonth: (day: number, month: string) => `${day}. ${month}`,
  /** Datum mit Wochentag, z. B. „Samstag, 2. Mai“. */
  weekdayDate: (weekday: string, date: string) => `${weekday}, ${date}`,
  /** Datum mit Jahr, z. B. „24. Dezember 2025“. */
  dateWithYear: (date: string, year: number) => `${date} ${year}`,
  scrollToEnd: 'Zum Ende springen',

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
  messageActions: 'Aktionen zur Nachricht',
  messageActionsHint: 'Gedrückt halten für Kopieren oder Melden',
  actionCopy: 'Text kopieren',
  actionReport: 'Antwort melden',
  reportTitle: 'Antwort melden',
  reportBody:
    'Ist die Antwort anstößig, verletzend oder falsch? Die Meldung geht mit der Antwort und deiner Frage an die Administration deiner Firma.',
  reportReasonLabel: 'Was stimmt nicht? (optional)',
  reportReasonPlaceholder: 'z. B. beleidigend, falsch, unpassend',
  reportSubmit: 'Melden',
  reportCancel: 'Abbrechen',
  reportDone: 'Danke! Die Antwort wurde gemeldet.',
  reportFailed: 'Die Meldung hat nicht geklappt. Versuch es gleich noch einmal.',
  copyCode: 'Kopieren',
  codeCopied: 'Kopiert',
  tableScrollHint: 'Zum Weiterlesen seitlich wischen',
  sources: 'Quellen',
  transcriptShow: 'Transkript anzeigen',
  transcriptHide: 'Transkript ausblenden',
  voiceMessage: 'Sprachnachricht',
  recording: 'Aufnahme',

  confirmationExpired: 'Abgelaufen',
  confirmationExpiresAt: (time: string) => `Gültig bis ${time}`,
  confirmationFailed: 'Die Entscheidung konnte nicht übermittelt werden.',
  confirmationAlwaysHint: 'Führt die Aktion aus. Dieses Tool läuft danach für dich ohne Rückfrage.',

  aiNoticeTitle: 'Deine Daten und die KI',
  aiNoticeIntro: (host: string) =>
    `Was du schreibst, sprichst oder aufnimmst, geht an den AgentHelper-Server deines Unternehmens${host ? ` (${host})` : ''}.`,
  demoBanner: 'Demo-Modus: Die Antworten sind Beispiele.',
  demoBannerAction: 'Beenden',
  demoBannerHint: 'Öffnet die Einstellungen, dort kannst du die Demo beenden.',
  aiNoticeIntroDemo:
    'Im Demo-Modus bleibt alles auf deinem Gerät: Die Antworten sind feste Beispiele. Mit dem AgentHelper-Server deines Unternehmens gilt:',
  aiNoticePoints: [
    'Dort beantworten KI-Modelle deine Nachrichten. Sprachnachrichten und Aufnahmen werden dafür in Text umgewandelt, Antworten auf Wunsch vorgelesen.',
    'Je nach Einrichtung nutzt der Server dafür KI-Dienste anderer Anbieter. Welche das sind, sagt dir deine Administration.',
    'KI-Antworten können falsch sein. Prüf wichtige Angaben. Eine anstößige oder falsche Antwort meldest du, indem du sie gedrückt hältst.',
  ],
  aiNoticeAccept: 'Verstanden',
  aiNoticeClose: 'Schließen',
  aiNoticePrivacy: 'Datenschutzerklärung',

  agentSheetTitle: 'Mit wem möchtest du sprechen?',
  agentSheetHint: 'Jeder Agent hat seinen eigenen Chat.',
  agentUnread: 'Neue Antwort',
  agentNoMessages: 'Noch keine Nachrichten',
  agentLastMine: (text: string) => `Du: ${text}`,
  agentPersonal: 'Persönlich',
  agentCurrent: 'Aktiv',
  agentDefault: 'Standard-Agent',
  agentDefaultHint: 'Zurück zur Voreinstellung',
  agentSwitchFailed: 'Der Agent konnte nicht gewechselt werden.',
  close: 'Schließen',

  // Server-Menü (mehrere Server, z. B. Arbeit und Privat)
  serverSheetTitle: 'Server',
  serverSheetHint: 'Wechseln geht ohne neue Anmeldung.',
  serverButton: (label: string) => `Server: ${label}`,
  serverButtonHint: 'Server wechseln oder hinzufügen',
  serverUnread: 'Neue Antwort auf einem anderen Server',
  serverActive: 'Aktiv',
  serverExpired: 'Abgemeldet – tippen zum Neu-Anmelden',
  serverExpiredHint: 'Öffnet die Anmeldung für diesen Server',
  serverAdd: 'Server hinzufügen',
  serverLimit: (max: number) => `Höchstens ${max} Server`,
  serverManage: 'Server verwalten',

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

export type ChatStrings = typeof de;

const en: ChatStrings = {
  headerFallback: 'AgentHelper',
  headerHint: 'Open another agent – each one has its own chat',
  unreadElsewhere: 'New reply in another chat',
  noAgent: 'No agent available',
  settings: 'Settings',

  inputPlaceholder: 'Write a message …',
  send: 'Send',
  record: 'Start long recording',
  typing: 'typing …',

  today: 'Today',
  yesterday: 'Yesterday',
  weekdays: ['Sunday', 'Monday', 'Tuesday', 'Wednesday', 'Thursday', 'Friday', 'Saturday'],
  months: ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'],
  dayMonth: (day, month) => `${month} ${day}`,
  weekdayDate: (weekday, date) => `${weekday}, ${date}`,
  dateWithYear: (date, year) => `${date}, ${year}`,
  scrollToEnd: 'Jump to the end',

  loadingOlder: 'Loading older messages …',
  loadOlderFailed: 'Older messages couldn’t be loaded.',
  loadFailed: 'The chat history couldn’t be loaded.',
  retry: 'Try again',
  beginning: 'Start of the conversation',

  sending: 'Sending …',
  failed: 'Not sent',
  resend: 'Send again',
  discard: 'Discard',
  sendFailed: 'Sending didn’t work. Check your connection.',
  stillWorking: 'The reply is taking a bit longer – it will show up as soon as it’s ready.',

  copied: 'Text copied',
  messageActions: 'Message actions',
  messageActionsHint: 'Press and hold to copy or report',
  actionCopy: 'Copy text',
  actionReport: 'Report reply',
  reportTitle: 'Report reply',
  reportBody:
    'Is the reply offensive, hurtful or wrong? The report goes to your company’s administrators together with the reply and your question.',
  reportReasonLabel: 'What’s wrong? (optional)',
  reportReasonPlaceholder: 'e.g. offensive, wrong, inappropriate',
  reportSubmit: 'Report',
  reportCancel: 'Cancel',
  reportDone: 'Thanks! The reply has been reported.',
  reportFailed: 'The report didn’t go through. Try again in a moment.',
  copyCode: 'Copy',
  codeCopied: 'Copied',
  tableScrollHint: 'Swipe sideways to read more',
  sources: 'Sources',
  transcriptShow: 'Show transcript',
  transcriptHide: 'Hide transcript',
  voiceMessage: 'Voice message',
  recording: 'Recording',

  confirmationExpired: 'Expired',
  confirmationExpiresAt: (time) => `Valid until ${time}`,
  confirmationFailed: 'Your decision couldn’t be sent.',
  confirmationAlwaysHint: 'Runs the action. From now on, this tool runs for you without asking.',

  aiNoticeTitle: 'Your data and the AI',
  aiNoticeIntro: (host) =>
    `Whatever you write, say or record goes to your company’s AgentHelper server${host ? ` (${host})` : ''}.`,
  demoBanner: 'Demo mode: the replies are examples.',
  demoBannerAction: 'End',
  demoBannerHint: 'Opens the settings, where you can end the demo.',
  aiNoticeIntroDemo:
    'In demo mode everything stays on your device: the replies are fixed examples. With your company’s AgentHelper server:',
  aiNoticePoints: [
    'AI models answer your messages there. Voice messages and recordings are turned into text for this, and replies can be read aloud.',
    'Depending on the setup, the server uses AI services from other providers. Your administrators can tell you which ones.',
    'AI replies can be wrong. Double-check important details. To report an offensive or wrong reply, press and hold it.',
  ],
  aiNoticeAccept: 'Got it',
  aiNoticeClose: 'Close',
  aiNoticePrivacy: 'Privacy policy',

  agentSheetTitle: 'Who would you like to talk to?',
  agentSheetHint: 'Each agent has its own chat.',
  agentUnread: 'New reply',
  agentNoMessages: 'No messages yet',
  agentLastMine: (text) => `You: ${text}`,
  agentPersonal: 'Personal',
  agentCurrent: 'Active',
  agentDefault: 'Default agent',
  agentDefaultHint: 'Back to the default',
  agentSwitchFailed: 'Couldn’t switch the agent.',
  close: 'Close',

  serverSheetTitle: 'Servers',
  serverSheetHint: 'Switch without signing in again.',
  serverButton: (label) => `Server: ${label}`,
  serverButtonHint: 'Switch or add a server',
  serverUnread: 'New reply on another server',
  serverActive: 'Active',
  serverExpired: 'Signed out – tap to sign in again',
  serverExpiredHint: 'Opens the sign-in for this server',
  serverAdd: 'Add server',
  serverLimit: (max) => `At most ${max} servers`,
  serverManage: 'Manage servers',

  emptyTitle: (name) => `Hi! I’m ${name}.`,
  emptyTitleNoAgent: 'Hi!',
  emptyBody: 'Just write to me, send a voice message or record something longer.',
  emptyBodyNoAgent:
    'No agent has been enabled for you yet. Please contact the person who looks after AgentHelper at your company.',
  suggestions: ['What can you do for me?', 'How do I connect to the VPN?', 'Remind me about the team meeting tomorrow at 9 am.'],
};

export const chatTexts: Localized<ChatStrings> = { de, en };

/** Chat-Texte in der aktuellen Sprache (Komponenten – rendert bei Sprachwechsel neu). */
export const useChatStrings = (): ChatStrings => useLocalized(chatTexts);

/** Chat-Texte in der aktuellen Sprache (außerhalb von React; zur Laufzeit aufrufen, nie auf Modulebene). */
export const chatStrings = (): ChatStrings => localized(chatTexts);
