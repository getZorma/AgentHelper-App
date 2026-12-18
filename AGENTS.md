# AgentHelper App

Mobile-App (iOS, Android; Web nur für Tests) für **AgentHelper by Zorma** (Server: Repo `getZorma/AgenticSupport`,
lokal `/home/agent/.t3/projects/zorma-agents`). Die App ist ein **Kanal**, keine Verwaltung: Anmeldung mit Base-URL,
Benutzername, Passwort (oder „Ohne Server ausprobieren“ = Demo-Modus) – danach Chat, Sprachnachrichten, Audioaufnahmen, Diktat und Vorlesen. Alle KI-Funktionen
(Agenten, Spracherkennung, Sprachausgabe) laufen auf dem Server; in der App gibt es keine KI-Konfiguration.

- Schnittstelle: [docs/api-contract.md](docs/api-contract.md), Typen in `src/api/types.ts`.
- UI-Sprache: Deutsch (Texte zentral in `src/i18n/de.ts`), Du-Form, kurz und freundlich.
- Bundle-ID / Paketname: `com.zorma.agenthelper`. Releases über GitHub Actions + fastlane (siehe `docs/release.md`).
- Releases niemals selbstständig taggen. Immer in Feature-Branches arbeiten, nie direkt auf `main` committen.

## Expo hat sich geändert – nicht dem Trainingswissen trauen

Expo SDK **58** (React Native 0.88, React 19.3, New Architecture, React Compiler an). Vor jeder Nutzung einer Expo-/RN-API
die versionierten Docs lesen: `https://docs.expo.dev/versions/v58.0.0/` bzw. `https://docs.expo.dev/llms.txt`, oder
direkt die Typdefinitionen in `node_modules/<paket>/build/*.d.ts`.

```bash
npx expo install <paket>   # statt npm install – wählt SDK-kompatible Versionen
npm run typecheck          # tsc --noEmit
npm run lint               # expo lint
npm test                   # jest (jest-expo)
npm run mock-server        # Mock der App-API auf http://localhost:8787 (tools/mock-server.ts)
npx expo export -p web     # Bundle-Check; -p android / -p ios ebenso
```

`ios/` und `android/` werden generiert (CNG, `npx expo prebuild`) und nie eingecheckt oder von Hand bearbeitet.
Native Einstellungen nur über `app.config.ts` und Config-Plugins.

## Aufbau

```
src/app/                 Routen (expo-router): _layout, index (Weiche), login, chat, record (Modal), settings
src/api/                 types.ts (Vertrag), client.ts (HTTP-Client)
src/api/demo/            Demo-Modus: client.ts (ApiClient nur im Speicher), content.ts (Agenten, Beispielantworten),
                         speech.ts (generiert: Sprachdateien assets/demo/*.mp3 – `node tools/generate-demo-speech.ts`)
src/state/               session.ts (Anmeldung, Token in SecureStore), preferences.ts (lokale Einstellungen)
src/theme/               Farben, Abstände, Typografie; useTheme()
src/components/ui/       Grundbausteine (Button, IconButton, TextField, Screen, Icon …)
src/features/chat/       Nachrichtenliste, Blasen, Markdown, Eingabe, Bestätigungen, Agentenwahl, store.ts
src/features/audio/      Aufnahme, Diktat, Sprachnachricht, Wiedergabe, Vorlesen (TTS)
src/i18n/de.ts           alle Texte
tools/mock-server.ts     Mock der App-API (Node 26, ohne Abhängigkeiten)
```

## Modul-Schnittstellen (verbindlich zwischen den Bereichen)

`src/api/client.ts`
```ts
export class ApiError extends Error { status: number; code?: ApiErrorCode }
export function normalizeBaseUrl(input: string): string
export function fetchServerInfo(baseUrl: string): Promise<ServerInfo>
export function login(baseUrl: string, req: LoginRequest): Promise<LoginResponse>
export type UploadFile = { uri: string; mimeType: string; name: string }
export type ApiClient = {
  baseUrl: string;
  authHeaders(): Record<string, string>;
  me(): Promise<Me>;
  setAgent(slug: string | null): Promise<Me>;
  listMessages(p?: { agent?: string; before?: string; after?: string; limit?: number }): Promise<MessagesPage>;
  sendMessage(req: SendMessageRequest /* { text, clientId, agent? } */, signal?: AbortSignal): Promise<SendResult>;
  sendAudio(p: { file: UploadFile; kind: AudioKind; clientId: string; durationMs: number; note?: string; agent?: string }, signal?: AbortSignal): Promise<SendResult>;
  transcribe(file: UploadFile, signal?: AbortSignal): Promise<{ text: string }>;
  decideConfirmation(id: string, decision: ConfirmationDecision): Promise<ConfirmationResult>;
  reportMessage(messageId: string, reason?: string): Promise<void>;   // Antwort melden (Google Play, KI-Inhalte)
  speechUrl(messageId: string): string;   // GET mit authHeaders()
  audioUrl(audioId: string): string;      // GET mit authHeaders()
  logout(): Promise<void>;
}
export function createApiClient(o: { baseUrl: string; token: string; onUnauthorized?: () => void }): ApiClient
export function mayHaveArrived(e: unknown): boolean   // Fehler ohne endgültige Server-Antwort → per clientId nachsehen
```

`src/state/session.ts` – `useSession` (zustand): `{ status: 'loading' | 'signedOut' | 'signedIn', baseUrl, user, token,
restore(), signIn(baseUrl, username, password), startDemo(), signOut() }`; Hook `useApi(): ApiClient` (nur wenn angemeldet),
`useIsDemo()`. Demo-Modus = Sitzung mit `baseUrl` `demo://agenthelper`; `getApi()` liefert dann `createDemoClient()`
(kein Netz, keine Server-Prüfung; Vorlesen über `speechAsset()`). Für die App-Prüfung (Apple 2.1, Play „App-Zugriff“).
Abmelden leert Chat-Store (`useChatStore.reset()`), Profil (`resetMe()`) und Audiodateien (`clearAudioCache()`).
Der Navigator in `_layout.tsx` rendert erst nach `restore()` – so bleiben direkt aufgerufene Routen (`/settings`, `/record`) erhalten.

`src/state/preferences.ts` – `usePreferences` (zustand, persistiert): `{ autoPlayReplies: 'off' | 'voice' | 'always',
playbackRate: number, sendOnEnter: boolean, aiNoticeAccepted: string[], lastSeen: Record<string, string>, set(patch) }`. `voice` = Antworten vorlesen, wenn per
Sprache gefragt. `aiNoticeAccepted`: Server, für die der Hinweis „Deine Daten und die KI“ (Apple 5.1.2(i)) bestätigt wurde.
`lastSeen`: je Chat (`<user-id>:<agent-slug>`) die zuletzt gesehene Nachrichten-ID – für „ungelesen“ (`features/chat/unread.ts`).

Chat: **Jeder Agent hat seinen eigenen Chat.** Die Kopfzeile zeigt den Agenten des offenen Chats; die Agentenwahl
(`AgentSheet`) öffnet einen anderen Chat sofort und merkt sich die Wahl per `POST /agent` (Startchat = `me.currentAgent`).
Sie zeigt je Agent die letzte Nachricht (`agents[].lastMessage`) und einen Punkt bei neuen Antworten. Der Chat-Bildschirm
wird je Chat neu aufgebaut (`key`), gepollt wird nur der offene Chat, `/me` etwa minütlich für die anderen.
Langes Drücken auf eine Nachricht öffnet `MessageActions` (Kopieren; bei Antworten „Antwort melden“ → `reportMessage`).
Wartende Nachrichten werden nach einem Verbindungsabbruch über `Message.clientId` zugeordnet, nie über den Text.

`src/theme/index.ts` – `useTheme(): { colors, spacing, radius, font, scheme }`; `src/components/ui/index.ts` exportiert
`Button, IconButton, TextField, Screen, Icon, Text`.

`src/features/chat/store.ts` – `useChatStore` (zustand), ein Verlauf je Agent (`ChatKey` = Slug, `''` = ohne Agent):
```ts
type PendingItem = { clientId: string; kind: 'text' | 'voice' | 'recording'; text: string; localAudioUri?: string;
  durationMs?: number; status: 'sending' | 'failed'; error?: string; createdAt: string };
type ChatData = { messages: Message[] /* aufsteigend, ohne Duplikate */; pending: PendingItem[]; hasMore: boolean;
  notices; awaitingReplyAfter: string | null; loaded: boolean };
state: { active: ChatKey | null /* offener Chat */; chats: Record<ChatKey, ChatData>; localAudio; decided }
actions: setActive(chat), mergeMessages(chat, msgs), addPending(chat, p), setHasMore/setLoaded/addNotice/
  setAwaitingReplyAfter(chat, …), resolvePending(clientId, r), failPending(clientId, error), retryPending(clientId),
  removePending(clientId) /* finden den Chat über die clientId */, reset()
helpers: getChat(chat), activeChat(), chatOfPending(clientId), agentParam(chat), useActiveChat(select)
```
Asynchrones (Senden, Polling, Wiederherstellung) hält den Chat fest, in dem es begann – wechselt die Person
zwischendurch, landet die Antwort trotzdem im richtigen Chat. Sprachnachrichten/Aufnahmen gehen in den offenen Chat.

`src/features/audio/` exportiert (Chat bindet sie ein):
- `ComposerMic` – `{ onTranscript(text: string): void; disabled?: boolean }`: Tippen = Diktat (Aufnahme → `/transcribe`
  → Text ins Eingabefeld), Halten bzw. Wischen = Sprachnachricht (`/audio`, `kind: 'voice'`, schreibt über den Chat-Store).
- `MessageAudio` – `{ audio: AudioRef; localUri?: string }`: Abspielen der eigenen Aufnahme mit Fortschritt.
- `SpeakButton` – `{ messageId: string }`: Antwort vorlesen/stoppen (`GET /messages/:id/speech`).
- `maybeAutoPlay(replies: Message[], o: { triggeredByVoice: boolean }): void` – Vorlesen nach Einstellung.
- Route `src/app/record.tsx` – lange Aufnahme (Pause, Hintergrund, Notiz) → `/audio`, `kind: 'recording'`.
