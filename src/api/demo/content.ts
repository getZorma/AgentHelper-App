/**
 * Inhalte des Demo-Modus: Beispiel-Agenten der erfundenen „Musterfirma“ (englisch „Example Corp“) und feste
 * Beispielantworten – je Sprache (Deutsch, Englisch). Welche Sprache gilt, entscheidet `client.ts` beim Aufruf.
 *
 * Jede Antwort hat einen `key`; zu jedem Key gibt es eine vorab erzeugte Sprachausgabe in `assets/demo/<key>.mp3`
 * (Deutsch) bzw. `assets/demo/en/<key>.mp3` (Englisch) – Vorlesen funktioniert in der Demo ohne Server. Nach jeder Textänderung neu erzeugen:
 *
 *   node tools/generate-demo-speech.ts
 *
 * Diese Datei darf nichts aus React Native importieren – das Skript liest sie direkt mit Node.
 */

/** Sprachen der Demo-Inhalte (wie `Language` in `src/i18n/language.ts`; hier ohne Import, Node liest die Datei). */
export type DemoLanguage = 'de' | 'en';
export const DEMO_LANGUAGES: readonly DemoLanguage[] = ['de', 'en'];

export type DemoAgentSlug = 'assistent' | 'it-support' | 'protokoll';

export type DemoAgent = { slug: DemoAgentSlug; name: string; description: string };

/** Slugs sind in allen Sprachen gleich (sie stecken in den Chat-Schlüsseln), nur Name und Beschreibung wechseln. */
export const DEMO_AGENTS: Record<DemoLanguage, DemoAgent[]> = {
  de: [
    { slug: 'assistent', name: 'Assistent', description: 'Fragen rund um die Musterfirma: Urlaub, Homeoffice, Reisekosten.' },
    { slug: 'it-support', name: 'IT-Support', description: 'Hilft bei VPN, Passwörtern und Neustarts.' },
    { slug: 'protokoll', name: 'Protokoll', description: 'Fasst Aufnahmen zusammen und findet Aufgaben.' },
  ],
  en: [
    { slug: 'assistent', name: 'Assistant', description: 'Questions about Example Corp: time off, working from home, travel expenses.' },
    { slug: 'it-support', name: 'IT Support', description: 'Helps with VPN, passwords and restarts.' },
    { slug: 'protokoll', name: 'Minutes', description: 'Summarizes recordings and finds tasks.' },
  ],
};

export type DemoSource = { title: string; uri: string | null; space: string };

export type DemoReply = {
  /** Markdown wie vom Server. */
  text: string;
  /** Gesprochene Fassung (ohne Markdown) – Grundlage der mp3-Datei. */
  speech: string;
  sources?: DemoSource[];
};

const DEMO_HINT = 'Das ist der Demo-Modus mit Beispielantworten.';

const REPLIES_DE = {
  a_intro: {
    text:
      'Hallo! Ich bin der **Assistent** der Musterfirma. Ich beantworte Fragen mit dem Wissen deines Unternehmens, zum Beispiel:\n\n' +
      '- Wie beantrage ich Urlaub?\n- Was gilt fürs Homeoffice?\n- Wie rechne ich Reisekosten ab?\n\n' +
      'Du kannst schreiben, das Mikrofon antippen und diktieren oder es gedrückt halten und eine Sprachnachricht schicken.',
    speech:
      'Hallo! Ich bin der Assistent der Musterfirma. Ich beantworte Fragen mit dem Wissen deines Unternehmens, zum Beispiel zu Urlaub, Homeoffice oder Reisekosten. Du kannst schreiben, diktieren oder mir eine Sprachnachricht schicken.',
  },
  a_urlaub: {
    text:
      'Du hast in diesem Jahr noch **12 Urlaubstage** übrig.\n\nSo beantragst du Urlaub:\n\n' +
      '1. Öffne im Personalportal den Bereich **Abwesenheiten**.\n2. Wähle Zeitraum und Vertretung.\n' +
      '3. Deine Führungskraft bestätigt den Antrag – du bekommst eine E-Mail.\n\n' +
      'Resturlaub verfällt am **31. März** des Folgejahres.',
    speech:
      'Du hast in diesem Jahr noch zwölf Urlaubstage übrig. Urlaub beantragst du im Personalportal unter Abwesenheiten: Zeitraum und Vertretung wählen, deine Führungskraft bestätigt, und du bekommst eine E-Mail. Resturlaub verfällt am 31. März des Folgejahres.',
    sources: [
      { title: 'Urlaubsregelung 2026', uri: null, space: 'Personal' },
      { title: 'Personalportal – Kurzanleitung', uri: null, space: 'Personal' },
    ],
  },
  a_homeoffice: {
    text:
      'Bei der Musterfirma kannst du bis zu **drei Tage pro Woche** im Homeoffice arbeiten.\n\n' +
      '- Sprich die Tage mit deinem Team ab.\n- Arbeite mit Firmengeräten und über das **VPN**.\n' +
      '- Für die Ausstattung gibt es einmalig bis zu **300 €** Zuschuss.',
    speech:
      'Bei der Musterfirma kannst du bis zu drei Tage pro Woche im Homeoffice arbeiten. Sprich die Tage mit deinem Team ab und arbeite mit Firmengeräten über das VPN. Für die Ausstattung gibt es einmalig bis zu 300 Euro Zuschuss.',
    sources: [{ title: 'Betriebsvereinbarung mobiles Arbeiten', uri: null, space: 'Personal' }],
  },
  a_reise: {
    text:
      'Reisekosten rechnest du innerhalb von **drei Monaten** im Personalportal ab. Es gelten diese Sätze:\n\n' +
      '| Posten | Erstattung |\n|---|---|\n| Bahn (2. Klasse) | volle Kosten |\n| Privat-Pkw | 0,30 € pro km |\n' +
      '| Verpflegung ab 8 Std. | 14 € pro Tag |\n| Übernachtung | bis 120 € pro Nacht |\n\n' +
      'Belege fotografierst du einfach mit dem Handy und lädst sie hoch.',
    speech:
      'Reisekosten rechnest du innerhalb von drei Monaten im Personalportal ab. Die Bahn in der zweiten Klasse wird voll erstattet, mit dem eigenen Auto gibt es 30 Cent pro Kilometer, für Verpflegung ab acht Stunden 14 Euro pro Tag und für Übernachtungen bis zu 120 Euro pro Nacht. Belege fotografierst du einfach mit dem Handy.',
    sources: [{ title: 'Reisekostenrichtlinie', uri: null, space: 'Finanzen' }],
  },
  a_reminder: {
    text: 'Alles klar! Ich erinnere dich **morgen um 9:00 Uhr** an das Team-Meeting.',
    speech: 'Alles klar! Ich erinnere dich morgen um 9 Uhr an das Team-Meeting.',
  },
  a_fallback: {
    text:
      `${DEMO_HINT} Mit dem AgentHelper-Server deines Unternehmens beantworte ich jede Frage mit eurem eigenen Wissen.\n\n` +
      'Probier hier zum Beispiel:\n\n- Wie beantrage ich Urlaub?\n- Was gilt fürs Homeoffice?\n- Wie rechne ich Reisekosten ab?',
    speech:
      'Das ist der Demo-Modus mit Beispielantworten. Mit dem AgentHelper-Server deines Unternehmens beantworte ich jede Frage mit eurem eigenen Wissen. Frag mich hier zum Beispiel nach Urlaub, Homeoffice oder Reisekosten.',
  },

  i_intro: {
    text:
      'Hallo! Ich bin der **IT-Support**. Ich helfe dir zum Beispiel bei:\n\n' +
      '- Wie komme ich ins VPN?\n- Ich habe mein Passwort vergessen.\n- Starte den Server app-01 neu.\n\n' +
      'Bevor ich etwas ausführe, frage ich dich um Erlaubnis.',
    speech:
      'Hallo! Ich bin der IT-Support. Ich helfe dir zum Beispiel beim VPN, bei vergessenen Passwörtern oder starte einen Server neu. Bevor ich etwas ausführe, frage ich dich um Erlaubnis.',
  },
  i_vpn: {
    text:
      'So kommst du ins **VPN**:\n\n1. Installiere den Client aus dem Software-Portal.\n' +
      '2. Melde dich mit deiner Firmen-E-Mail an.\n3. Wähle den Standort **Musterfirma Zentrale**.\n\n' +
      'Verbindet er sich nicht? Starte den Client neu und prüfe, ob dein Passwort abgelaufen ist.',
    speech:
      'So kommst du ins VPN: Installiere den Client aus dem Software-Portal, melde dich mit deiner Firmen-E-Mail an und wähle den Standort Musterfirma Zentrale. Verbindet er sich nicht, starte den Client neu und prüfe, ob dein Passwort abgelaufen ist.',
    sources: [
      { title: 'VPN einrichten', uri: null, space: 'IT-Handbuch' },
      { title: 'Häufige VPN-Probleme', uri: null, space: 'IT-Handbuch' },
    ],
  },
  i_password: {
    text:
      'Ein neues Passwort setzt du selbst unter **konto.musterfirma.de** zurück. Du bekommst dafür einen Code auf dein Handy.\n\n' +
      'Das neue Passwort braucht mindestens **12 Zeichen**. Danach meldest du dich im VPN und in Outlook neu an.',
    speech:
      'Ein neues Passwort setzt du selbst auf der Konto-Seite der Musterfirma zurück. Du bekommst dafür einen Code auf dein Handy. Das neue Passwort braucht mindestens zwölf Zeichen. Danach meldest du dich im VPN und in Outlook neu an.',
    sources: [{ title: 'Passwort zurücksetzen', uri: null, space: 'IT-Handbuch' }],
  },
  i_restart: {
    text: '**Server neu starten?**\n\nDer Server `app-01` wird neu gestartet. Das dauert etwa 2 Minuten.',
    speech: 'Soll ich den Server app-01 neu starten? Das dauert etwa zwei Minuten.',
  },
  i_restart_done: {
    text: 'Erledigt: **app-01** wurde neu gestartet und läuft wieder.',
    speech: 'Erledigt: app-01 wurde neu gestartet und läuft wieder.',
  },
  i_fallback: {
    text:
      `${DEMO_HINT} Mit dem Server deines Unternehmens kenne ich eure Systeme und kann Aufgaben für dich erledigen.\n\n` +
      'Probier hier zum Beispiel:\n\n- Wie komme ich ins VPN?\n- Ich habe mein Passwort vergessen.\n- Starte den Server app-01 neu.',
    speech:
      'Das ist der Demo-Modus mit Beispielantworten. Mit dem Server deines Unternehmens kenne ich eure Systeme und kann Aufgaben für dich erledigen. Frag mich hier zum Beispiel nach dem VPN, deinem Passwort oder lass einen Server neu starten.',
  },

  p_intro: {
    text:
      'Hallo! Ich bin **Protokoll**. Schick mir eine Sprachnachricht oder nimm eine Besprechung auf (Wellen-Symbol im Eingabefeld). ' +
      'Ich fasse zusammen und schreibe die Aufgaben heraus.',
    speech:
      'Hallo! Ich bin Protokoll. Schick mir eine Sprachnachricht oder nimm eine Besprechung auf. Ich fasse zusammen und schreibe die Aufgaben heraus.',
  },
  p_note: {
    text: 'Notiert – zwei Aufgaben für dich:\n\n- Angebot an Firma Müller bis **Freitag** schicken\n- Druckerpatronen bestellen',
    speech: 'Notiert. Zwei Aufgaben für dich: das Angebot an Firma Müller bis Freitag schicken und Druckerpatronen bestellen.',
  },
  p_summary: {
    text:
      '**Zusammenfassung der Aufnahme**\n\nIm Projekt-Termin ging es um den Start der neuen Website. Der Termin bleibt beim **1. März**; ' +
      'die Texte fehlen noch.\n\n**Aufgaben**\n\n- Anna: Texte für die Startseite bis **Mittwoch**\n' +
      '- Tom: Fotos vom Team organisieren\n- Du: Kunden über den Termin informieren',
    speech:
      'Zusammenfassung der Aufnahme: Im Projekt-Termin ging es um den Start der neuen Website. Der Termin bleibt beim 1. März, die Texte fehlen noch. Aufgaben: Anna schreibt die Texte für die Startseite bis Mittwoch, Tom organisiert Fotos vom Team, und du informierst den Kunden über den Termin.',
  },
} satisfies Record<string, DemoReply>;

export type DemoReplyKey = keyof typeof REPLIES_DE;

const DEMO_HINT_EN = 'This is demo mode with sample answers.';

const REPLIES_EN: Record<DemoReplyKey, DemoReply> = {
  a_intro: {
    text:
      "Hi! I'm the **Assistant** at Example Corp. I answer questions using your company's knowledge, for example:\n\n" +
      '- How do I request time off?\n- What are the rules for working from home?\n- How do I claim travel expenses?\n\n' +
      'You can type, tap the microphone to dictate, or hold it to send a voice message.',
    speech:
      "Hi! I'm the Assistant at Example Corp. I answer questions using your company's knowledge, for example about time off, working from home or travel expenses. You can type, dictate or send me a voice message.",
  },
  a_urlaub: {
    text:
      'You have **12 days of vacation** left this year.\n\nHow to request time off:\n\n' +
      '1. Open **Absences** in the HR portal.\n2. Choose the dates and who covers for you.\n' +
      '3. Your manager approves the request – you will get an email.\n\n' +
      'Unused vacation expires on **March 31** of the following year.',
    speech:
      'You have twelve days of vacation left this year. Request time off in the HR portal under Absences: choose the dates and who covers for you, your manager approves, and you will get an email. Unused vacation expires on March 31 of the following year.',
    sources: [
      { title: 'Vacation policy 2026', uri: null, space: 'HR' },
      { title: 'HR portal – quick guide', uri: null, space: 'HR' },
    ],
  },
  a_homeoffice: {
    text:
      'At Example Corp you can work from home up to **three days a week**.\n\n' +
      '- Agree on the days with your team.\n- Use company devices and connect through the **VPN**.\n' +
      '- You can get a one-time allowance of up to **€300** for equipment.',
    speech:
      'At Example Corp you can work from home up to three days a week. Agree on the days with your team and use company devices through the VPN. You can get a one-time allowance of up to 300 euros for equipment.',
    sources: [{ title: 'Remote work agreement', uri: null, space: 'HR' }],
  },
  a_reise: {
    text:
      'Claim travel expenses in the HR portal within **three months**. These rates apply:\n\n' +
      '| Item | Reimbursement |\n|---|---|\n| Train (2nd class) | full cost |\n| Private car | €0.30 per km |\n' +
      '| Meals from 8 hrs | €14 per day |\n| Hotel | up to €120 per night |\n\n' +
      'Just take photos of your receipts with your phone and upload them.',
    speech:
      'Claim travel expenses in the HR portal within three months. Second class train tickets are fully reimbursed, a private car gets 30 cents per kilometer, meals from eight hours 14 euros per day, and hotels up to 120 euros per night. Just take photos of your receipts with your phone.',
    sources: [{ title: 'Travel expense policy', uri: null, space: 'Finance' }],
  },
  a_reminder: {
    text: "Got it! I'll remind you about the team meeting **tomorrow at 9:00 am**.",
    speech: "Got it! I'll remind you about the team meeting tomorrow at 9 am.",
  },
  a_fallback: {
    text:
      `${DEMO_HINT_EN} With your company's AgentHelper server, I answer any question using your own knowledge.\n\n` +
      'Try for example:\n\n- How do I request time off?\n- What are the rules for working from home?\n- How do I claim travel expenses?',
    speech:
      "This is demo mode with sample answers. With your company's AgentHelper server, I answer any question using your own knowledge. Ask me here about time off, working from home or travel expenses, for example.",
  },

  i_intro: {
    text:
      "Hi! I'm **IT Support**. I can help you with things like:\n\n" +
      '- How do I connect to the VPN?\n- I forgot my password.\n- Restart server app-01.\n\n' +
      'Before I run anything, I ask for your permission.',
    speech:
      "Hi! I'm IT Support. I can help you with the VPN or a forgotten password, or restart a server. Before I run anything, I ask for your permission.",
  },
  i_vpn: {
    text:
      'How to connect to the **VPN**:\n\n1. Install the client from the software portal.\n' +
      '2. Sign in with your company email.\n3. Choose the location **Example Corp HQ**.\n\n' +
      "It won't connect? Restart the client and check whether your password has expired.",
    speech:
      "How to connect to the VPN: install the client from the software portal, sign in with your company email and choose the location Example Corp HQ. If it won't connect, restart the client and check whether your password has expired.",
    sources: [
      { title: 'Setting up the VPN', uri: null, space: 'IT handbook' },
      { title: 'Common VPN problems', uri: null, space: 'IT handbook' },
    ],
  },
  i_password: {
    text:
      'You can reset your password yourself at **account.example.com**. You will get a code on your phone.\n\n' +
      'The new password needs at least **12 characters**. Then sign in to the VPN and Outlook again.',
    speech:
      'You can reset your password yourself on the Example Corp account page. You will get a code on your phone. The new password needs at least twelve characters. Then sign in to the VPN and Outlook again.',
    sources: [{ title: 'Resetting your password', uri: null, space: 'IT handbook' }],
  },
  i_restart: {
    text: '**Restart server?**\n\nServer `app-01` will be restarted. This takes about 2 minutes.',
    speech: 'Shall I restart server app-01? This takes about two minutes.',
  },
  i_restart_done: {
    text: 'Done: **app-01** has been restarted and is running again.',
    speech: 'Done: app-01 has been restarted and is running again.',
  },
  i_fallback: {
    text:
      `${DEMO_HINT_EN} With your company's server, I know your systems and can get tasks done for you.\n\n` +
      'Try for example:\n\n- How do I connect to the VPN?\n- I forgot my password.\n- Restart server app-01.',
    speech:
      "This is demo mode with sample answers. With your company's server, I know your systems and can get tasks done for you. Ask me here about the VPN or your password, or have a server restarted, for example.",
  },

  p_intro: {
    text:
      "Hi! I'm **Minutes**. Send me a voice message or record a meeting (waveform icon in the input field). " +
      'I summarize it and pull out the tasks.',
    speech: "Hi! I'm Minutes. Send me a voice message or record a meeting. I summarize it and pull out the tasks.",
  },
  p_note: {
    text: 'Noted – two tasks for you:\n\n- Send the quote to Miller Ltd by **Friday**\n- Order printer cartridges',
    speech: 'Noted. Two tasks for you: send the quote to Miller Limited by Friday and order printer cartridges.',
  },
  p_summary: {
    text:
      '**Summary of the recording**\n\nThe project meeting was about launching the new website. The date stays **March 1**; ' +
      'the copy is still missing.\n\n**Tasks**\n\n- Anna: copy for the home page by **Wednesday**\n' +
      '- Tom: organize team photos\n- You: inform the client about the date',
    speech:
      'Summary of the recording: The project meeting was about launching the new website. The date stays March 1, the copy is still missing. Tasks: Anna writes the copy for the home page by Wednesday, Tom organizes team photos, and you inform the client about the date.',
  },
};

/** Beispielantworten je Sprache; die Keys sind in allen Sprachen gleich (eine mp3 je Sprache und Key). */
export const DEMO_REPLIES: Record<DemoLanguage, Record<DemoReplyKey, DemoReply>> = { de: REPLIES_DE, en: REPLIES_EN };

/** Erkennt das Thema einer Nachricht und wählt die passende Beispielantwort. */
export function demoReplyFor(agent: DemoAgentSlug, text: string): DemoReplyKey | 'restart' {
  const t = text.toLowerCase();
  if (/neu ?start|start\w* .*neu\b|reboot|restart/.test(t)) return agent === 'it-support' ? 'restart' : fallbackOf(agent);
  if (/passwor[td]|kennwort/.test(t)) return 'i_password';
  if (/vpn/.test(t)) return 'i_vpn';
  if (/urlaub|vacation|holiday|time off|leave\b|day off|days off/.test(t)) return 'a_urlaub';
  if (/home ?-?office|mobil|from home|remote/.test(t)) return 'a_homeoffice';
  if (/reise|spesen|travel|expense/.test(t)) return 'a_reise';
  if (/erinner|remind/.test(t)) return 'a_reminder';
  if (agent === 'protokoll' && /aufgabe|notiz|notier|task|note\b|to-?do/.test(t)) return 'p_note';
  if (/^(hallo|hi|hey|moin|servus|guten|hello|good)\b|was kannst|wer bist|hilfe|what can you|who are you|help/.test(t)) return introOf(agent);
  return fallbackOf(agent);
}

function introOf(agent: DemoAgentSlug): DemoReplyKey {
  return agent === 'it-support' ? 'i_intro' : agent === 'protokoll' ? 'p_intro' : 'a_intro';
}

function fallbackOf(agent: DemoAgentSlug): DemoReplyKey {
  return agent === 'it-support' ? 'i_fallback' : agent === 'protokoll' ? 'p_intro' : 'a_fallback';
}

/** „Erkannter“ Text von Sprachnachrichten im Demo-Modus (es gibt keine echte Spracherkennung). */
export const DEMO_VOICE_TRANSCRIPTS: Record<DemoLanguage, Record<DemoAgentSlug, string>> = {
  de: {
    assistent: 'Wie viele Urlaubstage habe ich noch?',
    'it-support': 'Mein VPN verbindet sich nicht.',
    protokoll: 'Notiz: Angebot an Firma Müller bis Freitag schicken und Druckerpatronen bestellen.',
  },
  en: {
    assistent: 'How many vacation days do I have left?',
    'it-support': "My VPN won't connect.",
    protokoll: 'Note: send the quote to Miller Limited by Friday and order printer cartridges.',
  },
};

/** „Erkannter“ Text langer Aufnahmen im Demo-Modus. */
export const DEMO_RECORDING_TRANSCRIPT: Record<DemoLanguage, string> = {
  de: 'Kurzer Projekt-Termin zur neuen Website. Der Start bleibt beim ersten März. Anna schreibt die Texte für die Startseite bis Mittwoch, Tom kümmert sich um Fotos vom Team, und der Kunde muss noch über den Termin informiert werden.',
  en: 'Short project meeting about the new website. The launch stays on March first. Anna writes the copy for the home page by Wednesday, Tom takes care of team photos, and the client still needs to be informed about the date.',
};

/** Diktat im Demo-Modus: der Reihe nach diese Sätze. */
export const DEMO_DICTATIONS: Record<DemoLanguage, string[]> = {
  de: ['Wie beantrage ich Urlaub?', 'Wie komme ich ins VPN?', 'Was gilt fürs Homeoffice?'],
  en: ['How do I request time off?', 'How do I connect to the VPN?', 'What are the rules for working from home?'],
};

/** Texte des Demo-Clients selbst (Bestätigungen, Hinweise, Fehler). */
export const DEMO_TEXTS: Record<
  DemoLanguage,
  { approve: string; deny: string; always: string; notFound: string; confirmationGone: string; alreadyDecided: string;
    confirmed: string; confirmedAlways: string; cancelled: string; aborted: string }
> = {
  de: {
    approve: 'Ausführen',
    deny: 'Abbrechen',
    always: 'Immer erlauben',
    notFound: 'Diesen Assistenten gibt es für dich nicht (mehr).',
    confirmationGone: 'Diese Anfrage gibt es nicht (mehr).',
    alreadyDecided: 'Schon entschieden.',
    confirmed: 'Bestätigt.',
    confirmedAlways: 'Bestätigt – künftig ohne Rückfrage.',
    cancelled: 'Abgebrochen.',
    aborted: 'Abgebrochen.',
  },
  en: {
    approve: 'Run',
    deny: 'Cancel',
    always: 'Always allow',
    notFound: 'This assistant is not (or no longer) available to you.',
    confirmationGone: 'This request no longer exists.',
    alreadyDecided: 'Already decided.',
    confirmed: 'Confirmed.',
    confirmedAlways: 'Confirmed – no more asking from now on.',
    cancelled: 'Cancelled.',
    aborted: 'Cancelled.',
  },
};
