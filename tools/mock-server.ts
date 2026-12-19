/**
 * Mock der AgentHelper App-API v1 (docs/api-contract.md) – alles in-memory, keine Abhängigkeiten.
 *
 *   node tools/mock-server.ts            (oder: npm run mock-server)    → http://localhost:8787
 *
 * Nutzer:   demo@zorma.test / demo-passwort   (weitere: MOCK_USERS="mail:passwort:Anzeigename,mail2:pw2")
 * Umgebung (alle optional):
 *   PORT=8787                Port
 *   MOCK_NAME=               Name dieser Instanz (z. B. „Privat“): hängt sich an Anzeigename des Demo-Nutzers und an die Agentennamen,
 *                            damit man zwei Mock-Server in der App unterscheiden kann (Mehrere Server) · Beispiel: `npm run mock-server:2`
 *   MOCK_DELAY_MS=800        künstliche Verzögerung für POST /messages, /audio, /transcribe, /confirmations
 *   MOCK_PUSH_SECONDS=0      > 0: alle n Sekunden eine proaktive Assistenten-Nachricht (für das Polling); 0 = aus
 *   MOCK_SPEECH=1            0 = Spracherkennung + Sprachausgabe aus (409 speech_not_configured, features = false)
 *   MOCK_APP_DISABLED=0      1 = App-Zugang abgeschaltet (/info appEnabled=false, alles andere 403 app_disabled)
 *   MOCK_SEED=60             Anzahl älterer Demo-Nachrichten beim Start (Pagination)
 *   MOCK_RATE_LIMIT_SECONDS=60  Sperrdauer nach 5 Fehlversuchen beim Login (pro Benutzername)
 *   MOCK_MAX_AUDIO_BYTES / MOCK_MAX_AUDIO_SECONDS  Grenzen laut /info (Standard 26214400 / 3600)
 *   MOCK_TRANSCRIPT="Das ist eine Testaufnahme."   Transkript für /audio und /transcribe
 *
 * Auslöser im Chat: „quelle“/„vpn“ → Antwort mit Quellen · „lösch“/„neustart“ → Bestätigungsanfrage (Text der Antwort =
 * Zusammenfassung, wie beim Server) ·
 * „/agents“, „/agent <name>“ → Agentenbefehle (Antwort ohne Agent) · „erinner…“ → proaktive Nachricht
 * nach 5 s · „fehler“ → 500 internal · „lang“ → langer Text · sonst abwechselnd Markdown/Liste/Code/Link/Text.
 * Wie der Server: Jeder Agent hat seinen eigenen Chat (Feld `agent` an /messages und /audio, ohne = aktueller Agent).
 *
 * Test-Hilfen (ohne Anmeldung, nur Mock):
 *   GET  /__mock/health                      → { ok: true }
 *   POST /__mock/reset                       → alles zurück auf den Startzustand (Tokens, Verlauf, Rate-Limits)
 *   POST /__mock/push { text, email?, agent? } → proaktive Assistenten-Nachricht für einen Nutzer (Standard: Demo-Nutzer,
 *                                              Chat des aktuellen Agenten)
 *   GET  /__mock/reports                     → gemeldete Antworten (POST /messages/:id/report)
 * Zusatzfeld `mockTranscript` bei /audio und /transcribe überschreibt das Transkript (leer: /audio → 422 empty_transcript,
 * /transcribe → 200 { text: "" }).
 *
 * Als Modul nutzbar: `import { startMockServer } from './mock-server.ts'` (siehe tools/__tests__).
 */
import { createServer } from 'node:http';
import type { IncomingMessage, Server, ServerResponse } from 'node:http';
import { randomBytes, randomUUID } from 'node:crypto';
import { pathToFileURL } from 'node:url';

const PREFIX = '/api/app/v1';
const MAX_BODY_BYTES = 40 * 1024 * 1024;
/** JSON-Anfragen wie beim Server höchstens 256 KB (sonst 413 bad_request). */
const MAX_JSON_BYTES = 256 * 1024;
const ALLOWED_MIME = ['audio/mp4', 'audio/mpeg', 'audio/wav', 'audio/webm', 'audio/ogg'];
const EXT_BY_MIME: Record<string, string> = {
  'audio/mp4': 'm4a',
  'audio/mpeg': 'mp3',
  'audio/wav': 'wav',
  'audio/webm': 'webm',
  'audio/ogg': 'ogg',
};

// ───────────────────────────── Typen (Spiegel von src/api/types.ts) ─────────────────────────────

type ErrorCode =
  | 'unauthorized' | 'invalid_credentials' | 'rate_limited' | 'app_disabled' | 'speech_not_configured' | 'speech_failed'
  | 'audio_too_large' | 'audio_unsupported' | 'empty_transcript' | 'in_progress' | 'not_found' | 'bad_request' | 'internal';

type Features = { speechToText: boolean; textToSpeech: boolean; maxAudioSeconds: number; maxAudioBytes: number };
type UserRecord = { id: string; email: string; password: string; displayName: string };
type AgentRecord = { slug: string; name: string; description: string; personal: boolean };
type SourceRef = { title: string; uri: string | null; space: string };
type ConfirmationRecord = {
  id: string;
  text: string;
  approveLabel: string;
  denyLabel: string;
  /** Wie beim Server nur bei MCP-Tools: „Immer erlauben“. */
  alwaysLabel?: string;
  /** Tool, das „Immer erlauben“ für die Person freigibt. */
  tool: string;
  expiresAt: number;
  status: 'pending' | 'approved' | 'denied';
  action: string;
};
type StoredMessage = {
  id: number;
  role: 'user' | 'assistant';
  text: string;
  createdAt: number;
  agent: { slug: string; name: string } | null;
  sources: SourceRef[];
  audioId: string | null;
  confirmationIds: string[];
  clientId?: string;
};
type ReportRecord = { messageId: string; userId: string; reason: string; text: string; createdAt: string };
type AudioRecord = { id: string; data: Buffer; mime: string; durationMs: number; kind: 'voice' | 'recording'; transcript: string };
/** Chat einer Person mit genau einem Agenten. */
type Conversation = {
  messages: StoredMessage[];
  agentSlug: string;
  results: Map<string, { at: number; result: unknown }>;
  inFlight: Set<string>;
  tts: Map<number, Buffer>;
};
/** Je Person: zuletzt gewählter Agent (`null` = Standard) und ihre Chats. */
type UserState = { currentSlug: string | null; chats: Map<string, Conversation> };

export type MockOptions = {
  port?: number;
  host?: string;
  /** Name der Instanz (siehe MOCK_NAME); leer = wie bisher. */
  name?: string;
  delayMs?: number;
  pushSeconds?: number;
  speech?: boolean;
  appDisabled?: boolean;
  seed?: number;
  rateLimitSeconds?: number;
  maxAudioBytes?: number;
  maxAudioSeconds?: number;
  transcript?: string;
  reminderMs?: number;
  users?: string;
  log?: boolean;
};

export type MockServer = {
  server: Server;
  port: number;
  url: string;
  reset(): void;
  close(): Promise<void>;
};

// ───────────────────────────── Hilfen ─────────────────────────────

/** Minimaler Teil von FormData (die globalen Typen kollidieren mit React Native). */
type Form = { get(name: string): string | File | null };

class HttpError extends Error {
  status: number;
  code?: ErrorCode;
  headers?: Record<string, string>;
  constructor(status: number, message: string, code?: ErrorCode, headers?: Record<string, string>) {
    super(message);
    this.status = status;
    this.code = code;
    this.headers = headers;
  }
}

const sleep = (ms: number) => new Promise<void>((resolve) => setTimeout(resolve, ms));
const iso = (ms: number) => new Date(ms).toISOString();

function envNumber(value: string | undefined, fallback: number): number {
  if (value === undefined || value === '') return fallback;
  const n = Number(value);
  return Number.isFinite(n) ? n : fallback;
}

function optionsFromEnv(env: NodeJS.ProcessEnv): MockOptions {
  return {
    port: envNumber(env.PORT, 8787),
    name: env.MOCK_NAME,
    delayMs: envNumber(env.MOCK_DELAY_MS, 800),
    pushSeconds: envNumber(env.MOCK_PUSH_SECONDS, 0),
    speech: env.MOCK_SPEECH !== '0',
    appDisabled: env.MOCK_APP_DISABLED === '1',
    seed: envNumber(env.MOCK_SEED, 60),
    rateLimitSeconds: envNumber(env.MOCK_RATE_LIMIT_SECONDS, 60),
    maxAudioBytes: envNumber(env.MOCK_MAX_AUDIO_BYTES, 26214400),
    maxAudioSeconds: envNumber(env.MOCK_MAX_AUDIO_SECONDS, 3600),
    transcript: env.MOCK_TRANSCRIPT,
    users: env.MOCK_USERS,
    log: true,
  };
}

// ───────────────────────────── MP3 (stille MPEG-1-Layer-III-Frames) ─────────────────────────────

/**
 * Erzeugt gültigen MP3-Stream: MPEG-1 Layer III, 64 kbit/s, 44,1 kHz, Mono, ohne CRC.
 * Jeder Frame = 4 Byte Header + 32 Byte Side-Info (Mono) + Nutzdaten, alles 0 → digitale Stille.
 * Framelänge = 144 · 64000 / 44100 ≈ 208,98 Byte (Padding-Bit wird passend gesetzt), 1152 Samples ≈ 26,12 ms.
 */
export function buildSilentMp3(durationMs: number): Buffer {
  const frameCount = Math.max(1, Math.round((durationMs * 44100) / 1000 / 1152));
  const exact = (144 * 64000) / 44100;
  const parts: Buffer[] = [];
  let carry = 0;
  for (let i = 0; i < frameCount; i += 1) {
    carry += exact - Math.floor(exact);
    let padding = 0;
    if (carry >= 1) {
      carry -= 1;
      padding = 1;
    }
    const frame = Buffer.alloc(Math.floor(exact) + padding);
    // 11 Bit Sync, MPEG-1 (11), Layer III (01), kein CRC (1)  → FF FB
    frame[0] = 0xff;
    frame[1] = 0xfb;
    // Bitrate-Index 5 (64 kbit/s), Samplerate 00 (44,1 kHz), Padding, privat 0
    frame[2] = (5 << 4) | (0 << 2) | (padding << 1);
    // Kanalmodus 11 (Mono), Rest 0
    frame[3] = 0xc0;
    parts.push(frame);
  }
  return Buffer.concat(parts);
}

// ───────────────────────────── Antworttexte ─────────────────────────────

const VPN_SOURCES: SourceRef[] = [
  { title: 'VPN-Anleitung', uri: 'https://wiki.zorma.test/it/vpn', space: 'IT' },
  { title: 'Netzwerk-Richtlinie', uri: null, space: 'IT' },
];

const VARIED_REPLIES: string[] = [
  'Gerne! Hier ein kurzer Überblick:\n\n- **Erstens:** Prüfe, ob du im Firmennetz bist.\n- **Zweitens:** Starte die App neu.\n- *Drittens:* Melde dich, falls es weiter hakt.\n\nSoll ich etwas davon genauer erklären?',
  'So gehst du vor:\n\n1. Öffne die **Einstellungen**.\n2. Wähle „Netzwerk“.\n3. Tippe auf *Verbindung testen*.\n\nWenn alles grün ist, bist du fertig.',
  'Das lässt sich mit einem kleinen Skript lösen:\n\n```bash\nip addr show | grep inet\nping -c 3 intranet.zorma.test\n```\n\nMit `ping` siehst du, ob der Server erreichbar ist.',
  'Dazu gibt es eine Seite im Wiki: [Handbuch für neue Mitarbeitende](https://wiki.zorma.test/handbuch).\n\nSchau dort unter „Erste Schritte“ nach.',
  'Alles klar, das habe ich verstanden. Ich kümmere mich darum und gebe dir Bescheid, sobald es etwas Neues gibt.',
  '## Zusammenfassung\n\n> Kurz gesagt: Es sieht gut aus.\n\n| Bereich | Status |\n| --- | --- |\n| Netzwerk | ok |\n| Drucker | **gestört** |\n\nDie Details findest du oben in der Tabelle.',
];

const LONG_REPLY = Array.from(
  { length: 8 },
  (_, i) =>
    `**Absatz ${i + 1}:** Lorem ipsum dolor sit amet, consectetur adipiscing elit. Sed do eiusmod tempor incididunt ut labore et dolore magna aliqua. Ut enim ad minim veniam, quis nostrud exercitation ullamco laboris nisi ut aliquip ex ea commodo consequat.`,
).join('\n\n');

const TABLE_REPLY = [
  'Aktuell sind **9 Rechnungen offen** (alle festgeschrieben, keine Entwürfe):',
  '',
  '| Rechnung | Kunde | Betrag | Fällig am | Status |',
  '| --- | --- | ---: | --- | --- |',
  ...Array.from({ length: 9 }, (_, i) =>
    `| RE-2026-${String(4 + i * 2).padStart(4, '0')} | ${['Digitalmedix Dienstleistungen GmbH', 'Muster & Söhne KG', 'Praxis Dr. Beispiel'][i % 3]} | ${(512.5 * (i + 1)).toLocaleString('de-DE', { minimumFractionDigits: 2 })} € | ${String(i + 3).padStart(2, '0')}.01.2027 | ${i % 4 === 0 ? 'überfällig' : 'offen'} |`,
  ),
  '',
  'Summe offen: **23.062,50 €**. Soll ich Zahlungserinnerungen für die überfälligen vorbereiten?',
].join('\n');

const SEED_QUESTIONS = [
  'Wie setze ich mein Passwort zurück?',
  'Wo finde ich die Urlaubsanträge?',
  'Der Drucker im 2. Stock druckt nicht.',
  'Kannst du mir die Besprechung von gestern zusammenfassen?',
  'Wie komme ich ins Gäste-WLAN?',
  'Ich brauche eine neue Tastatur.',
];

const SEED_ANSWERS = [
  'Das geht so:\n\n1. Öffne das **Self-Service-Portal**.\n2. Klicke auf „Passwort vergessen“.\n3. Folge den Schritten per E-Mail.',
  'Die Urlaubsanträge findest du im [Personalportal](https://portal.zorma.test/urlaub). Dort kannst du auch den Resturlaub sehen.',
  'Ich habe ein Ticket angelegt (`INC-4711`). Ein Techniker meldet sich heute noch.',
  'Kurz zusammengefasst:\n\n- Das Budget wurde freigegeben.\n- Der Starttermin ist der **1. Juli**.\n- Offen: Auswahl des Dienstleisters.',
  'Das Gäste-WLAN heißt `Zorma-Gast`. Das Passwort hängt am Empfang aus.',
  'Bestellt! Die Tastatur kommt in 2–3 Werktagen. Du bekommst eine Info vom Empfang.',
];

// ───────────────────────────── Server ─────────────────────────────

export async function startMockServer(options: MockOptions = {}): Promise<MockServer> {
  const o: Required<Omit<MockOptions, 'transcript' | 'users' | 'host' | 'name'>> & Pick<MockOptions, 'transcript' | 'users' | 'host' | 'name'> = {
    port: options.port ?? 0,
    host: options.host,
    delayMs: options.delayMs ?? 800,
    pushSeconds: options.pushSeconds ?? 0,
    speech: options.speech ?? true,
    appDisabled: options.appDisabled ?? false,
    seed: options.seed ?? 60,
    rateLimitSeconds: options.rateLimitSeconds ?? 60,
    maxAudioBytes: options.maxAudioBytes ?? 26214400,
    maxAudioSeconds: options.maxAudioSeconds ?? 3600,
    transcript: options.transcript,
    reminderMs: options.reminderMs ?? 5000,
    users: options.users,
    log: options.log ?? false,
  };
  const instanceName = options.name?.trim() ?? '';
  const nameSuffix = instanceName ? ` (${instanceName})` : '';
  const transcriptText = o.transcript || 'Das ist eine Testaufnahme.';

  const features: Features = {
    speechToText: o.speech,
    textToSpeech: o.speech,
    maxAudioSeconds: o.maxAudioSeconds,
    maxAudioBytes: o.maxAudioBytes,
  };

  const agents: AgentRecord[] = [
    { slug: 'assistent', name: `Assistent${nameSuffix}`, description: 'Allgemeiner Assistent für alle Fragen im Arbeitsalltag.', personal: false },
    { slug: 'it-support', name: `IT-Support${nameSuffix}`, description: 'Hilft bei Problemen mit Rechner, Netzwerk und Zugängen.', personal: false },
  ];
  const defaultAgent = agents[0];

  const users: UserRecord[] = [
    { id: 'b1c5e0a2-0d7a-4f43-9d0e-5f1f2a3c4d01', email: 'demo@zorma.test', password: 'demo-passwort', displayName: `Demo Nutzer${nameSuffix}` },
  ];
  if (o.users) {
    o.users.split(',').forEach((entry, index) => {
      const [email, password, displayName] = entry.split(':').map((s) => s.trim());
      if (!email || !password) return;
      if (users.some((u) => u.email === email.toLowerCase())) return;
      users.push({
        id: `b1c5e0a2-0d7a-4f43-9d0e-5f1f2a3c4d${String(index + 2).padStart(2, '0')}`,
        email: email.toLowerCase(),
        password,
        displayName: displayName || email.split('@')[0],
      });
    });
  }

  // veränderlicher Zustand
  let nextId = 950;
  let sessions = new Map<string, { user: UserRecord; expiresAt: number }>();
  let conversations = new Map<string, UserState>();
  let confirmations = new Map<string, ConfirmationRecord>();
  /** „Immer erlauben“: je Person freigegebene Tools. */
  let alwaysAllowed = new Map<string, Set<string>>();
  let audios = new Map<string, AudioRecord & { userId: string }>();
  let failures = new Map<string, { count: number; blockedUntil: number }>();
  let reports: ReportRecord[] = [];
  let variedCursor = 0;
  const timers = new Set<NodeJS.Timeout>();

  const log = (...args: unknown[]) => {
    if (o.log) console.log(new Date().toISOString().slice(11, 19), ...args);
  };

  const publicUser = (u: UserRecord) => ({ id: u.id, displayName: u.displayName, email: u.email });
  const agentSummary = (a: AgentRecord) => ({ slug: a.slug, name: a.name, description: a.description });
  const agentBySlug = (slug: string | null) => agents.find((a) => a.slug === slug) ?? null;

  function stateOf(user: UserRecord): UserState {
    let state = conversations.get(user.id);
    if (!state) {
      state = { currentSlug: null, chats: new Map() };
      conversations.set(user.id, state);
      // Älterer Verlauf nur im Chat mit dem Standard-Agenten (Pagination testen)
      seedConversation(chatOf(user, defaultAgent.slug));
    }
    return state;
  }

  const currentAgentOf = (user: UserRecord) => agentBySlug(stateOf(user).currentSlug) ?? defaultAgent;

  /** Chat mit dem Agenten `slug`, ohne Angabe mit dem aktuellen Agenten. */
  function chatOf(user: UserRecord, slug?: string): Conversation {
    const state = conversations.get(user.id) ?? stateOf(user);
    const key = slug ?? currentAgentOf(user).slug;
    let conv = state.chats.get(key);
    if (!conv) {
      conv = { messages: [], agentSlug: key, results: new Map(), inFlight: new Set(), tts: new Map() };
      state.chats.set(key, conv);
    }
    return conv;
  }

  /** Chat aus dem Feld `agent` der Anfrage – unbekannter Agent: 404 wie beim Server. */
  function requestedChat(user: UserRecord, agent: unknown): Conversation {
    if (agent === undefined || agent === null || agent === '') return chatOf(user);
    if (typeof agent !== 'string' || !agentBySlug(agent)) throw new HttpError(404, 'Diesen Assistenten gibt es für dich nicht (mehr).', 'not_found');
    return chatOf(user, agent);
  }

  /** Nachricht in irgendeinem Chat der Person (Vorlesen, Melden, Bestätigungen). */
  function findOwnMessage(user: UserRecord, test: (m: StoredMessage) => boolean): { conv: Conversation; message: StoredMessage } | undefined {
    for (const conv of stateOf(user).chats.values()) {
      const message = conv.messages.find(test);
      if (message) return { conv, message };
    }
    return undefined;
  }

  function addMessage(conv: Conversation, m: Omit<StoredMessage, 'id' | 'createdAt' | 'sources' | 'audioId' | 'confirmationIds'> & Partial<StoredMessage>): StoredMessage {
    const stored: StoredMessage = {
      id: nextId++,
      createdAt: Date.now(),
      sources: [],
      audioId: null,
      confirmationIds: [],
      ...m,
    };
    conv.messages.push(stored);
    return stored;
  }

  function seedConversation(conv: Conversation) {
    const count = Math.max(0, o.seed);
    const step = 47 * 60 * 1000;
    const startAt = Date.now() - 2 * 24 * 3600 * 1000 - count * step;
    for (let i = 0; i < count; i += 1) {
      const isUser = i % 2 === 0;
      const pair = Math.floor(i / 2);
      const stored: StoredMessage = {
        id: nextId++,
        role: isUser ? 'user' : 'assistant',
        text: isUser ? `${SEED_QUESTIONS[pair % SEED_QUESTIONS.length]} (${pair + 1})` : SEED_ANSWERS[pair % SEED_ANSWERS.length],
        createdAt: startAt + i * step,
        agent: isUser ? null : { slug: defaultAgent.slug, name: defaultAgent.name },
        sources: [],
        audioId: null,
        confirmationIds: [],
      };
      conv.messages.push(stored);
    }
  }

  function serializeMessage(m: StoredMessage) {
    const audio = m.audioId ? audios.get(m.audioId) : undefined;
    return {
      id: String(m.id),
      role: m.role,
      text: m.text,
      createdAt: iso(m.createdAt),
      clientId: m.role === 'user' ? (m.clientId ?? null) : null,
      agent: m.role === 'user' ? null : m.agent,
      sources: m.sources,
      audio: audio ? { id: audio.id, durationMs: audio.durationMs, kind: audio.kind, transcript: audio.transcript } : null,
      confirmations: m.confirmationIds
        .map((id) => confirmations.get(id))
        .filter((c): c is ConfirmationRecord => !!c && c.status === 'pending' && c.expiresAt > Date.now())
        .map((c) => ({
          id: c.id,
          text: c.text,
          approveLabel: c.approveLabel,
          denyLabel: c.denyLabel,
          expiresAt: iso(c.expiresAt),
          ...(c.alwaysLabel ? { alwaysLabel: c.alwaysLabel } : {}),
        })),
    };
  }

  // ── Antwortlogik ──

  function respond(conv: Conversation, userText: string, userId: string): StoredMessage[] {
    const raw = userText.trim();
    const lower = raw.toLowerCase();
    const current = agentBySlug(conv.agentSlug) ?? defaultAgent;
    const asAgent = (a: AgentRecord) => ({ slug: a.slug, name: a.name });
    const agent = current;

    // Befehle: Antwort ohne Agent
    if (lower === '/agents' || lower === '/agent') {
      const list = agents.map((a) => `- **${a.name}** (\`${a.slug}\`) – ${a.description}`).join('\n');
      return [addMessage(conv, { role: 'assistant', agent: null, text: `Diese Agenten kannst du nutzen:\n\n${list}\n\nWechseln mit \`/agent <name>\`. Aktuell: **${current.name}**.` })];
    }
    // Wie beim Server: Im Chat eines Agenten antwortet immer dieser, gewechselt wird über die Agentenwahl
    if (/^\/agent\s+(.+)$/i.test(raw)) {
      return [addMessage(conv, { role: 'assistant', agent: null, text: `Hier schreibst du immer mit ${current.name}. Zu einem anderen wechselst du oben über den Namen – jeder hat seinen eigenen Chat.` })];
    }
    const bodyLower = lower;
    const reply = (text: string, extra: Partial<StoredMessage> = {}) => addMessage(conv, { role: 'assistant', agent: asAgent(agent), text, ...extra });

    if (bodyLower.includes('fehler')) throw new HttpError(500, 'Es ist ein interner Fehler aufgetreten.', 'internal');

    if (bodyLower.includes('lösch') || bodyLower.includes('neustart')) {
      const restart = bodyLower.includes('neustart');
      const tool = restart ? 'server_restart' : 'files_delete';
      // „Immer erlauben“ gemerkt: wie beim Server ohne Rückfrage ausführen
      if (alwaysAllowed.get(userId)?.has(tool)) {
        return [reply(`Erledigt: Ich habe ${restart ? 'den Server neu gestartet' : 'die Daten gelöscht'}. ✅`)];
      }
      const id = randomUUID();
      const record: ConfirmationRecord = {
        id,
        text: restart
          ? '**Server neu starten?**\n\nDer Server `app-01` wird neu gestartet. Das dauert etwa 2 Minuten.'
          : '**Daten löschen?**\n\nDer Ordner `Projekte/Archiv` und 14 Dateien werden endgültig gelöscht.',
        approveLabel: 'Ausführen',
        denyLabel: 'Abbrechen',
        // Zum Testen beider Darstellungen: nur der Neustart (als MCP-Tool) bietet „Immer erlauben“
        ...(restart ? { alwaysLabel: 'Immer erlauben' } : {}),
        tool,
        expiresAt: Date.now() + 10 * 60 * 1000,
        status: 'pending',
        action: restart ? 'den Server neu gestartet' : 'die Daten gelöscht',
      };
      confirmations.set(id, record);
      // Wie der Server: Der Text der Antwort ist die Zusammenfassung der Bestätigung (die App zeigt dann nur die Karte).
      return [reply(record.text, { confirmationIds: [id] })];
    }

    if (bodyLower.includes('quelle') || bodyLower.includes('vpn')) {
      return [
        reply(
          'So richtest du das **VPN** ein:\n\n1. Lade den Client aus dem Software-Portal.\n2. Melde dich mit deiner Firmen-E-Mail an.\n3. Wähle den Standort „Zorma Zentrale“.\n\nBei Problemen hilft der IT-Support.',
          { sources: VPN_SOURCES },
        ),
      ];
    }

    if (bodyLower.includes('erinner')) {
      const timer = setTimeout(() => {
        timers.delete(timer);
        addMessage(conv, { role: 'assistant', agent: asAgent(agent), text: '⏰ **Erinnerung:** Du wolltest dich an etwas erinnern lassen. Jetzt ist es so weit!' });
      }, o.reminderMs);
      timer.unref();
      timers.add(timer);
      return [reply('Alles klar, ich erinnere dich gleich noch einmal daran.')];
    }

    if (bodyLower.includes('lang')) return [reply(LONG_REPLY)];
    if (bodyLower.includes('tabelle') || bodyLower.includes('rechnung')) return [reply(TABLE_REPLY)];

    if (/^(hallo|hi|hey|moin)\b/.test(bodyLower)) {
      return [reply(`Hallo! 👋 Ich bin **${agent.name}**. Wie kann ich dir helfen?`)];
    }

    const text = VARIED_REPLIES[variedCursor % VARIED_REPLIES.length];
    variedCursor += 1;
    return [reply(text)];
  }

  // ── Anfrage-Plumbing ──

  function sendJson(res: ServerResponse, status: number, body: unknown, headers: Record<string, string> = {}) {
    const data = Buffer.from(JSON.stringify(body));
    res.writeHead(status, { 'content-type': 'application/json; charset=utf-8', 'content-length': data.length, ...headers });
    res.end(data);
  }

  async function readBody(req: IncomingMessage): Promise<Buffer> {
    const chunks: Buffer[] = [];
    let size = 0;
    for await (const chunk of req) {
      const buf = chunk as Buffer;
      size += buf.length;
      if (size > MAX_BODY_BYTES) throw new HttpError(413, 'Die Datei ist zu groß.', 'audio_too_large');
      chunks.push(buf);
    }
    return Buffer.concat(chunks);
  }

  async function readJson(req: IncomingMessage): Promise<Record<string, unknown>> {
    const buf = await readBody(req);
    if (buf.length > MAX_JSON_BYTES) throw new HttpError(413, 'Die Anfrage ist zu groß.', 'bad_request');
    if (buf.length === 0) throw new HttpError(400, 'Die Anfrage ist ungültig.', 'bad_request');
    try {
      const parsed = JSON.parse(buf.toString('utf8'));
      if (parsed === null || typeof parsed !== 'object' || Array.isArray(parsed)) throw new Error('not an object');
      return parsed as Record<string, unknown>;
    } catch {
      throw new HttpError(400, 'Die Anfrage ist ungültig (kein gültiges JSON).', 'bad_request');
    }
  }

  async function readForm(req: IncomingMessage): Promise<Form> {
    const type = req.headers['content-type'] ?? '';
    if (!/^multipart\/form-data/i.test(type)) throw new HttpError(400, 'Erwartet wird multipart/form-data.', 'bad_request');
    const buf = await readBody(req);
    try {
      return (await new Response(new Uint8Array(buf), { headers: { 'content-type': type } }).formData()) as unknown as Form;
    } catch {
      throw new HttpError(400, 'Die Anfrage ist ungültig (multipart).', 'bad_request');
    }
  }

  function authenticate(req: IncomingMessage): { user: UserRecord; token: string } {
    if (o.appDisabled) throw new HttpError(403, 'Der App-Zugang ist abgeschaltet.', 'app_disabled');
    const header = req.headers.authorization ?? '';
    const match = /^Bearer\s+(.+)$/i.exec(header);
    const session = match ? sessions.get(match[1].trim()) : undefined;
    if (!match || !session || session.expiresAt < Date.now()) {
      throw new HttpError(401, 'Bitte melde dich neu an.', 'unauthorized');
    }
    session.expiresAt = Date.now() + 90 * 24 * 3600 * 1000;
    return { user: session.user, token: match[1].trim() };
  }

  function meBody(user: UserRecord) {
    const state = stateOf(user);
    const lastOf = (a: AgentRecord) => {
      const m = state.chats.get(a.slug)?.messages.at(-1);
      return m ? { id: String(m.id), role: m.role, text: m.text.slice(0, 200), createdAt: iso(m.createdAt) } : null;
    };
    return {
      user: publicUser(user),
      currentAgent: agentSummary(currentAgentOf(user)),
      agents: agents.map((a) => ({ ...agentSummary(a), personal: a.personal, lastMessage: lastOf(a) })),
      features,
    };
  }

  type SendResult = { clientId: string; userMessage: ReturnType<typeof serializeMessage>; replies: ReturnType<typeof serializeMessage>[] };

  /** Idempotenz über clientId (10 Minuten) + künstliche Verzögerung. */
  async function runOnce(conv: Conversation, clientId: string, work: () => Promise<SendResult>): Promise<SendResult> {
    const cached = conv.results.get(clientId);
    if (cached && Date.now() - cached.at < 10 * 60 * 1000) return cached.result as SendResult;
    if (conv.inFlight.has(clientId)) throw new HttpError(409, 'Diese Nachricht wird gerade noch verarbeitet.', 'in_progress');
    conv.inFlight.add(clientId);
    try {
      const result = await work();
      conv.results.set(clientId, { at: Date.now(), result });
      return result;
    } finally {
      conv.inFlight.delete(clientId);
    }
  }

  function requireString(body: Record<string, unknown>, key: string, max?: number): string {
    const v = body[key];
    if (typeof v !== 'string' || v.trim() === '') throw new HttpError(400, `Das Feld „${key}“ fehlt oder ist leer.`, 'bad_request');
    if (max && v.length > max) throw new HttpError(400, `Das Feld „${key}“ ist zu lang.`, 'bad_request');
    return v;
  }

  function parseId(value: string | null, name: string): number | null {
    if (value === null || value === '') return null;
    if (!/^\d+$/.test(value)) throw new HttpError(400, `Der Parameter „${name}“ ist ungültig.`, 'bad_request');
    return Number(value);
  }

  function formatDuration(ms: number): string {
    const total = Math.round(ms / 1000);
    return `${String(Math.floor(total / 60)).padStart(2, '0')}:${String(total % 60).padStart(2, '0')}`;
  }

  function validateAudioFile(form: Form): File {
    const file = form.get('file');
    if (!(file instanceof File)) throw new HttpError(400, 'Das Feld „file“ fehlt.', 'bad_request');
    const mime = file.type.split(';')[0].trim().toLowerCase();
    if (!ALLOWED_MIME.includes(mime)) throw new HttpError(415, 'Dieses Audioformat wird nicht unterstützt.', 'audio_unsupported');
    if (file.size > o.maxAudioBytes) throw new HttpError(413, 'Die Aufnahme ist zu groß.', 'audio_too_large');
    if (file.size === 0) throw new HttpError(400, 'Die Audiodatei ist leer.', 'bad_request');
    return file;
  }

  function transcriptFrom(form: Form): string {
    const override = form.get('mockTranscript');
    return typeof override === 'string' ? override : transcriptText;
  }

  function requireSpeech() {
    if (!o.speech) throw new HttpError(409, 'Die Spracherkennung ist auf dem Server nicht eingerichtet.', 'speech_not_configured');
  }

  function serveBytes(req: IncomingMessage, res: ServerResponse, data: Buffer, contentType: string, extra: Record<string, string> = {}) {
    const range = req.headers.range;
    const base = { 'content-type': contentType, 'accept-ranges': 'bytes', ...extra };
    if (range) {
      const m = /^bytes=(\d*)-(\d*)$/.exec(range.trim());
      let start = 0;
      let end = data.length - 1;
      let valid = !!m;
      if (m) {
        if (m[1] === '' && m[2] !== '') {
          start = Math.max(0, data.length - Number(m[2]));
        } else if (m[1] !== '') {
          start = Number(m[1]);
          if (m[2] !== '') end = Math.min(Number(m[2]), data.length - 1);
        } else {
          valid = false;
        }
        if (start > end || start >= data.length) valid = false;
      }
      if (!valid) {
        res.writeHead(416, { ...base, 'content-range': `bytes */${data.length}`, 'content-length': 0 });
        res.end();
        return;
      }
      const slice = data.subarray(start, end + 1);
      res.writeHead(206, { ...base, 'content-range': `bytes ${start}-${end}/${data.length}`, 'content-length': slice.length });
      res.end(req.method === 'HEAD' ? undefined : slice);
      return;
    }
    res.writeHead(200, { ...base, 'content-length': data.length });
    res.end(req.method === 'HEAD' ? undefined : data);
  }

  // ── Routen ──

  async function route(req: IncomingMessage, res: ServerResponse, url: URL) {
    const method = req.method ?? 'GET';
    const path = url.pathname.replace(/\/+$/, '') || '/';

    // Test-Hilfen
    if (path === '/__mock/health') return sendJson(res, 200, { ok: true, ...(instanceName ? { name: instanceName } : null) });
    if (path === '/__mock/reset' && method === 'POST') {
      reset();
      return sendJson(res, 200, { ok: true });
    }
    if (path === '/__mock/reports' && method === 'GET') return sendJson(res, 200, reports);
    if (path === '/__mock/push' && method === 'POST') {
      const body = await readJson(req);
      const email = typeof body.email === 'string' ? body.email.toLowerCase() : users[0].email;
      const user = users.find((u) => u.email === email);
      if (!user) throw new HttpError(404, 'Nutzer nicht gefunden.', 'not_found');
      const conv = requestedChat(user, body.agent);
      const current = agentBySlug(conv.agentSlug) ?? defaultAgent;
      const m = addMessage(conv, { role: 'assistant', agent: { slug: current.slug, name: current.name }, text: requireString(body, 'text') });
      return sendJson(res, 200, serializeMessage(m));
    }

    if (!path.startsWith(PREFIX)) throw new HttpError(404, 'Nicht gefunden.', 'not_found');
    const rest = path.slice(PREFIX.length) || '/';

    if (rest === '/info' && method === 'GET') {
      return sendJson(res, 200, { product: 'AgentHelper', apiVersion: 1, serverVersion: '1.4.0-mock', appEnabled: !o.appDisabled, features });
    }

    if (rest === '/auth/login' && method === 'POST') {
      if (o.appDisabled) throw new HttpError(403, 'Der App-Zugang ist abgeschaltet.', 'app_disabled');
      const body = await readJson(req);
      const username = requireString(body, 'username').trim().toLowerCase();
      const password = requireString(body, 'password');
      const platform = body.platform;
      if (platform !== undefined && platform !== 'ios' && platform !== 'android' && platform !== 'web') {
        throw new HttpError(400, 'Die Plattform ist ungültig.', 'bad_request');
      }
      const fail = failures.get(username) ?? { count: 0, blockedUntil: 0 };
      if (fail.blockedUntil > Date.now()) {
        const wait = Math.ceil((fail.blockedUntil - Date.now()) / 1000);
        throw new HttpError(429, 'Zu viele Versuche. Bitte warte einen Moment und versuche es erneut.', 'rate_limited', { 'retry-after': String(wait) });
      }
      const user = users.find((u) => u.email === username);
      if (!user || user.password !== password) {
        fail.count += 1;
        if (fail.count >= 5) {
          fail.blockedUntil = Date.now() + o.rateLimitSeconds * 1000;
          fail.count = 0;
        }
        failures.set(username, fail);
        throw new HttpError(401, 'Benutzername oder Passwort stimmt nicht.', 'invalid_credentials');
      }
      failures.delete(username);
      const token = randomBytes(32).toString('base64url');
      const expiresAt = Date.now() + 90 * 24 * 3600 * 1000;
      sessions.set(token, { user, expiresAt });
      return sendJson(res, 200, { token, expiresAt: iso(expiresAt), user: publicUser(user) });
    }

    // alles Weitere braucht Anmeldung
    const { user, token } = authenticate(req);
    const state = stateOf(user);

    if (rest === '/auth/logout' && method === 'POST') {
      sessions.delete(token);
      res.writeHead(204);
      return res.end();
    }

    if (rest === '/me' && method === 'GET') return sendJson(res, 200, meBody(user));

    if (rest === '/agent' && method === 'POST') {
      const body = await readJson(req);
      if (!('slug' in body) || (body.slug !== null && typeof body.slug !== 'string')) {
        throw new HttpError(400, 'Das Feld „slug“ fehlt.', 'bad_request');
      }
      if (body.slug === null) {
        state.currentSlug = null;
      } else {
        const found = agentBySlug(body.slug);
        if (!found) throw new HttpError(404, 'Diesen Agenten gibt es nicht.', 'not_found');
        state.currentSlug = found.slug;
      }
      return sendJson(res, 200, meBody(user));
    }

    if (rest === '/messages' && method === 'GET') {
      const conv = requestedChat(user, url.searchParams.get('agent') ?? undefined);
      const before = parseId(url.searchParams.get('before'), 'before');
      const after = parseId(url.searchParams.get('after'), 'after');
      const limitParam = url.searchParams.get('limit');
      let limit = 50;
      if (limitParam !== null) {
        if (!/^\d+$/.test(limitParam) || Number(limitParam) < 1) throw new HttpError(400, 'Der Parameter „limit“ ist ungültig.', 'bad_request');
        limit = Math.min(Number(limitParam), 200);
      }
      let list = conv.messages;
      let hasMore = false;
      if (after !== null) {
        // hasMore in Blätterrichtung: Es gibt noch neuere Nachrichten als diese Seite.
        list = list.filter((m) => m.id > after && (before === null || m.id < before));
        hasMore = list.length > limit;
        list = list.slice(0, limit);
      } else {
        if (before !== null) list = list.filter((m) => m.id < before);
        hasMore = list.length > limit;
        list = list.slice(-limit);
      }
      return sendJson(res, 200, { messages: list.map((m) => serializeMessage(m)), hasMore });
    }

    if (rest === '/messages' && method === 'POST') {
      const body = await readJson(req);
      const text = requireString(body, 'text', 20000);
      const clientId = requireString(body, 'clientId');
      const conv = requestedChat(user, body.agent);
      const result = await runOnce(conv, clientId, async () => {
        await sleep(o.delayMs);
        const userMessage = addMessage(conv, { role: 'user', agent: null, text, clientId });
        const replies = respond(conv, text, user.id);
        return { clientId, userMessage: serializeMessage(userMessage), replies: replies.map((m) => serializeMessage(m)) };
      });
      return sendJson(res, 200, result);
    }

    if (rest === '/audio' && method === 'POST') {
      requireSpeech();
      const form = await readForm(req);
      const conv = requestedChat(user, form.get('agent') ?? undefined);
      const file = validateAudioFile(form);
      const kind = form.get('kind');
      if (kind !== 'voice' && kind !== 'recording') throw new HttpError(400, 'Das Feld „kind“ muss „voice“ oder „recording“ sein.', 'bad_request');
      const clientId = form.get('clientId');
      if (typeof clientId !== 'string' || clientId === '') throw new HttpError(400, 'Das Feld „clientId“ fehlt.', 'bad_request');
      const durationRaw = form.get('durationMs');
      if (typeof durationRaw !== 'string' || !/^\d+$/.test(durationRaw)) throw new HttpError(400, 'Das Feld „durationMs“ muss eine Ganzzahl sein.', 'bad_request');
      const durationMs = Number(durationRaw);
      if (durationMs > o.maxAudioSeconds * 1000) throw new HttpError(413, 'Die Aufnahme ist zu lang.', 'audio_too_large');
      const noteRaw = form.get('note');
      const note = kind === 'recording' && typeof noteRaw === 'string' && noteRaw.trim() ? noteRaw.trim() : undefined;
      const transcript = transcriptFrom(form);
      const data = Buffer.from(await file.arrayBuffer());
      const mime = file.type.split(';')[0].trim().toLowerCase();

      const result = await runOnce(conv, clientId, async () => {
        await sleep(o.delayMs);
        if (transcript.trim() === '') throw new HttpError(422, 'Ich konnte in der Aufnahme nichts verstehen.', 'empty_transcript');
        const audio: AudioRecord & { userId: string } = { id: randomUUID(), data, mime, durationMs, kind, transcript, userId: user.id };
        audios.set(audio.id, audio);
        const userMessage = addMessage(conv, { role: 'user', agent: null, text: note ?? transcript, audioId: audio.id, clientId });
        let replies: StoredMessage[];
        if (kind === 'voice') {
          replies = respond(conv, transcript, user.id);
        } else {
          const current = agentBySlug(conv.agentSlug) ?? defaultAgent;
          const lines = [
            `Ich habe die Aufnahme (${formatDuration(durationMs)}) verarbeitet.`,
            note ? `Zu deiner Notiz „${note}“:` : 'Zusammenfassung:',
            `\n- Inhalt laut Transkript: _${transcript}_\n- Aufgaben erkannt: **keine**\n- Offene Fragen: **keine**`,
          ];
          replies = [addMessage(conv, { role: 'assistant', agent: { slug: current.slug, name: current.name }, text: lines.join('\n') })];
        }
        return { clientId, userMessage: serializeMessage(userMessage), replies: replies.map((m) => serializeMessage(m)) };
      });
      return sendJson(res, 200, result);
    }

    if (rest === '/transcribe' && method === 'POST') {
      requireSpeech();
      const form = await readForm(req);
      validateAudioFile(form);
      const transcript = transcriptFrom(form);
      await sleep(Math.min(o.delayMs, 600));
      // Wie der Server: Ein Diktat ohne erkannten Text ist kein Fehler.
      return sendJson(res, 200, { text: transcript.trim() });
    }

    let m = /^\/audio\/([^/]+)$/.exec(rest);
    if (m && (method === 'GET' || method === 'HEAD')) {
      const audio = audios.get(decodeURIComponent(m[1]));
      if (!audio || audio.userId !== user.id) throw new HttpError(404, 'Die Aufnahme wurde nicht gefunden.', 'not_found');
      return serveBytes(req, res, audio.data, audio.mime);
    }

    m = /^\/messages\/([^/]+)\/speech$/.exec(rest);
    if (m && (method === 'GET' || method === 'HEAD')) {
      if (!o.speech) throw new HttpError(409, 'Die Sprachausgabe ist auf dem Server nicht eingerichtet.', 'speech_not_configured');
      const id = Number(m[1]);
      const found = /^\d+$/.test(m[1]) ? findOwnMessage(user, (x) => x.id === id) : undefined;
      const message = found?.message;
      if (!found || !message || message.role !== 'assistant') throw new HttpError(404, 'Die Nachricht wurde nicht gefunden.', 'not_found');
      const conv = found.conv;
      let data = conv.tts.get(id);
      if (!data) {
        // ca. 1–6 s, grob proportional zur Textlänge
        data = buildSilentMp3(Math.min(6000, Math.max(1000, message.text.length * 40)));
        conv.tts.set(id, data);
      }
      await sleep(Math.min(o.delayMs, 400));
      return serveBytes(req, res, data, 'audio/mpeg', { 'cache-control': 'private, max-age=86400' });
    }

    m = /^\/messages\/([^/]+)\/report$/.exec(rest);
    if (m && method === 'POST') {
      const body = (req.headers['content-type'] ?? '').includes('json') ? await readJson(req) : {};
      const reason = typeof body.reason === 'string' ? body.reason.trim() : '';
      if (reason.length > 1000) throw new HttpError(400, 'Der Grund ist zu lang.', 'bad_request');
      const message = /^\d+$/.test(m[1]) ? findOwnMessage(user, (x) => x.id === Number(m![1]))?.message : undefined;
      if (!message || message.role !== 'assistant') throw new HttpError(404, 'Diese Antwort gibt es nicht.', 'not_found');
      reports = reports.filter((r) => !(r.messageId === m![1] && r.userId === user.id));
      reports.push({ messageId: m[1], userId: user.id, reason, text: message.text, createdAt: iso(Date.now()) });
      res.writeHead(204);
      return res.end();
    }

    m = /^\/confirmations\/([^/]+)$/.exec(rest);
    if (m && method === 'POST') {
      const body = await readJson(req);
      const decision = body.decision;
      if (decision !== 'approve' && decision !== 'deny' && decision !== 'always') {
        throw new HttpError(400, 'Das Feld „decision“ muss „approve“, „deny“ oder „always“ sein.', 'bad_request');
      }
      if (!/^[0-9a-f-]{36}$/i.test(m[1])) throw new HttpError(404, 'Diese Anfrage gibt es nicht (mehr).', 'not_found');
      const record = confirmations.get(m[1]);
      const owner = record ? findOwnMessage(user, (x) => x.confirmationIds.includes(record.id)) : undefined;
      const owned = !!owner;
      await sleep(Math.min(o.delayMs, 600));
      // Wie der Server: unbekannte oder fremde Anfrage → 200 mit Hinweis, nichts entschieden.
      if (!record || !owned) return sendJson(res, 200, { notice: 'Diese Anfrage gibt es nicht (mehr).', settled: null, replies: [] });
      if (record.status !== 'pending') {
        const approved = record.status === 'approved';
        return sendJson(res, 200, { notice: approved ? 'Das wurde schon bestätigt.' : 'Das wurde schon abgebrochen.', settled: approved ? 'approved' : 'denied', replies: [] });
      }
      if (record.expiresAt <= Date.now()) {
        return sendJson(res, 200, { notice: 'Die Anfrage ist abgelaufen – bitte stoß die Aktion noch einmal an.', settled: 'expired', replies: [] });
      }
      const approve = decision !== 'deny';
      // Wie der Server: „always“ ohne angebotenes „Immer erlauben“ wirkt wie „approve“
      const always = decision === 'always' && !!record.alwaysLabel;
      if (always) {
        const set = alwaysAllowed.get(user.id) ?? new Set<string>();
        set.add(record.tool);
        alwaysAllowed.set(user.id, set);
      }
      record.status = approve ? 'approved' : 'denied';
      const conv = owner!.conv;
      const current = agentBySlug(conv.agentSlug) ?? defaultAgent;
      const text =
        approve
          ? `Erledigt: Ich habe ${record.action}. ✅`
          : 'Okay, ich habe nichts verändert. Die Aktion wurde abgebrochen.';
      const reply = addMessage(conv, { role: 'assistant', agent: approve ? { slug: current.slug, name: current.name } : null, text });
      return sendJson(res, 200, {
        notice: always ? 'Bestätigt – künftig ohne Rückfrage.' : approve ? 'Bestätigt.' : 'Abgebrochen.',
        settled: approve ? 'approved' : 'denied',
        replies: [serializeMessage(reply)],
      });
    }

    throw new HttpError(404, 'Nicht gefunden.', 'not_found');
  }

  function reset() {
    sessions = new Map();
    conversations = new Map();
    confirmations = new Map();
    alwaysAllowed = new Map();
    audios = new Map();
    failures = new Map();
    reports = [];
    nextId = 950;
    variedCursor = 0;
    for (const t of timers) clearTimeout(t);
    timers.clear();
  }

  const server = createServer((req, res) => {
    const started = Date.now();
    const url = new URL(req.url ?? '/', 'http://mock.local');
    const isApi = url.pathname.startsWith('/api/app/');
    if (isApi) {
      res.setHeader('access-control-allow-origin', '*');
      res.setHeader('access-control-allow-headers', 'authorization, content-type, range');
      res.setHeader('access-control-allow-methods', 'GET, POST, DELETE, OPTIONS');
      res.setHeader('access-control-expose-headers', 'content-range, accept-ranges');
      res.setHeader('access-control-max-age', '600');
    }
    res.on('finish', () => log(req.method, url.pathname + url.search, res.statusCode, `${Date.now() - started}ms`));
    if (req.method === 'OPTIONS') {
      res.writeHead(204);
      res.end();
      return;
    }
    route(req, res, url).catch((error: unknown) => {
      if (res.headersSent) {
        res.destroy();
        return;
      }
      if (error instanceof HttpError) {
        const body: { error: string; code?: ErrorCode } = { error: error.message };
        if (error.code) body.code = error.code;
        sendJson(res, error.status, body, error.headers);
      } else {
        console.error(error);
        sendJson(res, 500, { error: 'Es ist ein interner Fehler aufgetreten.', code: 'internal' });
      }
    });
  });

  // Proaktive Nachrichten
  let pushCounter = 0;
  if (o.pushSeconds > 0) {
    const interval = setInterval(() => {
      pushCounter += 1;
      for (const user of users) {
        if (!conversations.has(user.id)) continue;
        const conv = chatOf(user);
        const current = agentBySlug(conv.agentSlug) ?? defaultAgent;
        addMessage(conv, { role: 'assistant', agent: { slug: current.slug, name: current.name }, text: `🔔 **Hinweis ${pushCounter}:** Das ist eine proaktive Nachricht des Mock-Servers.` });
      }
    }, o.pushSeconds * 1000);
    interval.unref();
    timers.add(interval);
  }

  await new Promise<void>((resolve, reject) => {
    server.once('error', reject);
    server.listen(o.port, o.host, () => resolve());
  });
  const address = server.address();
  const port = typeof address === 'object' && address ? address.port : o.port;

  return {
    server,
    port,
    url: `http://localhost:${port}`,
    reset,
    close: () =>
      new Promise<void>((resolve) => {
        for (const t of timers) clearTimeout(t);
        timers.clear();
        server.closeAllConnections();
        server.close(() => resolve());
      }),
  };
}

// ───────────────────────────── Start als Skript ─────────────────────────────

const isMain = !!process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href;
if (isMain) {
  const options = optionsFromEnv(process.env);
  startMockServer({ ...options, host: process.env.HOST }).then(
    (mock) => {
      console.log(`AgentHelper Mock-Server läuft auf ${mock.url}${PREFIX}`);
      if (options.name) console.log(`Name dieser Instanz: ${options.name}`);
      console.log('Anmeldung: demo@zorma.test / demo-passwort');
      console.log(
        `Verzögerung ${options.delayMs} ms · Sprache ${options.speech ? 'an' : 'aus'} · Push ${options.pushSeconds ? `alle ${options.pushSeconds} s` : 'aus'}${options.appDisabled ? ' · App-Zugang AUS' : ''}`,
      );
      const stop = () => {
        mock.close().then(() => process.exit(0));
      };
      process.on('SIGINT', stop);
      process.on('SIGTERM', stop);
    },
    (error) => {
      console.error('Mock-Server konnte nicht starten:', error);
      process.exit(1);
    },
  );
}
