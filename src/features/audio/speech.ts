/**
 * Vorlesen (TTS): `GET /messages/:id/speech` mit Auth-Header laden, im Cache ablegen und über den
 * Wiedergabe-Manager abspielen. Dazu `maybeAutoPlay` für das automatische Vorlesen nach Einstellung.
 */
import { fetch as expoFetch } from 'expo/fetch';
import type { AudioSource } from 'expo-audio';
import { AppState, Platform } from 'react-native';

import { ApiError, type ApiClient } from '@/api/client';
import { isDemoClient } from '@/api/demo/client';
import type { ApiErrorBody, Message } from '@/api/types';
import { getApi } from '@/state/session';
import { useMeStore } from '@/state/me';
import { usePreferences } from '@/state/preferences';

import { isRecordingActive } from './audioMode';
import { ttsFile } from './files';
import { currentKey, play, setRate, stop, type PlayOutcome } from './playback';
import { audioGeneration, onAudioReset } from './reset';
import { audioScope } from './scope';
import { audioStrings } from './strings';

/** Wiedergabeschlüssel – mit Konto-Scope, weil Nachrichten-IDs auf jedem Server vorkommen. */
export const speechKey = (messageId: string, scope: string = audioScope()) => `speech:${scope}:${messageId}`;

// Schlüssel: `<scope>:<messageId>` (Scope = Konto, nicht nur Server – gleiche Adresse, andere Person).
const webCache = new Map<string, string>();
const inflight = new Map<string, Promise<string>>();

// Reset (Kontowechsel/Abmelden): Autoplay-Reihe abbrechen, Blobs freigeben, laufende Downloads vergessen.
onAudioReset(() => {
  autoplayRun++;
  for (const url of webCache.values()) {
    try {
      URL.revokeObjectURL(url);
    } catch {
      // egal
    }
  }
  webCache.clear();
  inflight.clear();
});

const resetError = () => new ApiError(audioStrings().speakFailed, 0, undefined, 'aborted');

async function errorFrom(res: { status: number; text(): Promise<string> }, api: ApiClient): Promise<Error> {
  let body: Partial<ApiErrorBody> = {};
  try {
    body = JSON.parse(await res.text()) as Partial<ApiErrorBody>;
  } catch {
    // kein JSON
  }
  if (res.status === 401) {
    // Über einen normalen API-Aufruf läuft die zentrale Abmeldung (onUnauthorized) der Sitzung.
    void api.me().catch(() => {});
  }
  if (body.code === 'speech_not_configured') return new ApiError(audioStrings().speechNotConfigured, res.status, body.code);
  return new ApiError(typeof body.error === 'string' && body.error ? body.error : audioStrings().speakFailed, res.status, body.code);
}

async function download(api: ApiClient, messageId: string, scope: string): Promise<string> {
  const gen = audioGeneration();
  const cacheKey = `${scope}:${messageId}`;
  const url = api.speechUrl(messageId);
  const headers = { ...api.authHeaders(), accept: 'audio/mpeg' };

  if (Platform.OS === 'web') {
    const cached = webCache.get(cacheKey);
    if (cached) return cached;
    let res: Response;
    try {
      res = await fetch(url, { headers });
    } catch {
      throw new ApiError(audioStrings().speakFailed, 0, undefined, 'network');
    }
    if (!res.ok) throw await errorFrom(res, api);
    const blob = await res.blob();
    if (gen !== audioGeneration()) throw resetError();
    const blobUrl = URL.createObjectURL(blob);
    webCache.set(cacheKey, blobUrl);
    return blobUrl;
  }

  const file = ttsFile(messageId, scope);
  try {
    if (file.exists && file.size > 0) return file.uri;
  } catch {
    // neu laden
  }
  let res;
  try {
    res = await expoFetch(url, { headers });
  } catch {
    throw new ApiError(audioStrings().speakFailed, 0, undefined, 'network');
  }
  if (!res.ok) throw await errorFrom(res, api);
  let bytes: Uint8Array;
  try {
    bytes = new Uint8Array(await res.arrayBuffer());
    if (!bytes.byteLength) throw new Error('leer');
  } catch {
    throw new ApiError(audioStrings().speakFailed, 0, undefined, 'network');
  }
  // Nach einem Reset (Kontowechsel/Abmelden) nichts mehr schreiben – das Verzeichnis wurde gerade geleert.
  if (gen !== audioGeneration()) throw resetError();
  try {
    await file.write(bytes);
    if (gen !== audioGeneration()) {
      // Reset mitten im Schreiben: Datei wieder entfernen.
      try {
        if (file.exists) file.delete();
      } catch {
        // egal
      }
      throw resetError();
    }
  } catch (e) {
    if (e instanceof ApiError && e.kind === 'aborted') throw e;
    try {
      if (file.exists) file.delete();
    } catch {
      // egal
    }
    throw new ApiError(audioStrings().speakFailed, 0, undefined, 'network');
  }
  return file.uri;
}

/** Lädt die Sprachausgabe einer Antwort (parallele Aufrufe teilen sich den Download) und gibt die lokale URI zurück. */
export function loadSpeech(api: ApiClient, messageId: string): Promise<string> {
  const scope = audioScope();
  const cacheKey = `${scope}:${messageId}`;
  const running = inflight.get(cacheKey);
  if (running) return running;
  const p: Promise<string> = download(api, messageId, scope).finally(() => {
    // Nur den eigenen Eintrag entfernen – nach einem Reset kann derselbe Schlüssel schon neu belegt sein.
    if (inflight.get(cacheKey) === p) inflight.delete(cacheKey);
  });
  inflight.set(cacheKey, p);
  return p;
}

/** Quelle für die Wiedergabe – im Demo-Modus die mitgelieferte Sprachdatei, sonst die geladene Datei vom Server. */
async function speechSource(api: ApiClient, messageId: string): Promise<AudioSource> {
  if (isDemoClient(api)) {
    const asset = api.speechAsset(messageId);
    if (asset == null) throw new ApiError(audioStrings().speakFailed, 404, 'not_found');
    return asset;
  }
  return { uri: await loadSpeech(api, messageId) };
}

/** Antwort vorlesen. Löst mit dem Ende der Wiedergabe auf. */
export function speakMessage(messageId: string, api: ApiClient | null = getApi()): Promise<PlayOutcome> {
  if (!api) return Promise.resolve('error');
  autoplayRun++;
  return play({
    key: speechKey(messageId),
    source: () => speechSource(api, messageId),
    rate: usePreferences.getState().playbackRate,
    playbackError: audioStrings().speakFailed,
  });
}

/** Vorlesen dieser Nachricht umschalten (spielt → stoppen, sonst starten). */
export function toggleSpeak(messageId: string, api?: ApiClient | null): void {
  if (currentKey() === speechKey(messageId)) {
    autoplayRun++;
    stop();
    return;
  }
  void speakMessage(messageId, api ?? getApi());
}

let autoplayRun = 0;

/**
 * Antworten nach Einstellung automatisch vorlesen:
 * `always` – immer, `voice` – nur wenn per Sprache gefragt wurde, `off` – nie.
 * Nur wenn der Server Sprachausgabe kann, die App im Vordergrund ist und gerade nicht aufgenommen wird.
 * Mehrere Antworten werden nacheinander vorgelesen; jede andere Wiedergabe bricht die Reihe ab.
 */
export function maybeAutoPlay(replies: Message[], o: { triggeredByVoice: boolean }): void {
  const mode = usePreferences.getState().autoPlayReplies;
  if (mode === 'off' || (mode === 'voice' && !o.triggeredByVoice)) return;
  const features = useMeStore.getState().me?.features;
  if (features && !features.textToSpeech) return;
  if (AppState.currentState !== 'active' || isRecordingActive()) return;
  const api = getApi();
  if (!api) return;
  const ids = replies.filter((m) => m.role === 'assistant' && m.text.trim()).map((m) => m.id);
  if (!ids.length) return;

  const run = ++autoplayRun;
  void (async () => {
    for (const id of ids) {
      if (run !== autoplayRun) return;
      const key = speechKey(id);
      const outcome = await play({
        key,
        source: () => speechSource(api, id),
        rate: usePreferences.getState().playbackRate,
        playbackError: audioStrings().speakFailed,
      });
      if (outcome !== 'finished') return;
    }
  })();
}

// Tempo-Änderung in den Einstellungen sofort auf das laufende Vorlesen anwenden.
usePreferences.subscribe((st, prev) => {
  if (st.playbackRate !== prev.playbackRate && currentKey()?.startsWith('speech:')) setRate(st.playbackRate);
});
