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

type ChatState = {
  /** Aufsteigend nach id, ohne Duplikate. */
  messages: Message[];
  pending: PendingItem[];
  /** Gibt es ältere Nachrichten auf dem Server? */
  hasMore: boolean;
  /** Lokale Audio-URIs zu Server-Nachrichten (aus aufgelösten Pending-Einträgen), damit die Wiedergabe ohne Download klappt. */
  localAudio: Record<string, string>;
  /** Lokale Hinweise im Verlauf (z. B. Agentenwechsel), jeweils hinter der Nachricht `afterId`. */
  notices: ChatNotice[];
  /** Bereits entschiedene Bestätigungen (id → Ergebnis), damit die Karte das Ergebnis zeigt. */
  decided: Record<string, { settled: ConfirmationResult['settled']; notice: string }>;
  /** Eine Nachricht ist beim Server angekommen, die Antwort steht noch aus (nach Verbindungsabbruch). */
  awaitingReplyAfter: string | null;
  /** Erstladen erledigt. */
  loaded: boolean;

  mergeMessages(msgs: Message[]): void;
  setHasMore(hasMore: boolean): void;
  setLoaded(loaded: boolean): void;
  addNotice(text: string): void;
  markDecided(id: string, r: { settled: ConfirmationResult['settled']; notice: string }): void;
  setAwaitingReplyAfter(id: string | null): void;
  addPending(p: PendingItem): void;
  resolvePending(clientId: string, r: SendResult): void;
  failPending(clientId: string, error: string): void;
  retryPending(clientId: string): void;
  removePending(clientId: string): void;
  reset(): void;
};

export type ChatNotice = { id: string; text: string; afterId: string | null; createdAt: string };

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

const initial = () => ({
  messages: [] as Message[],
  pending: [] as PendingItem[],
  hasMore: true,
  localAudio: {} as Record<string, string>,
  notices: [] as ChatNotice[],
  decided: {} as ChatState['decided'],
  awaitingReplyAfter: null as string | null,
  loaded: false,
});

let noticeSeq = 0;

export const useChatStore = create<ChatState>()((set) => ({
  ...initial(),

  mergeMessages: (msgs) => set((s) => ({ messages: merge(s.messages, msgs) })),

  setHasMore: (hasMore) => set({ hasMore }),

  setLoaded: (loaded) => set({ loaded }),

  addNotice: (text) =>
    set((s) => ({
      notices: [
        ...s.notices,
        {
          id: `notice-${++noticeSeq}`,
          text,
          afterId: s.messages.at(-1)?.id ?? null,
          createdAt: new Date().toISOString(),
        },
      ],
    })),

  markDecided: (id, r) => set((s) => ({ decided: { ...s.decided, [id]: r } })),

  setAwaitingReplyAfter: (id) => set({ awaitingReplyAfter: id }),

  addPending: (p) => set((s) => ({ pending: [...s.pending.filter((x) => x.clientId !== p.clientId), p] })),

  resolvePending: (clientId, r) =>
    set((s) => {
      const item = s.pending.find((x) => x.clientId === clientId);
      const localAudio =
        item?.localAudioUri && r.userMessage.audio
          ? { ...s.localAudio, [r.userMessage.id]: item.localAudioUri }
          : s.localAudio;
      return {
        pending: s.pending.filter((x) => x.clientId !== clientId),
        messages: merge(s.messages, [r.userMessage, ...r.replies]),
        localAudio,
      };
    }),

  failPending: (clientId, error) =>
    set((s) => ({
      pending: s.pending.map((x) => (x.clientId === clientId ? { ...x, status: 'failed', error } : x)),
    })),

  retryPending: (clientId) =>
    set((s) => ({
      pending: s.pending.map((x) =>
        x.clientId === clientId ? { ...x, status: 'sending', error: undefined } : x,
      ),
    })),

  removePending: (clientId) => set((s) => ({ pending: s.pending.filter((x) => x.clientId !== clientId) })),

  reset: () => set(initial()),
}));
