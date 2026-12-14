/**
 * Senden von Sprachnachrichten und langen Aufnahmen (`POST /audio`) über den Chat-Store:
 * optimistisch als offene Nachricht anzeigen → hochladen → auflösen bzw. als fehlgeschlagen markieren.
 * Läuft unabhängig von Komponenten weiter (z. B. wenn die Aufnahme-Seite geschlossen wird).
 */
import { ApiError, type ApiClient } from '@/api/client';
import type { AudioKind, Message, SendResult } from '@/api/types';
import { compareIds, useChatStore } from '@/features/chat/store';
import { getApi } from '@/state/session';

import { toUploadFile } from './recordingOptions';
import { maybeAutoPlay } from './speech';
import { audioStrings as s } from './strings';

export function newClientId(): string {
  const c = (globalThis as { crypto?: { randomUUID?: () => string } }).crypto;
  if (c?.randomUUID) return c.randomUUID();
  return 'xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx'.replace(/[xy]/g, (ch) => {
    const r = (Math.random() * 16) | 0;
    return (ch === 'x' ? r : (r & 0x3) | 0x8).toString(16);
  });
}

export type AudioSendInput = {
  kind: AudioKind;
  uri: string;
  durationMs: number;
  note?: string;
};

export type AudioSendOutcome = { ok: true; result: SendResult } | { ok: false; error: string };

/** Fehler, nach denen die Aufnahme trotzdem beim Server angekommen sein kann. */
function mayHaveArrived(e: unknown): boolean {
  if (!(e instanceof ApiError)) return true;
  if (e.kind !== 'http') return e.kind !== 'aborted';
  return e.code === 'in_progress' || [408, 502, 503, 504].includes(e.status);
}

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

function lastMessageId(): string | null {
  const msgs = useChatStore.getState().messages;
  return msgs.length ? msgs[msgs.length - 1].id : null;
}

/**
 * Nach Verbindungsabbruch nachsehen, ob die Aufnahme angekommen ist (Server arbeitet weiter).
 * Zuordnung über Art und Länge der Aufnahme, da Nachrichten keine clientId tragen.
 */
async function recover(api: ApiClient, input: AudioSendInput, sinceId: string | null): Promise<SendResult | null> {
  for (let attempt = 0; attempt < 3; attempt++) {
    await wait(1500 * (attempt + 1));
    let page;
    try {
      page = await api.listMessages(sinceId ? { after: sinceId, limit: 200 } : { limit: 50 });
    } catch {
      continue;
    }
    const mine = [...page.messages]
      .reverse()
      .find(
        (m) =>
          m.role === 'user' &&
          m.audio?.kind === input.kind &&
          Math.abs(m.audio.durationMs - input.durationMs) < 2000 &&
          (!sinceId || compareIds(m.id, sinceId) > 0),
      );
    if (!mine) continue;
    const replies: Message[] = page.messages.filter((m) => m.role === 'assistant' && compareIds(m.id, mine.id) > 0);
    return { clientId: '', userMessage: mine, replies };
  }
  return null;
}

function errorText(e: unknown, kind: AudioKind): string {
  if (e instanceof ApiError && e.message) return e.message;
  return kind === 'voice' ? s.voiceSendFailed : s.recordSendFailed;
}

async function run(api: ApiClient, clientId: string, input: AudioSendInput): Promise<AudioSendOutcome> {
  const store = useChatStore.getState;
  const sinceId = lastMessageId();
  try {
    const result = await api.sendAudio({
      file: toUploadFile(input.uri, input.kind),
      kind: input.kind,
      clientId,
      durationMs: Math.round(input.durationMs),
      note: input.kind === 'recording' ? input.note : undefined,
    });
    store().resolvePending(clientId, result);
    maybeAutoPlay(result.replies, { triggeredByVoice: input.kind === 'voice' });
    return { ok: true, result };
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) {
      store().failPending(clientId, e.message);
      return { ok: false, error: e.message };
    }
    if (mayHaveArrived(e)) {
      const found = await recover(api, input, sinceId);
      if (found) {
        const result = { ...found, clientId };
        store().resolvePending(clientId, result);
        if (result.replies.length) maybeAutoPlay(result.replies, { triggeredByVoice: input.kind === 'voice' });
        else store().setAwaitingReplyAfter(result.userMessage.id);
        return { ok: true, result };
      }
    }
    const error = errorText(e, input.kind);
    store().failPending(clientId, error);
    return { ok: false, error };
  }
}

/**
 * Aufnahme als Nachricht senden. Legt sofort einen offenen Eintrag im Chat an und gibt dessen `clientId`
 * sowie ein Promise auf das Ergebnis zurück.
 */
export function sendAudioMessage(input: AudioSendInput): { clientId: string; done: Promise<AudioSendOutcome> } {
  const clientId = newClientId();
  useChatStore.getState().addPending({
    clientId,
    kind: input.kind,
    text: input.kind === 'recording' ? (input.note?.trim() ?? '') : '',
    localAudioUri: input.uri,
    durationMs: Math.round(input.durationMs),
    status: 'sending',
    createdAt: new Date().toISOString(),
  });
  const api = getApi();
  if (!api) {
    const error = s.voiceSendFailed;
    useChatStore.getState().failPending(clientId, error);
    return { clientId, done: Promise.resolve({ ok: false, error }) };
  }
  return { clientId, done: run(api, clientId, input) };
}

/**
 * Fehlgeschlagene Sprachnachricht/Aufnahme erneut senden (gleiche clientId → der Server antwortet idempotent).
 * Für „Erneut senden“ im Chat bei `kind: 'voice' | 'recording'`. Gibt `null` zurück, wenn das nicht geht
 * (Eintrag unbekannt oder lokale Datei fehlt), sonst ein Promise auf das Ergebnis.
 */
export function retryAudioPending(clientId: string): Promise<AudioSendOutcome> | null {
  const item = useChatStore.getState().pending.find((p) => p.clientId === clientId);
  const api = getApi();
  if (!item || item.kind === 'text' || !item.localAudioUri || !api) return null;
  useChatStore.getState().retryPending(clientId);
  return run(api, clientId, {
    kind: item.kind,
    uri: item.localAudioUri,
    durationMs: item.durationMs ?? 0,
    note: item.kind === 'recording' ? item.text : undefined,
  });
}
