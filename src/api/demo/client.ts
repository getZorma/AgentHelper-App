/**
 * Demo-Modus: ein {@link ApiClient}, der komplett auf dem Gerät läuft – ohne Server, ohne Netz. Er antwortet mit den
 * festen Beispielantworten aus `content.ts` und spielt fürs Vorlesen mitgelieferte Sprachdateien ab.
 *
 * Gedacht zum Ausprobieren ohne eigenen Server (und für die App-Prüfung durch Apple und Google). Nichts verlässt das
 * Gerät; der Verlauf lebt nur im Speicher und beginnt nach jedem App-Start neu.
 */
import { ApiError, type ApiClient } from '../client';
import type {
  AgentSummary,
  ConfirmationRequest,
  ConfirmationResult,
  Features,
  Me,
  Message,
  MessagesPage,
  SendResult,
  User,
} from '../types';

import {
  DEMO_AGENTS,
  DEMO_DICTATIONS,
  DEMO_RECORDING_TRANSCRIPT,
  DEMO_REPLIES,
  DEMO_VOICE_TRANSCRIPTS,
  demoReplyFor,
  type DemoAgentSlug,
  type DemoReplyKey,
} from './content';
import { DEMO_SPEECH } from './speech';

/** Base-URL einer Demo-Sitzung (kein echter Server). */
export const DEMO_BASE_URL = 'demo://agenthelper';
export const DEMO_TOKEN = 'demo';
export const DEMO_USER: User = { id: 'demo', displayName: 'Demo', email: 'demo@musterfirma.example' };

export function isDemoBaseUrl(baseUrl: string | null | undefined): boolean {
  return baseUrl === DEMO_BASE_URL;
}

export type DemoApiClient = ApiClient & {
  demo: true;
  /** Mitgelieferte Sprachausgabe einer Antwort (Asset-Modul) oder `null`. */
  speechAsset(messageId: string): number | null;
};

export function isDemoClient(api: ApiClient | null | undefined): api is DemoApiClient {
  return !!api && (api as Partial<DemoApiClient>).demo === true;
}

const FEATURES: Features = { speechToText: true, textToSpeech: true, maxAudioSeconds: 3600, maxAudioBytes: 25 * 1024 * 1024 };
const DEFAULT_AGENT: DemoAgentSlug = 'assistent';

/** Wie lange „der Server“ nachdenkt – kurz, aber lang genug, dass man die Tipp-Anzeige sieht. */
const DELAY = { reply: 1200, audio: 1600, transcribe: 700 } as const;

type StoredMessage = Message & { speech?: DemoReplyKey; confirmationIds: string[] };
type StoredConfirmation = { request: ConfirmationRequest; chat: DemoAgentSlug; status: 'pending' | 'approved' | 'denied'; messageId: string };

function wait(ms: number, signal?: AbortSignal): Promise<void> {
  return new Promise((resolve, reject) => {
    const aborted = () => new ApiError('Abgebrochen.', 0, undefined, 'aborted');
    if (signal?.aborted) return reject(aborted());
    const timer = setTimeout(() => {
      signal?.removeEventListener('abort', onAbort);
      resolve();
    }, ms);
    const onAbort = () => {
      clearTimeout(timer);
      reject(aborted());
    };
    signal?.addEventListener('abort', onAbort, { once: true });
  });
}

function notFound(): ApiError {
  return new ApiError('Diesen Assistenten gibt es für dich nicht (mehr).', 404, 'not_found');
}

export function createDemoClient(): DemoApiClient {
  // IDs aufsteigend und über App-Starts hinweg größer als zuvor (für „ungelesen“).
  let nextId = Date.now();
  let current: DemoAgentSlug = DEFAULT_AGENT;
  let dictation = 0;
  /** „Immer erlauben“ beim Neustart gewählt: weitere Neustarts ohne Rückfrage (wie beim Server). */
  let restartAlwaysAllowed = false;
  const chats = new Map<DemoAgentSlug, StoredMessage[]>(DEMO_AGENTS.map((a) => [a.slug, []]));
  const confirmations = new Map<string, StoredConfirmation>();
  const results = new Map<string, SendResult>();
  const audioFiles = new Map<string, string>();
  const speechOf = new Map<string, DemoReplyKey>();

  const agentOf = (slug: DemoAgentSlug) => DEMO_AGENTS.find((a) => a.slug === slug)!;

  function chatFor(agent?: string | null): DemoAgentSlug {
    if (!agent) return current;
    if (!chats.has(agent as DemoAgentSlug)) throw notFound();
    return agent as DemoAgentSlug;
  }

  function serialize(m: StoredMessage): Message {
    const { speech: _speech, confirmationIds, ...message } = m;
    return {
      ...message,
      confirmations: confirmationIds
        .map((id) => confirmations.get(id))
        .filter((c): c is StoredConfirmation => !!c && c.status === 'pending')
        .map((c) => c.request),
    };
  }

  function add(chat: DemoAgentSlug, m: Partial<StoredMessage> & Pick<Message, 'role' | 'text'>): StoredMessage {
    const stored: StoredMessage = {
      id: String(nextId++),
      createdAt: new Date().toISOString(),
      clientId: null,
      agent: null,
      sources: [],
      audio: null,
      confirmations: [],
      confirmationIds: [],
      ...m,
    };
    chats.get(chat)!.push(stored);
    if (stored.speech) speechOf.set(stored.id, stored.speech);
    return stored;
  }

  function reply(chat: DemoAgentSlug, key: DemoReplyKey, extra: Partial<StoredMessage> = {}): StoredMessage {
    const r = DEMO_REPLIES[key] as { text: string; sources?: Message['sources'] };
    const a = agentOf(chat);
    return add(chat, { role: 'assistant', text: r.text, sources: r.sources ?? [], agent: { slug: a.slug, name: a.name }, speech: key, ...extra });
  }

  function respond(chat: DemoAgentSlug, text: string): StoredMessage[] {
    const key = demoReplyFor(chat, text);
    if (key !== 'restart') return [reply(chat, key)];
    if (restartAlwaysAllowed) return [reply(chat, 'i_restart_done')];
    const id = `demo-confirm-${nextId}`;
    const message = reply(chat, 'i_restart', { confirmationIds: [id] });
    confirmations.set(id, {
      chat,
      status: 'pending',
      messageId: message.id,
      request: {
        id,
        text: DEMO_REPLIES.i_restart.text,
        approveLabel: 'Ausführen',
        denyLabel: 'Abbrechen',
        alwaysLabel: 'Immer erlauben',
        expiresAt: new Date(Date.now() + 24 * 3600 * 1000).toISOString(),
      },
    });
    return [message];
  }

  function lastMessage(slug: DemoAgentSlug): AgentSummary['lastMessage'] {
    const m = chats.get(slug)!.at(-1);
    return m ? { id: m.id, role: m.role, text: m.text.slice(0, 200), createdAt: m.createdAt } : null;
  }

  function me(): Me {
    const summary = (slug: DemoAgentSlug): AgentSummary => {
      const a = agentOf(slug);
      return { slug: a.slug, name: a.name, description: a.description };
    };
    return {
      user: DEMO_USER,
      currentAgent: summary(current),
      agents: DEMO_AGENTS.map((a) => ({ ...summary(a.slug), lastMessage: lastMessage(a.slug) })),
      features: FEATURES,
    };
  }

  function result(clientId: string, userMessage: StoredMessage, replies: StoredMessage[]): SendResult {
    const r = { clientId, userMessage: serialize(userMessage), replies: replies.map(serialize) };
    results.set(clientId, r);
    return r;
  }

  return {
    demo: true,
    baseUrl: DEMO_BASE_URL,
    authHeaders: () => ({}),

    me: async () => me(),

    setAgent: async (slug) => {
      current = slug ? chatFor(slug) : DEFAULT_AGENT;
      return me();
    },

    listMessages: async (p = {}) => {
      const all = chats.get(chatFor(p.agent))!;
      const limit = Math.max(1, p.limit ?? 50);
      let page: StoredMessage[];
      let hasMore: boolean;
      if (p.after) {
        const newer = all.filter((m) => BigInt(m.id) > BigInt(p.after!));
        page = newer.slice(0, limit);
        hasMore = newer.length > limit;
      } else {
        const older = p.before ? all.filter((m) => BigInt(m.id) < BigInt(p.before!)) : all;
        page = older.slice(-limit);
        hasMore = older.length > limit;
      }
      return { messages: page.map(serialize), hasMore } satisfies MessagesPage;
    },

    sendMessage: async (req, signal) => {
      const done = results.get(req.clientId);
      if (done) return done;
      const chat = chatFor(req.agent);
      const userMessage = add(chat, { role: 'user', text: req.text, clientId: req.clientId });
      await wait(DELAY.reply, signal).catch((e) => {
        // Abgebrochen: wie beim Server bleibt die Nachricht trotzdem stehen.
        results.set(req.clientId, result(req.clientId, userMessage, respond(chat, req.text)));
        throw e;
      });
      return result(req.clientId, userMessage, respond(chat, req.text));
    },

    sendAudio: async (p, signal) => {
      const done = results.get(p.clientId);
      if (done) return done;
      const chat = chatFor(p.agent);
      await wait(DELAY.audio, signal);
      const transcript = p.kind === 'recording' ? DEMO_RECORDING_TRANSCRIPT : DEMO_VOICE_TRANSCRIPTS[chat];
      const note = p.kind === 'recording' ? p.note?.trim() : undefined;
      const audioId = `demo-audio-${nextId}`;
      audioFiles.set(audioId, p.file.uri);
      const userMessage = add(chat, {
        role: 'user',
        text: note || transcript,
        clientId: p.clientId,
        audio: { id: audioId, durationMs: Math.max(0, Math.round(p.durationMs)), kind: p.kind, transcript },
      });
      const replies = p.kind === 'recording' ? [reply(chat, 'p_summary')] : chat === 'protokoll' ? [reply(chat, 'p_note')] : respond(chat, transcript);
      return result(p.clientId, userMessage, replies);
    },

    transcribe: async (_file, signal) => {
      await wait(DELAY.transcribe, signal);
      const text = DEMO_DICTATIONS[dictation % DEMO_DICTATIONS.length];
      dictation += 1;
      return { text };
    },

    decideConfirmation: async (id, decision): Promise<ConfirmationResult> => {
      const c = confirmations.get(id);
      if (!c) return { notice: 'Diese Anfrage gibt es nicht (mehr).', settled: null, replies: [] };
      if (c.status !== 'pending') return { notice: 'Schon entschieden.', settled: c.status, replies: [] };
      const approve = decision !== 'deny';
      await wait(approve ? DELAY.reply : 0);
      c.status = approve ? 'approved' : 'denied';
      const replies = approve ? [serialize(reply(c.chat, 'i_restart_done'))] : [];
      if (decision === 'always') restartAlwaysAllowed = true;
      const notice = decision === 'always' ? 'Bestätigt – künftig ohne Rückfrage.' : approve ? 'Bestätigt.' : 'Abgebrochen.';
      return { notice, settled: c.status, replies };
    },

    reportMessage: async () => {},

    // Werden in der Demo nicht über das Netz geladen: Vorlesen über `speechAsset`, eigene Aufnahmen über die lokale Datei.
    speechUrl: (messageId) => `${DEMO_BASE_URL}/speech/${messageId}`,
    audioUrl: (audioId) => audioFiles.get(audioId) ?? `${DEMO_BASE_URL}/audio/${audioId}`,

    logout: async () => {},

    speechAsset: (messageId) => {
      const key = speechOf.get(messageId);
      return key ? DEMO_SPEECH[key] : null;
    },
  };
}
