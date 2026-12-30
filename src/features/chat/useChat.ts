/**
 * Datenlogik eines Chats (jeder Agent hat seinen eigenen): Erstladen, Nachladen älterer Seiten, Polling und
 * optimistisches Senden mit Wiederherstellung. Alles läuft gegen einen festen Chat (`ChatKey` = Slug des Agenten);
 * wechselt die Person währenddessen den Chat, landen späte Antworten trotzdem im richtigen.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { ApiError, mayHaveArrived, type ApiClient } from '@/api/client';
import type { Message, SendResult } from '@/api/types';
import { maybeAutoPlay, removeSavedRecording, retryAudioPending } from '@/features/audio';

import { agentParam, chatOfPending, compareIds, getChat, useChatStore, type ChatKey } from './store';
import { chatStrings } from './strings';

export const PAGE_SIZE = 50;
export const POLL_INTERVAL_MS = 8_000;
/** So lange warten wir nach einem Verbindungsabbruch höchstens auf die Antwort, bevor die „schreibt …“-Anzeige verschwindet. */
const AWAIT_REPLY_MAX_MS = 5 * 60_000;

const lastId = (chat: ChatKey) => getChat(chat).messages.at(-1)?.id ?? null;
const firstId = (chat: ChatKey) => getChat(chat).messages[0]?.id ?? null;


/** Erledigt „Antwort steht noch aus“, sobald eine Assistenten-Nachricht nach der wartenden Nutzernachricht da ist. */
function settleAwaiting(chat: ChatKey, incoming: Message[]) {
  const { awaitingReplyAfter } = getChat(chat);
  if (!awaitingReplyAfter) return;
  if (incoming.some((m) => m.role === 'assistant' && compareIds(m.id, awaitingReplyAfter) > 0)) {
    useChatStore.getState().setAwaitingReplyAfter(chat, null);
  }
}

export function newClientId(): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (c?.randomUUID) return c.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    return (ch === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

/** Höchstens so viele Seiten holt ein Abruf neuer Nachrichten auf einmal (je 200). */
const MAX_POLL_PAGES = 5;

/**
 * Holt alles nach der letzten bekannten Nachricht (`after`, bei `hasMore` seitenweise weiter) und liefert,
 * was noch nicht im Store ist. Ohne Verlauf die letzte Seite.
 */
async function fetchNewer(api: ApiClient, chat: ChatKey): Promise<Message[]> {
  let after = lastId(chat);
  if (!after) return (await api.listMessages({ ...agentParam(chat), limit: PAGE_SIZE })).messages;
  const known = new Set(getChat(chat).messages.map((m) => m.id));
  const fresh: Message[] = [];
  for (let i = 0; i < MAX_POLL_PAGES; i++) {
    const page = await api.listMessages({ ...agentParam(chat), after, limit: 200 });
    fresh.push(...page.messages.filter((m) => !known.has(m.id)));
    const last = page.messages.at(-1)?.id;
    if (!page.hasMore || !last) break;
    after = last;
  }
  return fresh;
}

/** Lädt die letzten Nachrichten in den Store. `false` bei Fehler. */
async function loadFirstPage(api: ApiClient, chat: ChatKey): Promise<boolean> {
  try {
    const page = await api.listMessages({ ...agentParam(chat), limit: PAGE_SIZE });
    const st = useChatStore.getState();
    st.mergeMessages(chat, page.messages);
    st.setHasMore(chat, page.hasMore);
    st.setLoaded(chat, true);
    return true;
  } catch {
    return false;
  }
}

export type LoadState = 'idle' | 'loading' | 'error';

/**
 * Lädt den Verlauf und hält ihn aktuell (Polling alle ~8 s im Vordergrund, sofort beim Zurückkehren).
 * Während eine eigene Nachricht unterwegs ist, wird nicht gepollt – sonst stünde sie doppelt im Verlauf.
 */
/** Je Chat eine Instanz (der Chat-Bildschirm baut sich beim Wechsel neu auf). */
export function useChatSync(api: ApiClient, chat: ChatKey) {
  const [initial, setInitial] = useState<LoadState>(() => (getChat(chat).loaded ? 'idle' : 'loading'));
  const [older, setOlder] = useState<LoadState>('idle');
  const olderBusy = useRef(false);
  const pollBusy = useRef(false);
  const awaitingSince = useRef<number | null>(null);

  const loadInitial = useCallback(() => {
    setInitial('loading');
    void loadFirstPage(api, chat).then((ok) => setInitial(ok ? 'idle' : 'error'));
  }, [api, chat]);

  const poll = useCallback(async () => {
    const c = getChat(chat);
    if (!c.loaded || pollBusy.current) return;
    if (c.pending.some((p) => p.status === 'sending')) return;
    pollBusy.current = true;
    try {
      const fresh = await fetchNewer(api, chat);
      if (fresh.length) {
        useChatStore.getState().mergeMessages(chat, fresh);
        settleAwaiting(chat, fresh);
        reconcileFailed(fresh);
        const replies = fresh.filter((m) => m.role === 'assistant');
        if (replies.length && useChatStore.getState().active === chat) maybeAutoPlay(replies, { triggeredByVoice: false });
      }
      // Notbremse, falls die Antwort nie kommt.
      if (getChat(chat).awaitingReplyAfter) {
        awaitingSince.current ??= Date.now();
        if (Date.now() - awaitingSince.current > AWAIT_REPLY_MAX_MS) useChatStore.getState().setAwaitingReplyAfter(chat, null);
      } else {
        awaitingSince.current = null;
      }
    } catch {
      // Polling-Fehler sind still; der nächste Versuch kommt von selbst.
    } finally {
      pollBusy.current = false;
    }
  }, [api, chat]);

  const loadOlder = useCallback(async () => {
    const c = getChat(chat);
    const before = firstId(chat);
    if (!c.loaded || !c.hasMore || !before || olderBusy.current) return;
    olderBusy.current = true;
    setOlder('loading');
    try {
      const page = await api.listMessages({ ...agentParam(chat), before, limit: PAGE_SIZE });
      useChatStore.getState().mergeMessages(chat, page.messages);
      useChatStore.getState().setHasMore(chat, page.hasMore && page.messages.length > 0);
      setOlder('idle');
    } catch {
      setOlder('error');
    } finally {
      olderBusy.current = false;
    }
  }, [api, chat]);

  // Erstladen bzw. bei schon geladenem Verlauf (Rückkehr auf den Bildschirm, Wechsel zurück) nur nachziehen.
  useEffect(() => {
    if (getChat(chat).loaded) {
      void poll();
      return;
    }
    let alive = true;
    void loadFirstPage(api, chat).then((ok) => {
      if (alive) setInitial(ok ? 'idle' : 'error');
    });
    return () => {
      alive = false;
    };
  }, [api, chat, poll]);

  // Polling im Vordergrund.
  useEffect(() => {
    let timer: ReturnType<typeof setInterval> | null = null;
    const start = () => {
      if (timer) return;
      timer = setInterval(poll, POLL_INTERVAL_MS);
    };
    const stop = () => {
      if (timer) clearInterval(timer);
      timer = null;
    };
    if (AppState.currentState === 'active' || AppState.currentState == null) start();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') {
        poll();
        start();
      } else if (state === 'background') {
        stop();
      }
    });
    return () => {
      stop();
      sub.remove();
    };
  }, [poll]);

  return { initial, older, loadInitial, loadOlder, poll };
}

/** Taucht eine eigene, als fehlgeschlagen markierte Nachricht doch im Verlauf auf, den lokalen Eintrag entfernen. */
function reconcileFailed(incoming: Message[]) {
  const st = useChatStore.getState();
  const failed = new Set(
    Object.values(st.chats).flatMap((c) => c.pending.filter((x) => x.status === 'failed').map((x) => x.clientId)),
  );
  const sending = new Set(
    Object.values(st.chats).flatMap((c) => c.pending.filter((x) => x.status === 'sending').map((x) => x.clientId)),
  );
  for (const m of incoming) {
    if (m.role !== 'user' || !m.clientId) continue;
    if (failed.has(m.clientId)) st.removePending(m.clientId);
    // Eine gespeicherte Aufnahme ist doch angekommen: Kopie löschen (läuft das Senden noch, räumt es selbst auf).
    if (!sending.has(m.clientId)) removeSavedRecording(m.clientId);
  }
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Nach Abbruch/Netzfehler: Der Server arbeitet weiter. Per `GET /messages?after=` nachsehen, ob die Nachricht
 * angekommen ist (Zuordnung über die `clientId`) und ggf. schon beantwortet wurde. `true`, wenn sie gefunden wurde.
 */
async function recover(api: ApiClient, chat: ChatKey, clientId: string, sinceId: string | null): Promise<boolean> {
  for (let attempt = 0; attempt < 3; attempt++) {
    if (attempt) await wait(1500 * attempt);
    let page;
    try {
      page = await api.listMessages({ ...agentParam(chat), ...(sinceId ? { after: sinceId, limit: 200 } : { limit: PAGE_SIZE }) });
    } catch {
      continue;
    }
    const mine = page.messages.find((m) => m.role === 'user' && m.clientId === clientId);
    if (!mine) {
      // Evtl. noch nicht gespeichert – kurz danach erneut schauen.
      continue;
    }
    const st = useChatStore.getState();
    st.removePending(clientId);
    st.mergeMessages(chat, page.messages);
    const replies = page.messages.filter((m) => m.role === 'assistant' && compareIds(m.id, mine.id) > 0);
    if (replies.length) maybeAutoPlay(replies, { triggeredByVoice: false });
    else st.setAwaitingReplyAfter(chat, mine.id);
    return true;
  }
  return false;
}

/** Optimistisches Senden einer Textnachricht inkl. „Erneut senden“ (gleiche clientId → Server antwortet idempotent). */
export function useSendText(api: ApiClient, chat: ChatKey) {
  const run = useCallback(
    async (chat: ChatKey, clientId: string, text: string) => {
      const sinceId = lastId(chat);
      try {
        const r: SendResult = await api.sendMessage({ text, clientId, ...agentParam(chat) });
        useChatStore.getState().resolvePending(clientId, r);
        settleAwaiting(chat, r.replies);
        if (useChatStore.getState().active === chat) maybeAutoPlay(r.replies, { triggeredByVoice: false });
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) {
          useChatStore.getState().failPending(clientId, e.message);
          return;
        }
        const message = e instanceof ApiError && e.kind === 'http' && e.message ? e.message : chatStrings().sendFailed;
        if (mayHaveArrived(e) && (await recover(api, chat, clientId, sinceId))) return;
        useChatStore.getState().failPending(clientId, message);
      }
    },
    [api],
  );

  const send = useCallback(
    (raw: string) => {
      const text = raw.trim();
      if (!text) return;
      const clientId = newClientId();
      useChatStore.getState().addPending(chat, {
        clientId,
        kind: 'text',
        text,
        status: 'sending',
        createdAt: new Date().toISOString(),
      });
      void run(chat, clientId, text);
    },
    [run, chat],
  );

  const resend = useCallback(
    (clientId: string) => {
      const owner = chatOfPending(clientId);
      const item = owner === undefined ? undefined : getChat(owner).pending.find((p) => p.clientId === clientId);
      if (owner === undefined || !item) return;
      if (item.kind !== 'text') {
        retryAudioPending(clientId);
        return;
      }
      useChatStore.getState().retryPending(clientId);
      void run(owner, clientId, item.text);
    },
    [run],
  );

  return { send, resend };
}
