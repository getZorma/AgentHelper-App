/**
 * Typen der AgentHelper App-API v1 – Spiegel von docs/api-contract.md.
 * Änderungen immer gleichzeitig im Vertrag, hier, im Mock-Server und auf dem Server.
 */

export const API_PREFIX = '/api/app/v1';
export const API_VERSION = 1;

export type Platform = 'ios' | 'android' | 'web';

export type Features = {
  speechToText: boolean;
  textToSpeech: boolean;
  maxAudioSeconds: number;
  maxAudioBytes: number;
};

export type ServerInfo = {
  product: 'AgentHelper' | string;
  apiVersion: number;
  serverVersion: string;
  appEnabled: boolean;
  features: Features;
};

export type User = { id: string; displayName: string; email: string };

/** `deviceName` und `platform` sind optional (Anzeige in der Geräteliste des Dashboards). */
export type LoginRequest = { username: string; password: string; deviceName?: string; platform?: Platform };
export type LoginResponse = { token: string; expiresAt: string; user: User };

/** Letzte Nachricht im Chat mit einem Agenten (Vorschau in der Agentenwahl, „ungelesen“ über die `id`). */
export type LastMessage = { id: string; role: 'user' | 'assistant'; text: string; createdAt: string };

/**
 * Jeder Agent hat seinen eigenen Chat. `lastMessage` gibt es ab Server 1.5 (ältere Server: fehlt);
 * `null` = noch nichts geschrieben.
 */
export type AgentSummary = {
  slug: string;
  name: string;
  description: string;
  personal?: boolean;
  lastMessage?: LastMessage | null;
};

export type Me = {
  user: User;
  /** Zuletzt gewählter Agent – dessen Chat öffnet die App beim Start (`POST /agent` setzt ihn). */
  currentAgent: AgentSummary | null;
  agents: AgentSummary[];
  features: Features;
};

export type SourceRef = { title: string; uri: string | null; space: string };

export type AudioKind = 'voice' | 'recording';
export type AudioRef = { id: string; durationMs: number; kind: AudioKind; transcript: string };

export type ConfirmationRequest = {
  id: string;
  text: string;
  approveLabel: string;
  denyLabel: string;
  expiresAt: string;
  /**
   * Gesetzt, wenn die Person dieses Tool dauerhaft für sich freigeben kann („Immer erlauben“, nur bei MCP-Tools):
   * dritter Button mit `decision: 'always'`. Ältere Server senden es nicht.
   */
  alwaysLabel?: string;
};

export type Message = {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  createdAt: string;
  /** `clientId` der App an Nutzernachrichten (Zuordnung nach Verbindungsabbruch), bei Antworten `null`. */
  clientId: string | null;
  /** Bei Nutzernachrichten immer `null`. */
  agent: { slug: string; name: string } | null;
  sources: SourceRef[];
  audio: AudioRef | null;
  confirmations: ConfirmationRequest[];
};

/**
 * `hasMore` gilt in Blätterrichtung: ohne `after` gibt es ältere Nachrichten als diese Seite (weiter mit `before`),
 * mit `after` weitere neuere (weiter mit `after` = letzte ID dieser Seite).
 */
export type MessagesPage = { messages: Message[]; hasMore: boolean };

/** `agent`: Slug des Agenten, in dessen Chat die Nachricht geht; ohne Angabe der aktuelle Agent. */
export type SendMessageRequest = { text: string; clientId: string; agent?: string };
export type SendResult = { clientId: string; userMessage: Message; replies: Message[] };

/** `POST /messages/:id/report` – Antwort des Assistenten melden (anstößig oder falsch). Antwort: 204. */
export type ReportRequest = { reason?: string };

/** `always`: ausführen und dieses Tool für die Person künftig ohne Rückfrage erlauben (nur mit `alwaysLabel`). */
export type ConfirmationDecision = 'approve' | 'deny' | 'always';
export type ConfirmationResult = {
  notice: string;
  settled: 'approved' | 'denied' | 'expired' | null;
  replies: Message[];
};

export type ApiErrorCode =
  | 'unauthorized'
  | 'invalid_credentials'
  | 'rate_limited'
  | 'app_disabled'
  | 'speech_not_configured'
  | 'speech_failed'
  | 'audio_too_large'
  | 'audio_unsupported'
  | 'empty_transcript'
  | 'in_progress'
  | 'not_found'
  | 'bad_request'
  | 'internal';

export type ApiErrorBody = { error: string; code?: ApiErrorCode };
