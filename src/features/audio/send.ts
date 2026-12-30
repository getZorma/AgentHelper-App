/**
 * Senden von Sprachnachrichten und langen Aufnahmen (`POST /audio`) über den Chat-Store:
 * optimistisch als offene Nachricht anzeigen → hochladen → auflösen bzw. als fehlgeschlagen markieren.
 * Läuft unabhängig von Komponenten weiter (z. B. wenn die Aufnahme-Seite geschlossen wird).
 */
import { ApiError, mayHaveArrived, type ApiClient } from '@/api/client';
import type { AudioKind, Message, SendResult } from '@/api/types';
import { agentParam, chatOfPending, compareIds, getChat, useChatStore, type ChatKey } from '@/features/chat/store';
import { useMeStore } from '@/state/me';
import { getApi } from '@/state/session';

import { toUploadFile } from './recordingOptions';
import { audioGeneration } from './reset';
import { removeSavedRecording, savedRecording, savedUri } from './saved';
import { maybeAutoPlay } from './speech';
import { audioStrings } from './strings';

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
  /** Vorgegebene `clientId` (gespeicherte Aufnahme: bei jedem Versuch dieselbe); sonst eine neue. */
  clientId?: string;
};

export type AudioSendOutcome = { ok: true; result: SendResult } | { ok: false; error: string };

const wait = (ms: number) => new Promise((r) => setTimeout(r, ms));

const lastMessageId = (chat: ChatKey): string | null => getChat(chat).messages.at(-1)?.id ?? null;

/**
 * Nach Verbindungsabbruch nachsehen, ob die Aufnahme angekommen ist (Server arbeitet weiter).
 * Zuordnung über die `clientId` an der Nutzernachricht.
 */
async function recover(api: ApiClient, chat: ChatKey, clientId: string, sinceId: string | null): Promise<SendResult | null> {
  const gen = audioGeneration();
  for (let attempt = 0; attempt < 3; attempt++) {
    await wait(1500 * (attempt + 1));
    if (gen !== audioGeneration()) return null; // Konto gewechselt: nicht weiter nachsehen
    let page;
    try {
      page = await api.listMessages({ ...agentParam(chat), ...(sinceId ? { after: sinceId, limit: 200 } : { limit: 50 }) });
    } catch {
      continue;
    }
    const mine = page.messages.find((m) => m.role === 'user' && m.clientId === clientId);
    if (!mine) continue;
    const replies: Message[] = page.messages.filter((m) => m.role === 'assistant' && compareIds(m.id, mine.id) > 0);
    return { clientId, userMessage: mine, replies };
  }
  return null;
}

function errorText(e: unknown, kind: AudioKind): string {
  if (e instanceof ApiError && e.message) return e.message;
  return kind === 'voice' ? audioStrings().voiceSendFailed : audioStrings().recordSendFailed;
}

async function run(api: ApiClient, chat: ChatKey, clientId: string, input: AudioSendInput): Promise<AudioSendOutcome> {
  const store = useChatStore.getState;
  const sinceId = lastMessageId(chat);
  const gen = audioGeneration();
  // Nach Konto-/Serverwechsel gehört die Antwort zu einem anderen Konto: nicht vorlesen.
  const autoPlay = (replies: Message[]) => {
    if (gen === audioGeneration()) maybeAutoPlay(replies, { triggeredByVoice: input.kind === 'voice' });
  };
  try {
    const result = await api.sendAudio({
      file: toUploadFile(input.uri, input.kind),
      kind: input.kind,
      clientId,
      durationMs: Math.round(input.durationMs),
      note: input.kind === 'recording' ? input.note : undefined,
      ...agentParam(chat),
    });
    store().resolvePending(clientId, result);
    removeSavedRecording(clientId); // angekommen – die gespeicherte Kopie wird nicht mehr gebraucht
    if (store().active === chat) autoPlay(result.replies);
    return { ok: true, result };
  } catch (e) {
    if (e instanceof ApiError && e.status === 401) {
      store().failPending(clientId, e.message);
      return { ok: false, error: e.message };
    }
    if (mayHaveArrived(e)) {
      const result = await recover(api, chat, clientId, sinceId);
      if (result) {
        store().resolvePending(clientId, result);
        removeSavedRecording(clientId);
        if (result.replies.length) autoPlay(result.replies);
        else store().setAwaitingReplyAfter(chat, result.userMessage.id);
        return { ok: true, result };
      }
    }
    const error = errorText(e, input.kind);
    store().failPending(clientId, error);
    return { ok: false, error };
  }
}

/**
 * Aufnahme als Nachricht senden – in den gerade offenen Chat. Legt sofort einen offenen Eintrag dort an und gibt
 * dessen `clientId` sowie ein Promise auf das Ergebnis zurück.
 */
export function sendAudioMessage(input: AudioSendInput): { clientId: string; done: Promise<AudioSendOutcome> } {
  const clientId = input.clientId ?? newClientId();
  // Offener Chat; steht noch keiner fest (z. B. /record direkt aufgerufen), der des aktuellen Agenten
  const chat: ChatKey = useChatStore.getState().active ?? useMeStore.getState().me?.currentAgent?.slug ?? '';
  useChatStore.getState().addPending(chat, {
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
    const error = audioStrings().voiceSendFailed;
    useChatStore.getState().failPending(clientId, error);
    return { clientId, done: Promise.resolve({ ok: false, error }) };
  }
  return { clientId, done: run(api, chat, clientId, input) };
}

/**
 * Fehlgeschlagene Sprachnachricht/Aufnahme erneut senden (gleiche clientId → der Server antwortet idempotent).
 * Für „Erneut senden“ im Chat bei `kind: 'voice' | 'recording'`. Gibt `null` zurück, wenn das nicht geht
 * (Eintrag unbekannt oder lokale Datei fehlt), sonst ein Promise auf das Ergebnis.
 */
export function retryAudioPending(clientId: string): Promise<AudioSendOutcome> | null {
  const chat = chatOfPending(clientId);
  const item = chat === undefined ? undefined : getChat(chat).pending.find((p) => p.clientId === clientId);
  const api = getApi();
  if (chat === undefined || !item || item.kind === 'text' || !item.localAudioUri || !api) return null;
  useChatStore.getState().retryPending(clientId);
  return run(api, chat, clientId, {
    kind: item.kind,
    uri: item.localAudioUri,
    durationMs: item.durationMs ?? 0,
    note: item.kind === 'recording' ? item.text : undefined,
  });
}

/**
 * Gespeicherte Aufnahme (siehe `saved.ts`) senden – in den gerade offenen Chat, mit ihrer festen `clientId`.
 * Sie bleibt gespeichert, bis der Server sie hat. `null`, wenn es sie nicht (mehr) gibt.
 */
export function sendSavedRecording(clientId: string): { clientId: string; done: Promise<AudioSendOutcome> } | null {
  const item = savedRecording(clientId);
  if (!item) return null;
  return sendAudioMessage({ kind: 'recording', uri: savedUri(item), durationMs: item.durationMs, note: item.note || undefined, clientId });
}
