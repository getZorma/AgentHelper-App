/**
 * Chat-Store: Jeder Agent hat seinen eigenen Chat. Die Daten liegen je Chat unter `chats[<agent-slug>]`
 * (`''` = kein Agent bekannt bzw. keiner freigeschaltet – der Server nimmt dann den aktuellen Agenten).
 * Welcher Chat gerade offen ist, steht in `active`.
 */
import { useShallow } from 'zustand/react/shallow';
import { create } from 'zustand';

import type { ConfirmationResult, Message, SendResult } from '@/api/types';

/** Noch nicht vom Server bestätigte eigene Nachricht (Text, Sprachnachricht oder lange Aufnahme). */
export type PendingItem = {
  clientId: string;
  kind: 'text' | 'voice' | 'recording';
  text: string;
  localAudioUri?: string;
  durationMs?: number;
  status: 'sending' | 'failed';
  error?: string;
  createdAt: string;
};

export type ChatNotice = { id: string; text: string; afterId: string | null; createdAt: string };

/** Ein Chat (mit einem Agenten). */
export type ChatData = {
  /** Aufsteigend nach id, ohne Duplikate. */
  messages: Message[];
  pending: PendingItem[];
  /** Gibt es ältere Nachrichten auf dem Server? */
  hasMore: boolean;
  /** Lokale Hinweise im Verlauf, jeweils hinter der Nachricht `afterId`. */
  notices: ChatNotice[];
  /** Eine Nachricht ist beim Server angekommen, die Antwort steht noch aus (nach Verbindungsabbruch). */
  awaitingReplyAfter: string | null;
  /** Erstladen erledigt. */
  loaded: boolean;
};

/** Schlüssel eines Chats: Slug des Agenten, `''` ohne bekannten Agenten. */
export type ChatKey = string;

/** Parameter für die API: Chat mit diesem Agenten (`''` = der des aktuellen Agenten auf dem Server). */
export const agentParam = (chat: ChatKey): { agent?: string } => (chat ? { agent: chat } : {});

type ChatState = {
  /** Der gerade offene Chat; `null`, solange noch nicht feststeht, mit wem (Profil lädt noch). */
  active: ChatKey | null;
  chats: Record<ChatKey, ChatData>;
  /** Lokale Audio-URIs zu Server-Nachrichten (aus aufgelösten Pending-Einträgen), damit die Wiedergabe ohne Download klappt. */
  localAudio: Record<string, string>;
  /** Bereits entschiedene Bestätigungen (id → Ergebnis), damit die Karte das Ergebnis zeigt. */
  decided: Record<string, { settled: ConfirmationResult['settled']; notice: string }>;

  setActive(chat: ChatKey): void;
  mergeMessages(chat: ChatKey, msgs: Message[]): void;
  setHasMore(chat: ChatKey, hasMore: boolean): void;
  setLoaded(chat: ChatKey, loaded: boolean): void;
  addNotice(chat: ChatKey, text: string): void;
  setAwaitingReplyAfter(chat: ChatKey, id: string | null): void;
  markDecided(id: string, r: { settled: ConfirmationResult['settled']; notice: string }): void;
  addPending(chat: ChatKey, p: PendingItem): void;
  /** Die folgenden finden den Chat selbst über die (eindeutige) `clientId`. */
  resolvePending(clientId: string, r: SendResult): void;
  failPending(clientId: string, error: string): void;
  retryPending(clientId: string): void;
  removePending(clientId: string): void;
  reset(): void;
};

/** Vergleicht Nachrichten-IDs numerisch (bigint als String). */
export function compareIds(a: string, b: string): number {
  if (a.length !== b.length && /^\d+$/.test(a) && /^\d+$/.test(b)) return a.length - b.length;
  return a < b ? -1 : a > b ? 1 : 0;
}

function merge(existing: Message[], incoming: Message[]): Message[] {
  if (incoming.length === 0) return existing;
  const byId = new Map<string, Message>();
  for (const m of existing) byId.set(m.id, m);
  for (const m of incoming) byId.set(m.id, m);
  return [...byId.values()].sort((x, y) => compareIds(x.id, y.id));
}

/** Leerer Chat (eingefroren und geteilt, damit Selektoren eine stabile Referenz bekommen). */
export const EMPTY_CHAT: ChatData = Object.freeze({
  messages: [],
  pending: [],
  hasMore: true,
  notices: [],
  awaitingReplyAfter: null,
  loaded: false,
}) as ChatData;

const initial = () => ({
  active: null as ChatKey | null,
  chats: {} as Record<ChatKey, ChatData>,
  localAudio: {} as Record<string, string>,
  decided: {} as ChatState['decided'],
});

let noticeSeq = 0;

type Draft = Pick<ChatState, 'chats'>;

/** Ändert einen Chat (legt ihn bei Bedarf an). */
const update = (s: Draft, chat: ChatKey, patch: (c: ChatData) => Partial<ChatData>): Draft => {
  const current = s.chats[chat] ?? EMPTY_CHAT;
  return { chats: { ...s.chats, [chat]: { ...current, ...patch(current) } } };
};

/** In welchem Chat steht die wartende Nachricht? */
export function chatOfPending(clientId: string, chats = useChatStore.getState().chats): ChatKey | undefined {
  return Object.keys(chats).find((k) => chats[k].pending.some((p) => p.clientId === clientId));
}

export const useChatStore = create<ChatState>()((set) => ({
  ...initial(),

  setActive: (chat) => set({ active: chat }),

  mergeMessages: (chat, msgs) =>
    set((s) => (msgs.length === 0 ? s : update(s, chat, (c) => ({ messages: merge(c.messages, msgs) })))),

  setHasMore: (chat, hasMore) => set((s) => update(s, chat, () => ({ hasMore }))),

  setLoaded: (chat, loaded) => set((s) => update(s, chat, () => ({ loaded }))),

  addNotice: (chat, text) =>
    set((s) =>
      update(s, chat, (c) => ({
        notices: [
          ...c.notices,
          { id: `notice-${++noticeSeq}`, text, afterId: c.messages.at(-1)?.id ?? null, createdAt: new Date().toISOString() },
        ],
      })),
    ),

  setAwaitingReplyAfter: (chat, id) => set((s) => update(s, chat, () => ({ awaitingReplyAfter: id }))),

  markDecided: (id, r) => set((s) => ({ decided: { ...s.decided, [id]: r } })),

  addPending: (chat, p) =>
    set((s) => update(s, chat, (c) => ({ pending: [...c.pending.filter((x) => x.clientId !== p.clientId), p] }))),

  resolvePending: (clientId, r) =>
    set((s) => {
      const chat = chatOfPending(clientId, s.chats);
      if (chat === undefined) return s;
      const item = s.chats[chat].pending.find((x) => x.clientId === clientId);
      const localAudio =
        item?.localAudioUri && r.userMessage.audio ? { ...s.localAudio, [r.userMessage.id]: item.localAudioUri } : s.localAudio;
      return {
        ...update(s, chat, (c) => ({
          pending: c.pending.filter((x) => x.clientId !== clientId),
          messages: merge(c.messages, [r.userMessage, ...r.replies]),
        })),
        localAudio,
      };
    }),

  failPending: (clientId, error) =>
    set((s) => {
      const chat = chatOfPending(clientId, s.chats);
      if (chat === undefined) return s;
      return update(s, chat, (c) => ({
        pending: c.pending.map((x) => (x.clientId === clientId ? { ...x, status: 'failed', error } : x)),
      }));
    }),

  retryPending: (clientId) =>
    set((s) => {
      const chat = chatOfPending(clientId, s.chats);
      if (chat === undefined) return s;
      return update(s, chat, (c) => ({
        pending: c.pending.map((x) => (x.clientId === clientId ? { ...x, status: 'sending', error: undefined } : x)),
      }));
    }),

  removePending: (clientId) =>
    set((s) => {
      const chat = chatOfPending(clientId, s.chats);
      if (chat === undefined) return s;
      return update(s, chat, (c) => ({ pending: c.pending.filter((x) => x.clientId !== clientId) }));
    }),

  reset: () => set(initial()),
}));

/** Daten eines Chats (außerhalb von Komponenten). */
export const getChat = (chat: ChatKey): ChatData => useChatStore.getState().chats[chat] ?? EMPTY_CHAT;

/** Der offene Chat (außerhalb von Komponenten); `''`, solange keiner feststeht. */
export const activeChat = (): ChatKey => useChatStore.getState().active ?? '';

/** Ausschnitt aus dem gerade offenen Chat (Hook). */
export function useActiveChat<T>(select: (c: ChatData) => T): T {
  return useChatStore(useShallow((s) => select((s.active !== null ? s.chats[s.active] : undefined) ?? EMPTY_CHAT)));
}
