/**
 * Datenlogik des Chats: Erstladen, Nachladen älterer Seiten, Polling und optimistisches Senden mit Wiederherstellung.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { AppState } from 'react-native';

import { ApiError, type ApiClient } from '@/api/client';
import type { Message, SendResult } from '@/api/types';
import { maybeAutoPlay, retryAudioPending } from '@/features/audio';

import { compareIds, useChatStore } from './store';
import { chatStrings as s } from './strings';

export const PAGE_SIZE = 50;
export const POLL_INTERVAL_MS = 8_000;
/** So lange warten wir nach einem Verbindungsabbruch höchstens auf die Antwort, bevor die „schreibt …“-Anzeige verschwindet. */
const AWAIT_REPLY_MAX_MS = 5 * 60_000;

const lastId = () => useChatStore.getState().messages.at(-1)?.id ?? null;
const firstId = () => useChatStore.getState().messages[0]?.id ?? null;

/** Erledigt „Antwort steht noch aus“, sobald eine Assistenten-Nachricht nach der wartenden Nutzernachricht da ist. */
function settleAwaiting(incoming: Message[]) {
  const { awaitingReplyAfter, setAwaitingReplyAfter } = useChatStore.getState();
  if (!awaitingReplyAfter) return;
  if (incoming.some((m) => m.role === 'assistant' && compareIds(m.id, awaitingReplyAfter) > 0)) {
    setAwaitingReplyAfter(null);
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

/** Lädt die letzten Nachrichten in den Store. `false` bei Fehler. */
async function loadFirstPage(api: ApiClient): Promise<boolean> {
  try {
    const page = await api.listMessages({ limit: PAGE_SIZE });
    const st = useChatStore.getState();
    st.mergeMessages(page.messages);
    st.setHasMore(page.hasMore);
    st.setLoaded(true);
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
export function useChatSync(api: ApiClient) {
  const [initial, setInitial] = useState<LoadState>(() => (useChatStore.getState().loaded ? 'idle' : 'loading'));
  const [older, setOlder] = useState<LoadState>('idle');
  const olderBusy = useRef(false);
  const pollBusy = useRef(false);
  const awaitingSince = useRef<number | null>(null);

  const loadInitial = useCallback(() => {
    setInitial('loading');
    void loadFirstPage(api).then((ok) => setInitial(ok ? 'idle' : 'error'));
  }, [api]);

  const poll = useCallback(async () => {
    const st = useChatStore.getState();
    if (!st.loaded || pollBusy.current) return;
    if (st.pending.some((p) => p.status === 'sending')) return;
    pollBusy.current = true;
    try {
      const after = lastId();
      const page = await api.listMessages(after ? { after, limit: 200 } : { limit: PAGE_SIZE });
      const known = new Set(useChatStore.getState().messages.map((m) => m.id));
      const fresh = page.messages.filter((m) => !known.has(m.id));
      if (fresh.length) {
        useChatStore.getState().mergeMessages(fresh);
        settleAwaiting(fresh);
        reconcileFailed(fresh);
        const replies = fresh.filter((m) => m.role === 'assistant');
        if (replies.length) maybeAutoPlay(replies, { triggeredByVoice: false });
      }
      // Notbremse, falls die Antwort nie kommt.
      const { awaitingReplyAfter, setAwaitingReplyAfter } = useChatStore.getState();
      if (awaitingReplyAfter) {
        awaitingSince.current ??= Date.now();
        if (Date.now() - awaitingSince.current > AWAIT_REPLY_MAX_MS) setAwaitingReplyAfter(null);
      } else {
        awaitingSince.current = null;
      }
    } catch {
      // Polling-Fehler sind still; der nächste Versuch kommt von selbst.
    } finally {
      pollBusy.current = false;
    }
  }, [api]);

  const loadOlder = useCallback(async () => {
    const st = useChatStore.getState();
    const before = firstId();
    if (!st.loaded || !st.hasMore || !before || olderBusy.current) return;
    olderBusy.current = true;
    setOlder('loading');
    try {
      const page = await api.listMessages({ before, limit: PAGE_SIZE });
      useChatStore.getState().mergeMessages(page.messages);
      useChatStore.getState().setHasMore(page.hasMore && page.messages.length > 0);
      setOlder('idle');
    } catch {
      setOlder('error');
    } finally {
      olderBusy.current = false;
    }
  }, [api]);

  // Erstladen bzw. bei schon geladenem Verlauf (Rückkehr auf den Bildschirm) nur nachziehen.
  useEffect(() => {
    if (useChatStore.getState().loaded) {
      void poll();
      return;
    }
    let alive = true;
    void loadFirstPage(api).then((ok) => {
      if (alive) setInitial(ok ? 'idle' : 'error');
    });
    return () => {
      alive = false;
    };
  }, [api, poll]);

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

/**
 * Fehler, nach denen die Nachricht trotzdem beim Server angekommen sein kann:
 * `running` – der Server arbeitet (vermutlich) noch daran (Abbruch, Zeitüberschreitung, Gateway-Timeout, in_progress);
 * `failed` – gespeichert, aber der Agentenlauf ist gescheitert (500); `no` – sicher nicht angekommen.
 */
function arrival(e: unknown): 'running' | 'failed' | 'no' {
  if (!(e instanceof ApiError) || e.kind !== 'http') return 'running';
  if (e.code === 'in_progress' || [408, 409, 502, 503, 504].includes(e.status)) return 'running';
  if (e.status >= 500) return 'failed';
  return 'no';
}

/** Taucht eine eigene, als fehlgeschlagen markierte Nachricht doch im Verlauf auf, den lokalen Eintrag entfernen. */
function reconcileFailed(incoming: Message[]) {
  const st = useChatStore.getState();
  for (const m of incoming) {
    if (m.role !== 'user') continue;
    const p = st.pending.find((x) => x.status === 'failed' && x.kind === 'text' && x.text.trim() === m.text.trim());
    if (p) st.removePending(p.clientId);
  }
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

/**
 * Nach Abbruch/Netzfehler: Der Server arbeitet weiter. Per `GET /messages?after=` nachsehen, ob die Nachricht
 * angekommen ist (und ggf. schon beantwortet wurde). Gibt `true` zurück, wenn sie gefunden wurde.
 */
async function recover(
  api: ApiClient,
  clientId: string,
  text: string,
  sinceId: string | null,
  /** Wird gesetzt, wenn der Lauf gescheitert ist: dann nicht auf eine Antwort warten, sondern den Fehler als Hinweis zeigen. */
  failure?: string,
): Promise<boolean> {
  const wanted = text.trim();
  const attempts = failure ? 1 : 3;
  for (let attempt = 0; attempt < attempts; attempt++) {
    if (attempt) await wait(1500 * attempt);
    let page;
    try {
      page = await api.listMessages(sinceId ? { after: sinceId, limit: 200 } : { limit: PAGE_SIZE });
    } catch {
      continue;
    }
    const mine = [...page.messages].reverse().find((m) => m.role === 'user' && m.text.trim() === wanted);
    if (!mine) {
      // Evtl. noch nicht gespeichert – kurz danach erneut schauen.
      continue;
    }
    const st = useChatStore.getState();
    st.removePending(clientId);
    st.mergeMessages(page.messages);
    const replies = page.messages.filter((m) => m.role === 'assistant' && compareIds(m.id, mine.id) > 0);
    if (replies.length) maybeAutoPlay(replies, { triggeredByVoice: false });
    else if (failure) st.addNotice(failure);
    else st.setAwaitingReplyAfter(mine.id);
    return true;
  }
  return false;
}

/** Optimistisches Senden einer Textnachricht inkl. „Erneut senden“ (gleiche clientId → Server antwortet idempotent). */
export function useSendText(api: ApiClient) {
  const run = useCallback(
    async (clientId: string, text: string) => {
      const sinceId = lastId();
      try {
        const r: SendResult = await api.sendMessage({ text, clientId });
        useChatStore.getState().resolvePending(clientId, r);
        settleAwaiting(r.replies);
        maybeAutoPlay(r.replies, { triggeredByVoice: false });
      } catch (e) {
        if (e instanceof ApiError && e.status === 401) {
          useChatStore.getState().failPending(clientId, e.message);
          return;
        }
        const message = e instanceof ApiError && e.kind === 'http' && e.message ? e.message : s.sendFailed;
        const state = arrival(e);
        if (state !== 'no' && (await recover(api, clientId, text, sinceId, state === 'failed' ? message : undefined))) {
          return;
        }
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
      useChatStore.getState().addPending({
        clientId,
        kind: 'text',
        text,
        status: 'sending',
        createdAt: new Date().toISOString(),
      });
      void run(clientId, text);
    },
    [run],
  );

  const resend = useCallback(
    (clientId: string) => {
      const item = useChatStore.getState().pending.find((p) => p.clientId === clientId);
      if (!item) return;
      if (item.kind !== 'text') {
        retryAudioPending(clientId);
        return;
      }
      useChatStore.getState().retryPending(clientId);
      void run(clientId, item.text);
    },
    [run],
  );

  return { send, resend };
}
