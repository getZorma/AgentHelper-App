/**
 * HTTP-Client der AgentHelper App-API v1 (siehe docs/api-contract.md).
 *
 * Fehler kommen immer als {@link ApiError}:
 * - Antwort mit Fehlerstatus → `status` = HTTP-Status, `code` und `message` aus dem Body (deutscher, anzeigbarer Text).
 * - Keine Verbindung / Zeitüberschreitung / Abbruch → `status` 0 und `kind` `network` | `timeout` | `aborted`.
 *   Bei `aborted` ist zusätzlich `name === 'AbortError'`.
 */
import { Platform } from 'react-native';

import {
  API_PREFIX,
  API_VERSION,
  type ApiErrorBody,
  type ApiErrorCode,
  type AudioKind,
  type ConfirmationDecision,
  type ConfirmationResult,
  type LoginRequest,
  type LoginResponse,
  type Me,
  type MessagesPage,
  type SendMessageRequest,
  type SendResult,
  type ServerInfo,
} from './types';

/** Zeitlimit für normale Aufrufe. */
export const DEFAULT_TIMEOUT_MS = 30_000;
/** Zeitlimit für Aufrufe, hinter denen ein Agentenlauf steckt (`sendMessage`, `sendAudio`). */
export const LONG_TIMEOUT_MS = 240_000;

export type ApiErrorKind = 'http' | 'network' | 'timeout' | 'aborted' | 'invalid_response';

export const API_ERROR_TEXT = {
  network: 'Der Server ist nicht erreichbar. Prüfe deine Internetverbindung.',
  timeout: 'Der Server hat zu lange nicht geantwortet. Versuche es gleich noch einmal.',
  aborted: 'Abgebrochen.',
  invalidResponse: 'Der Server hat unerwartet geantwortet.',
  http: (status: number) => `Das hat nicht geklappt (Fehler ${status}).`,
} as const;

export class ApiError extends Error {
  /** HTTP-Status; 0, wenn gar keine Antwort ankam. */
  status: number;
  code?: ApiErrorCode;
  kind: ApiErrorKind;

  constructor(message: string, status: number, code?: ApiErrorCode, kind: ApiErrorKind = 'http') {
    super(message);
    this.name = kind === 'aborted' ? 'AbortError' : 'ApiError';
    this.status = status;
    this.code = code;
    this.kind = kind;
    // Hermes/Babel: instanceof auch nach Transpilation sicherstellen.
    Object.setPrototypeOf(this, ApiError.prototype);
  }
}

/** `true`, wenn die Anfrage den Server gar nicht erreicht hat (offline, Zeitüberschreitung). */
export function isConnectionError(e: unknown): e is ApiError {
  return e instanceof ApiError && (e.kind === 'network' || e.kind === 'timeout');
}

/**
 * `true`, wenn eine fehlgeschlagene Anfrage trotzdem beim Server angekommen sein kann (Verbindung abgerissen,
 * Zeitüberschreitung, `in_progress`, Gateway-Fehler eines Proxys). Fehler mit `code` stammen vom AgentHelper-Server
 * selbst und sind endgültig: Dann wurde nichts gespeichert (siehe Vertrag, Abschnitt „Allgemeines“).
 */
export function mayHaveArrived(e: unknown): boolean {
  if (!(e instanceof ApiError) || e.kind !== 'http') return true;
  if (e.code === 'in_progress') return true;
  if (e.code) return false;
  return [408, 409, 502, 503, 504].includes(e.status);
}

/**
 * Macht aus einer Eingabe wie ` agenthelper.firma.de/ ` eine Base-URL:
 * Schema ergänzen (`https://`), abschließende `/` entfernen, ein mitkopiertes `/api/app/v1` (oder `/api/app`)
 * abschneiden, Schema und Host klein schreiben. Leere Eingabe ergibt `''`.
 */
export function normalizeBaseUrl(input: string): string {
  let url = (input ?? '').trim().replace(/\s+/g, '');
  if (!url) return '';

  const scheme = /^([a-z][a-z0-9+.-]*):\/\//i.exec(url);
  if (scheme) {
    url = scheme[1].toLowerCase() + '://' + url.slice(scheme[0].length);
  } else {
    url = 'https://' + url.replace(/^\/+/, '');
  }

  // Query und Fragment gehören nicht zur Base-URL.
  url = url.replace(/[?#].*$/, '');
  url = url.replace(/\/+$/, '');
  url = url.replace(/\/api\/app(\/v\d+)?$/i, '');
  url = url.replace(/\/+$/, '');

  // Host klein schreiben, Pfad unverändert lassen.
  const parts = /^([a-z][a-z0-9+.-]*:\/\/)([^/]*)(.*)$/.exec(url);
  if (parts) url = parts[1] + parts[2].toLowerCase() + parts[3];
  return url;
}

/** Host einer Base-URL ohne Schema, Port und Pfad (für Anzeige und Prüfungen). */
export function hostOf(baseUrl: string): string {
  const m = /^[a-z][a-z0-9+.-]*:\/\/(?:[^@/]*@)?(\[[^\]]+\]|[^/:]+)/i.exec(baseUrl);
  return m ? m[1].toLowerCase() : '';
}

/** `true` für `http://` zu einer Adresse, die nicht lokal ist (dann geht das Passwort im Klartext übers Netz). */
export function isInsecureRemoteUrl(baseUrl: string): boolean {
  if (!/^http:\/\//i.test(baseUrl)) return false;
  const host = hostOf(baseUrl);
  if (!host) return false;
  if (host === 'localhost' || host === '[::1]' || host.endsWith('.localhost') || host.endsWith('.local')) return false;
  // Nur vollständige IPv4-Literale – „10.evil.com“ oder „127.0.0.1.attacker.net“ sind keine lokalen Adressen
  const ip = /^(\d{1,3})\.(\d{1,3})\.(\d{1,3})\.(\d{1,3})$/.exec(host)?.slice(1).map(Number);
  if (ip && ip.every((n) => n <= 255)) {
    const [a, b] = ip as [number, number, number, number];
    if (a === 127 || a === 10 || (a === 192 && b === 168) || (a === 169 && b === 254) || (a === 172 && b >= 16 && b <= 31)) return false;
    return true;
  }
  // Einfache Hostnamen ohne Punkt (z. B. „intranet“) sind nur im lokalen Netz auflösbar.
  if (!host.includes('.') && !host.startsWith('[')) return false;
  return true;
}

type RequestOptions = {
  method?: 'GET' | 'POST' | 'DELETE';
  /** Wird als JSON gesendet. */
  json?: unknown;
  /** Wird als multipart/form-data gesendet (Content-Type setzt fetch selbst, inkl. Boundary). */
  form?: FormData;
  headers?: Record<string, string>;
  signal?: AbortSignal;
  timeoutMs?: number;
};

async function request<T>(url: string, options: RequestOptions = {}): Promise<T> {
  const { method = 'GET', json, form, headers = {}, signal, timeoutMs = DEFAULT_TIMEOUT_MS } = options;

  if (signal?.aborted) throw new ApiError(API_ERROR_TEXT.aborted, 0, undefined, 'aborted');

  const controller = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => {
    timedOut = true;
    controller.abort();
  }, timeoutMs);
  const onAbort = () => controller.abort();
  signal?.addEventListener('abort', onAbort);

  try {
    let response: Response;
    try {
      response = await fetch(url, {
        method,
        headers: {
          accept: 'application/json',
          ...(json !== undefined ? { 'content-type': 'application/json' } : null),
          ...headers,
        },
        body: json !== undefined ? JSON.stringify(json) : form,
        signal: controller.signal,
      });
    } catch {
      if (timedOut) throw new ApiError(API_ERROR_TEXT.timeout, 0, undefined, 'timeout');
      if (signal?.aborted) throw new ApiError(API_ERROR_TEXT.aborted, 0, undefined, 'aborted');
      throw new ApiError(API_ERROR_TEXT.network, 0, undefined, 'network');
    }

    let text = '';
    try {
      text = response.status === 204 ? '' : await response.text();
    } catch {
      if (timedOut) throw new ApiError(API_ERROR_TEXT.timeout, 0, undefined, 'timeout');
      if (signal?.aborted) throw new ApiError(API_ERROR_TEXT.aborted, 0, undefined, 'aborted');
      throw new ApiError(API_ERROR_TEXT.network, 0, undefined, 'network');
    }

    let body: unknown;
    let parsed = false;
    if (text) {
      try {
        body = JSON.parse(text);
        parsed = true;
      } catch {
        parsed = false;
      }
    }

    if (!response.ok) {
      const err = (parsed && body && typeof body === 'object' ? body : {}) as Partial<ApiErrorBody>;
      const message = typeof err.error === 'string' && err.error ? err.error : API_ERROR_TEXT.http(response.status);
      const code = typeof err.code === 'string' ? (err.code as ApiErrorCode) : undefined;
      throw new ApiError(message, response.status, code, 'http');
    }

    if (!text) return undefined as T;
    if (!parsed) throw new ApiError(API_ERROR_TEXT.invalidResponse, response.status, undefined, 'invalid_response');
    return body as T;
  } finally {
    clearTimeout(timer);
    signal?.removeEventListener('abort', onAbort);
  }
}

function apiUrl(baseUrl: string, path: string): string {
  return `${baseUrl.replace(/\/+$/, '')}${API_PREFIX}${path}`;
}

/** `GET /info` – ohne Anmeldung. Prüft nicht, ob der Server passt; dafür {@link checkServer}. */
export function fetchServerInfo(baseUrl: string): Promise<ServerInfo> {
  return request<ServerInfo>(apiUrl(normalizeBaseUrl(baseUrl), '/info'));
}

/**
 * Älteste Server-Version, mit der diese App richtig arbeitet. Ab 0.12.0 hat jeder Agent seinen eigenen Chat
 * (`agent` an `/messages`); ältere Server ignorieren das Feld und zeigten in jedem Chat denselben Verlauf.
 */
export const MIN_SERVER_VERSION = '0.12.0';

function parseVersion(v: string): number[] | null {
  const m = /^v?(\d+)(?:\.(\d+))?(?:\.(\d+))?/.exec(v.trim());
  return m ? [Number(m[1]), Number(m[2] ?? 0), Number(m[3] ?? 0)] : null;
}

/**
 * Ist der Server älter als {@link MIN_SERVER_VERSION}? Nicht lesbare Versionen (z. B. `dev` bei Entwicklungs-Builds)
 * gelten als aktuell – die App sperrt nur, was sie sicher als zu alt erkennt.
 */
export function isServerOutdated(serverVersion: string | null | undefined, min = MIN_SERVER_VERSION): boolean {
  const have = typeof serverVersion === 'string' ? parseVersion(serverVersion) : null;
  const need = parseVersion(min);
  if (!have || !need) return false;
  for (let i = 0; i < 3; i++) if (have[i] !== need[i]) return have[i] < need[i];
  return false;
}

/** Passt der Server zur App? `serverTooOld`/`appTooOld`, sonst `null`. */
export function serverIncompatibility(info: Pick<ServerInfo, 'apiVersion' | 'serverVersion'>): 'serverTooOld' | 'appTooOld' | null {
  if (info.apiVersion > API_VERSION) return 'appTooOld';
  if (info.apiVersion < API_VERSION || isServerOutdated(info.serverVersion)) return 'serverTooOld';
  return null;
}

export type ServerCheck =
  | { ok: true; info: ServerInfo }
  | { ok: false; reason: 'unreachable' | 'not_agenthelper' | 'app_disabled' | 'version_mismatch'; info?: ServerInfo };

/**
 * Prüft, ob unter der Base-URL ein passender AgentHelper-Server läuft (Produkt, API-Version, App-Zugang).
 * Wirft nie – das Ergebnis sagt, woran es liegt.
 */
export async function checkServer(baseUrl: string, signal?: AbortSignal): Promise<ServerCheck> {
  let info: ServerInfo;
  try {
    info = await request<ServerInfo>(apiUrl(normalizeBaseUrl(baseUrl), '/info'), { signal, timeoutMs: 15_000 });
  } catch (e) {
    if (e instanceof ApiError && e.code === 'app_disabled') return { ok: false, reason: 'app_disabled' };
    if (e instanceof ApiError && (e.kind === 'http' || e.kind === 'invalid_response')) {
      // Es antwortet etwas – aber kein AgentHelper (404, Login-Seite, Proxy-Fehler …).
      return { ok: false, reason: e.status >= 500 ? 'unreachable' : 'not_agenthelper' };
    }
    return { ok: false, reason: 'unreachable' };
  }
  if (!info || typeof info !== 'object' || info.product !== 'AgentHelper') return { ok: false, reason: 'not_agenthelper' };
  if (serverIncompatibility(info)) return { ok: false, reason: 'version_mismatch', info };
  if (info.appEnabled === false) return { ok: false, reason: 'app_disabled', info };
  return { ok: true, info };
}

/** `POST /auth/login`. Fehler: `invalid_credentials`, `rate_limited`, `app_disabled`. */
export function login(baseUrl: string, req: LoginRequest): Promise<LoginResponse> {
  return request<LoginResponse>(apiUrl(normalizeBaseUrl(baseUrl), '/auth/login'), { method: 'POST', json: req });
}

export type UploadFile = { uri: string; mimeType: string; name: string };

/** Hängt eine Datei an ein FormData an – nativ über `{ uri, name, type }`, im Web als Blob. */
async function appendFile(form: FormData, field: string, file: UploadFile): Promise<void> {
  if (Platform.OS === 'web') {
    let blob: Blob;
    try {
      blob = await (await fetch(file.uri)).blob();
    } catch {
      throw new ApiError('Die Aufnahme konnte nicht gelesen werden.', 0, undefined, 'invalid_response');
    }
    const typed = blob.type === file.mimeType ? blob : blob.slice(0, blob.size, file.mimeType);
    form.append(field, typed, file.name);
  } else {
    // React Native: Datei-Referenz statt Blob.
    form.append(field, { uri: file.uri, name: file.name, type: file.mimeType } as any);
  }
}

export type ApiClient = {
  baseUrl: string;
  authHeaders(): Record<string, string>;
  me(): Promise<Me>;
  setAgent(slug: string | null): Promise<Me>;
  /** `agent`: Chat mit diesem Agenten (Slug); ohne Angabe der Chat mit dem aktuellen Agenten. */
  listMessages(p?: { agent?: string; before?: string; after?: string; limit?: number }): Promise<MessagesPage>;
  sendMessage(req: SendMessageRequest, signal?: AbortSignal): Promise<SendResult>;
  sendAudio(
    p: { file: UploadFile; kind: AudioKind; clientId: string; durationMs: number; note?: string; agent?: string },
    signal?: AbortSignal,
  ): Promise<SendResult>;
  transcribe(file: UploadFile, signal?: AbortSignal): Promise<{ text: string }>;
  decideConfirmation(id: string, decision: ConfirmationDecision): Promise<ConfirmationResult>;
  /** Antwort des Assistenten melden (anstößig oder falsch), optional mit Grund. */
  reportMessage(messageId: string, reason?: string): Promise<void>;
  /** GET mit `authHeaders()`. */
  speechUrl(messageId: string): string;
  /** GET mit `authHeaders()`. */
  audioUrl(audioId: string): string;
  logout(): Promise<void>;
};

export function createApiClient(o: { baseUrl: string; token: string; onUnauthorized?: () => void }): ApiClient {
  const baseUrl = normalizeBaseUrl(o.baseUrl);
  const authHeaders = () => ({ authorization: `Bearer ${o.token}` });

  async function call<T>(path: string, options: RequestOptions = {}): Promise<T> {
    try {
      return await request<T>(apiUrl(baseUrl, path), { ...options, headers: { ...authHeaders(), ...options.headers } });
    } catch (e) {
      if (e instanceof ApiError && e.status === 401 && (e.code === 'unauthorized' || e.code === undefined)) {
        o.onUnauthorized?.();
      }
      throw e;
    }
  }

  return {
    baseUrl,
    authHeaders,

    me: () => call<Me>('/me'),

    setAgent: (slug) => call<Me>('/agent', { method: 'POST', json: { slug } }),

    listMessages: (p = {}) => {
      const query: string[] = [];
      if (p.agent) query.push(`agent=${encodeURIComponent(p.agent)}`);
      if (p.before) query.push(`before=${encodeURIComponent(p.before)}`);
      if (p.after) query.push(`after=${encodeURIComponent(p.after)}`);
      if (p.limit != null) query.push(`limit=${encodeURIComponent(String(p.limit))}`);
      return call<MessagesPage>(`/messages${query.length ? `?${query.join('&')}` : ''}`);
    },

    sendMessage: (req, signal) =>
      call<SendResult>('/messages', { method: 'POST', json: req, signal, timeoutMs: LONG_TIMEOUT_MS }),

    sendAudio: async (p, signal) => {
      const form = new FormData();
      await appendFile(form, 'file', p.file);
      form.append('kind', p.kind);
      form.append('clientId', p.clientId);
      form.append('durationMs', String(Math.max(0, Math.round(p.durationMs))));
      if (p.note?.trim()) form.append('note', p.note.trim());
      if (p.agent) form.append('agent', p.agent);
      return call<SendResult>('/audio', { method: 'POST', form, signal, timeoutMs: LONG_TIMEOUT_MS });
    },

    transcribe: async (file, signal) => {
      const form = new FormData();
      await appendFile(form, 'file', file);
      // Spracherkennung längerer Diktate dauert – großzügiger als das Standardlimit.
      return call<{ text: string }>('/transcribe', { method: 'POST', form, signal, timeoutMs: 120_000 });
    },

    decideConfirmation: (id, decision) =>
      call<ConfirmationResult>(`/confirmations/${encodeURIComponent(id)}`, {
        method: 'POST',
        json: { decision },
        timeoutMs: LONG_TIMEOUT_MS,
      }),

    reportMessage: (messageId, reason) =>
      call<void>(`/messages/${encodeURIComponent(messageId)}/report`, {
        method: 'POST',
        json: reason?.trim() ? { reason: reason.trim() } : {},
      }),

    speechUrl: (messageId) => apiUrl(baseUrl, `/messages/${encodeURIComponent(messageId)}/speech`),
    audioUrl: (audioId) => apiUrl(baseUrl, `/audio/${encodeURIComponent(audioId)}`),

    logout: () => call<void>('/auth/logout', { method: 'POST' }),
  };
}
