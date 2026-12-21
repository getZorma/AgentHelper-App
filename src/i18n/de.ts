/**
 * Globale Texte der App auf Deutsch (Du-Form, kurz und freundlich); englisch in `en.ts` (gleiche Struktur, Typ
 * `Strings`). Features halten ihre eigenen Texte in ihren Ordnern (z. B. src/features/chat/strings.ts).
 * Nutzen über `useStrings()` / `strings()` aus `@/i18n` – nie direkt importieren (außer in Tests).
 *
 * Regeln: Buttons sagen, was passiert. Fehler sagen, was los ist und was hilft – ohne Entschuldigung.
 */
import { MIN_SERVER_VERSION } from '@/api/version';
import { SERVER_URL_EXAMPLE } from '@/config';

export const de = {
  common: {
    appName: 'AgentHelper',
    back: 'Zurück',
    close: 'Schließen',
    cancel: 'Abbrechen',
    retry: 'Noch einmal versuchen',
    loading: 'Lädt …',
    jumpToEnd: 'Zum Ende springen',
  },

  /** Fehler des HTTP-Clients (`api/client.ts`) und Sitzungsfehler. */
  api: {
    network: 'Der Server ist nicht erreichbar. Prüfe deine Internetverbindung.',
    timeout: 'Der Server hat zu lange nicht geantwortet. Versuche es gleich noch einmal.',
    aborted: 'Abgebrochen.',
    invalidResponse: 'Der Server hat unerwartet geantwortet.',
    http: (status: number) => `Das hat nicht geklappt (Fehler ${status}).`,
    audioUnreadable: 'Die Aufnahme konnte nicht gelesen werden.',
    sessionEnded: 'Die Sitzung wurde beendet.',
    profileFailed: 'Profil konnte nicht geladen werden.',
    androidDevice: 'Android-Gerät',
  },

  login: {
    title: 'Anmelden',
    intro: 'Verbinde die App mit dem AgentHelper deiner Firma.',

    serverLabel: 'Server-Adresse',
    serverHint: `z. B. ${SERVER_URL_EXAMPLE}`,
    usernameLabel: 'E-Mail-Adresse',
    usernamePlaceholder: 'anna@firma.de',
    passwordLabel: 'Passwort',
    showPassword: 'Passwort anzeigen',
    hidePassword: 'Passwort verbergen',
    submit: 'Anmelden',
    credentialsNote: 'Adresse und Zugangsdaten bekommst du von deiner Administration.',
    demoOr: 'oder',
    demo: 'Ohne Server ausprobieren',
    demoHint: 'Demo mit Beispiel-Assistenten. Alles bleibt auf deinem Gerät.',
    privacy: 'Datenschutz',

    serverChecking: 'Adresse wird geprüft …',
    serverFound: (version: string) => (version ? `AgentHelper ${version} gefunden` : 'AgentHelper gefunden'),
    insecure: 'Unverschlüsselte Verbindung (http). Dein Passwort wäre im Netzwerk mitlesbar – nimm https, wenn dein Server es anbietet.',
    sessionExpired: 'Deine Sitzung ist abgelaufen. Melde dich neu an.',

    errors: {
      serverRequired: 'Trage die Adresse deines AgentHelper-Servers ein.',
      serverInvalid: 'Das ist keine gültige Adresse. Sie sieht zum Beispiel so aus: ' + SERVER_URL_EXAMPLE,
      usernameRequired: 'Trage deine E-Mail-Adresse ein.',
      passwordRequired: 'Trage dein Passwort ein.',

      unreachable: 'Unter dieser Adresse antwortet kein Server. Prüfe die Schreibweise und deine Internetverbindung.',
      httpBlocked: 'Auf dem iPhone sind http-Adressen nur im lokalen Netz erlaubt – nimm https.',
      notAgentHelper: 'Unter dieser Adresse läuft kein AgentHelper. Frag deine Administration nach der richtigen Adresse.',
      appDisabled: 'Der Zugang per App ist auf diesem Server abgeschaltet. Deine Administration kann ihn im Dashboard einschalten.',
      appTooOld: 'Der Server ist neuer als diese App. Aktualisiere die App und melde dich dann an.',
      serverTooOld: `Der Server ist zu alt für diese App. Deine Administration muss ihn auf Version ${MIN_SERVER_VERSION} oder neuer aktualisieren.`,

      invalidCredentials: 'E-Mail-Adresse oder Passwort stimmt nicht.',
      rateLimited: 'Zu viele Anmeldeversuche. Warte ein paar Minuten und versuche es dann noch einmal.',
      network: 'Der Server ist gerade nicht erreichbar. Prüfe deine Internetverbindung und versuche es noch einmal.',
      timeout: 'Der Server hat zu lange nicht geantwortet. Versuche es gleich noch einmal.',
      unknown: 'Die Anmeldung hat nicht geklappt. Versuche es noch einmal.',
    },
  },

  /** Sperre, solange der Server nicht zur App passt (angemeldet, nach einem Update der App oder vor einem des Servers). */
  serverOutdated: {
    serverTitle: 'Server bitte aktualisieren',
    serverMessage: (version: string) =>
      `Dein AgentHelper-Server${version ? ` (Version ${version})` : ''} ist zu alt für diese App. Bitte deine Administration, ihn auf Version ${MIN_SERVER_VERSION} oder neuer zu aktualisieren. Bis dahin kannst du die App nicht nutzen.`,
    appTitle: 'App bitte aktualisieren',
    appMessage: 'Dein AgentHelper-Server ist neuer als diese App. Aktualisiere die App im App Store bzw. bei Google Play.',
    recheck: 'Noch einmal prüfen',
    logout: 'Abmelden',
  },

  settings: {
    title: 'Einstellungen',

    account: 'Konto',
    signedInAs: (name: string, email: string) => `Angemeldet als ${name}, ${email}`,
    server: 'Server',
    demoServer: 'Demo-Modus (ohne Server)',

    speech: 'Vorlesen',
    autoPlayLabel: 'Antworten vorlesen',
    autoPlay: {
      off: { title: 'Aus', description: 'Du startest das Vorlesen selbst – über den Lautsprecher an der Antwort.' },
      voice: { title: 'Wenn ich spreche', description: 'Auf eine Sprachnachricht antwortet der Assistent hörbar.' },
      always: { title: 'Immer', description: 'Jede neue Antwort wird vorgelesen.' },
    },
    playbackRate: 'Vorlesetempo',
    playbackRateOption: (rate: string) => `${rate}×`,
    playbackRateSpoken: (rate: string) => `${rate}-fache Geschwindigkeit`,
    speechUnavailable: 'Auf diesem Server ist das Vorlesen nicht eingerichtet. Deine Administration kann es im Dashboard einschalten.',

    languageSection: 'Sprache',
    languageLabel: 'Sprache der App',
    languageOptions: { system: 'Wie Gerät', de: 'Deutsch', en: 'English' },
    languageHint: 'Die Antworten der Agenten kommen vom Server und können in einer anderen Sprache sein.',

    input: 'Eingabe',
    sendOnEnter: 'Mit Enter senden',
    sendOnEnterHint: 'Umschalt + Enter fügt eine neue Zeile ein.',

    about: 'Über die App',
    version: 'Version',
    aiNotice: 'KI und deine Daten',
    privacy: 'Datenschutz',
    help: 'Hilfe',
    opensInBrowser: 'Öffnet im Browser',

    logout: 'Abmelden',
    logoutTitle: 'Abmelden?',
    logoutMessage: 'Dein Chat bleibt auf dem Server erhalten. Auf diesem Gerät meldest du dich danach neu an.',
    logoutCancel: 'Angemeldet bleiben',
    demoEnd: 'Demo beenden',
    demoEndTitle: 'Demo beenden?',
    demoEndMessage: 'Der Demo-Verlauf wird gelöscht. Danach kannst du dich mit deinem Server anmelden.',
    demoEndCancel: 'Weiter ausprobieren',
  },

  /** Mehrere Server: Hinzufügen, neu anmelden, Liste in den Einstellungen. In der App heißt es immer „Server“. */
  servers: {
    // Formular „Server hinzufügen“ bzw. „Neu anmelden“
    addTitle: 'Server hinzufügen',
    addIntro: 'Melde dich bei einem weiteren AgentHelper an, z. B. für die Arbeit und privat. Wechseln kannst du danach oben im Chat.',
    reauthTitle: 'Neu anmelden',
    expiredAt: (label: string) => `Deine Sitzung bei „${label}“ ist abgelaufen. Melde dich neu an.`,
    nameLabel: 'Name (optional)',
    namePlaceholder: 'z. B. Arbeit',
    nameHint: 'So heißt der Server in der App. Ohne Namen steht dort die Adresse.',
    limitReached: (max: number) => `Mehr als ${max} Server gehen nicht. Melde dich zuerst bei einem ab.`,

    // Login bei abgelaufener Sitzung
    switchTitle: 'Zu anderem Server wechseln',
    switchTo: (label: string) => `Zu ${label} wechseln`,
    reauthTitleList: 'Abgemeldete Server',
    reauthServerHint: 'Die Adresse lässt sich beim Neu-Anmelden nicht ändern.',
    switchFailed: 'Der Server konnte nicht gewechselt werden.',

    // Rückfrage vor dem Wechseln, wenn Nachrichten noch nicht gesendet sind
    unsentTitle: 'Nicht gesendete Nachrichten',
    unsentMessage: 'Noch nicht gesendete Nachrichten gehen beim Wechsel verloren.',
    unsentConfirm: 'Wechseln',

    // Einstellungen
    section: 'Server',
    active: 'Aktiv',
    expired: 'Abgemeldet',
    demoHost: 'Ohne Server, nur auf diesem Gerät',
    rowHint: 'Umbenennen oder abmelden',
    add: 'Server hinzufügen',
    name: 'Name',
    save: 'Speichern',
    reauth: 'Neu anmelden',
    signOut: 'Abmelden',
    signOutTitle: (label: string) => `Von „${label}“ abmelden?`,
    signOutMessage: 'Dein Chat bleibt auf dem Server erhalten. Deine anderen Server bleiben angemeldet.',
    demoEndMessage: 'Der Demo-Verlauf wird gelöscht. Deine anderen Server bleiben angemeldet.',
    logoutActive: (label: string) => `Von „${label}“ abmelden`,
  },

  errors: {
    title: 'Hier ist etwas schiefgegangen',
    message: 'Die App konnte diese Seite nicht anzeigen. Starte sie neu, wenn das öfter passiert.',
    retry: 'Seite neu laden',
  },
};

export type Strings = typeof de;
