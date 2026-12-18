/**
 * Inhalte des Demo-Modus: Beispiel-Agenten der erfundenen „Musterfirma“ und feste Beispielantworten.
 *
 * Jede Antwort hat einen `key`; zu jedem Key gibt es eine vorab erzeugte Sprachausgabe in `assets/demo/<key>.mp3`
 * (Vorlesen funktioniert in der Demo ohne Server). Nach jeder Textänderung neu erzeugen:
 *
 *   node tools/generate-demo-speech.ts
 *
 * Diese Datei darf nichts aus React Native importieren – das Skript liest sie direkt mit Node.
 */

export type DemoAgentSlug = 'assistent' | 'it-support' | 'protokoll';

export const DEMO_AGENTS: { slug: DemoAgentSlug; name: string; description: string }[] = [
  { slug: 'assistent', name: 'Assistent', description: 'Fragen rund um die Musterfirma: Urlaub, Homeoffice, Reisekosten.' },
  { slug: 'it-support', name: 'IT-Support', description: 'Hilft bei VPN, Passwörtern und Neustarts.' },
  { slug: 'protokoll', name: 'Protokoll', description: 'Fasst Aufnahmen zusammen und findet Aufgaben.' },
];

export type DemoSource = { title: string; uri: string | null; space: string };

export type DemoReply = {
  /** Markdown wie vom Server. */
  text: string;
  /** Gesprochene Fassung (ohne Markdown) – Grundlage der mp3-Datei. */
  speech: string;
  sources?: DemoSource[];
};

const DEMO_HINT = 'Das ist der Demo-Modus mit Beispielantworten.';

export const DEMO_REPLIES = {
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

export type DemoReplyKey = keyof typeof DEMO_REPLIES;

/** Erkennt das Thema einer Nachricht und wählt die passende Beispielantwort. */
export function demoReplyFor(agent: DemoAgentSlug, text: string): DemoReplyKey | 'restart' {
  const t = text.toLowerCase();
  if (/neu ?start|start\w* .*neu\b|reboot/.test(t)) return agent === 'it-support' ? 'restart' : fallbackOf(agent);
  if (/passwort|kennwort/.test(t)) return 'i_password';
  if (/vpn/.test(t)) return 'i_vpn';
  if (/urlaub/.test(t)) return 'a_urlaub';
  if (/home ?-?office|mobil/.test(t)) return 'a_homeoffice';
  if (/reise|spesen/.test(t)) return 'a_reise';
  if (/erinner/.test(t)) return 'a_reminder';
  if (agent === 'protokoll' && /aufgabe|notiz|notier/.test(t)) return 'p_note';
  if (/^(hallo|hi|hey|moin|servus|guten)\b|was kannst|wer bist|hilfe/.test(t)) return introOf(agent);
  return fallbackOf(agent);
}

function introOf(agent: DemoAgentSlug): DemoReplyKey {
  return agent === 'it-support' ? 'i_intro' : agent === 'protokoll' ? 'p_intro' : 'a_intro';
}

function fallbackOf(agent: DemoAgentSlug): DemoReplyKey {
  return agent === 'it-support' ? 'i_fallback' : agent === 'protokoll' ? 'p_intro' : 'a_fallback';
}

/** „Erkannter“ Text von Sprachnachrichten im Demo-Modus (es gibt keine echte Spracherkennung). */
export const DEMO_VOICE_TRANSCRIPTS: Record<DemoAgentSlug, string> = {
  assistent: 'Wie viele Urlaubstage habe ich noch?',
  'it-support': 'Mein VPN verbindet sich nicht.',
  protokoll: 'Notiz: Angebot an Firma Müller bis Freitag schicken und Druckerpatronen bestellen.',
};

/** „Erkannter“ Text langer Aufnahmen im Demo-Modus. */
export const DEMO_RECORDING_TRANSCRIPT =
  'Kurzer Projekt-Termin zur neuen Website. Der Start bleibt beim ersten März. Anna schreibt die Texte für die Startseite bis Mittwoch, Tom kümmert sich um Fotos vom Team, und der Kunde muss noch über den Termin informiert werden.';

/** Diktat im Demo-Modus: der Reihe nach diese Sätze. */
export const DEMO_DICTATIONS = ['Wie beantrage ich Urlaub?', 'Wie komme ich ins VPN?', 'Was gilt fürs Homeoffice?'];
