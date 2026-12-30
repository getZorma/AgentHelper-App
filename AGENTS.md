# AgentHelper App

Mobile-App (iOS, Android; Web nur für Tests) für **AgentHelper by Zorma** (Server: Repo `getZorma/AgenticSupport`,
lokal `/home/agent/.t3/projects/zorma-agents`). Die App ist ein **Kanal**, keine Verwaltung: Anmeldung mit Base-URL,
Benutzername, Passwort (oder „Ohne Server ausprobieren“ = Demo-Modus) – danach Chat, Sprachnachrichten, Audioaufnahmen, Diktat und Vorlesen. Alle KI-Funktionen
(Agenten, Spracherkennung, Sprachausgabe) laufen auf dem Server; in der App gibt es keine KI-Konfiguration.
**Mehrere Server** (z. B. Arbeit, Privat; höchstens 10): Die App hält mehrere Anmeldungen („Konten“, in der UI „Server“)
gleichzeitig, genau eins ist aktiv; gewechselt wird ohne neues Passwort.

- Schnittstelle: [docs/api-contract.md](docs/api-contract.md), Typen in `src/api/types.ts`.
- UI-Sprachen: Deutsch und Englisch (Einstellung „Sprache“: Wie Gerät / Deutsch / English; Gerät nicht Deutsch → Englisch).
  Deutsch Du-Form, beide kurz und freundlich. Jeder Text existiert in beiden Sprachen: global `src/i18n/de.ts` + `en.ts`,
  Features in ihren `strings.ts` (`{ de, en }`). In Komponenten `useStrings()` / `useChatStrings()` / `useAudioStrings()`,
  außerhalb von React `strings()` / `chatStrings()` / `audioStrings()` beim Aufruf – nie auf Modulebene auflösen
  (siehe `src/i18n/language.ts`). Der Demo-Modus hat Inhalte und Sprachdateien je Sprache.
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
npm run mock-server:2      # zweite Instanz „Privat“ auf :8788 (PORT, MOCK_NAME, MOCK_SEED) – zum Testen mehrerer Server
npx expo export -p web     # Bundle-Check; -p android / -p ios ebenso
```

`ios/` und `android/` werden generiert (CNG, `npx expo prebuild`) und nie eingecheckt oder von Hand bearbeitet.
Native Einstellungen nur über `app.config.ts` und Config-Plugins.

## Aufbau

```
src/app/                 Routen (expo-router): _layout, index (Weiche), login, chat, add-server (Modal: Server hinzufügen /
                         Neu anmelden), record (Modal), settings
src/api/                 types.ts (Vertrag), client.ts (HTTP-Client)
src/api/demo/            Demo-Modus: client.ts (ApiClient nur im Speicher), content.ts (Agenten, Beispielantworten),
                         speech.ts (generiert: Sprachdateien assets/demo/*.mp3 – `node tools/generate-demo-speech.ts`)
src/state/               session.ts (Anmeldung, Token in SecureStore), preferences.ts (lokale Einstellungen)
src/features/account/    LoginForm.tsx (Formular für login und add-server; Modi `signIn` / `add`)
src/theme/               Farben, Abstände, Typografie; useTheme()
src/components/ui/       Grundbausteine (Button, IconButton, TextField, Screen, Icon …)
src/features/chat/       Nachrichtenliste, Blasen, Markdown, Eingabe, Bestätigungen, Agentenwahl, ServerSheet (Server-Menü),
                         servers.ts (Anzeige + Abfrage der anderen Server), unread.ts, store.ts
src/features/audio/      Aufnahme, Diktat, Sprachnachricht, Wiedergabe, Vorlesen (TTS)
src/i18n/                language.ts (Sprache, useLocalized/localized), index.ts (useStrings/strings), de.ts + en.ts
tools/mock-server.ts     Mock der App-API (Node 26, ohne Abhängigkeiten; zweite Instanz per `PORT`/`MOCK_NAME`)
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

`src/state/session.ts` – `useSession` (zustand): `{ status: 'loading' | 'signedOut' | 'signedIn', baseUrl, user, token
/* = aktives Konto */, signedOutReason: 'expired' | null, accounts: Account[], activeId, restore(), signIn(baseUrl, username,
password, { label? }), startDemo(), switchAccount(id), renameAccount(id, label), signOut(id?), clearSignedOutReason() }`.
`Account = { id, label, baseUrl, user, token | null, expiresAt?, expired?, username?, lastUsedAt }`, eindeutig über
(`baseUrl`, `user.id`); erneutes Anmelden desselben Servers/derselben Person aktualisiert das Konto (neues Token, Label bleibt),
das alte Token wird widerrufen. Label höchstens `MAX_LABEL_LENGTH` (40) Zeichen, Standard `defaultAccountLabel(baseUrl)` (Adresse,
Demo = „Demo“). `MAX_ACCOUNTS` = 10 (Demo und abgelaufene zählen mit; darüber wirft `signIn`/`startDemo` `TooManyAccountsError`).
Hooks/Helfer: `useApi(): ApiClient` (nur wenn angemeldet), `useIsDemo()`, `useAccounts()`, `useActiveAccount()` (auch bei
abgelaufener Sitzung), `useChatScope()` (= `chatScope(baseUrl, userId)` = `${baseUrl}#${userId}`, `null` wenn abgemeldet),
`getApi()` (aktives Konto), `getApiFor(accountId)` (Client eines anderen Kontos, z. B. `GET /me` fürs Server-Menü; `null` bei
unbekannt/abgelaufen; Antworten werden bei Kontowechsel nicht verworfen).
Demo-Modus = Konto mit `baseUrl` `demo://agenthelper` (höchstens eins, neben echten Servern möglich); `getApi()` liefert dann
`createDemoClient()` (kein Netz, keine Server-Prüfung; Vorlesen über `speechAsset()`); der Demo-Verlauf überlebt einen Wechsel
weg und zurück, `startDemo()` beginnt immer frisch. Für die App-Prüfung (Apple 2.1, Play „App-Zugriff“).
Speicher: je Konto ein SecureStore-Eintrag `agenthelper.account.<id>` (iOS < 2 KB) plus Index `agenthelper.accounts`
(`{ activeId, ids }`); die Sitzung aus `agenthelper.session` (nur ein Konto) wird beim ersten `restore()` übernommen.
`switchAccount`, `signIn`, `startDemo` und `signOut` des aktiven Kontos leeren Chat-Store (`useChatStore.reset()`), Profil
(`resetMe()`) und Audiodateien (`clearAudioCache()`); späte Antworten des alten Clients werden verworfen (`epoch`, auch A → B → A).
`signOut()` ohne Argument meldet das aktive Konto ab (Konto entfernt, Sitzung auf dem Server widerrufen) und aktiviert das zuletzt
genutzte gültige andere, sonst `signedOut`; `signOut(id)` ein bestimmtes.
**401**: Das Konto bleibt in der Liste (`expired: true`, ohne Token). Beim aktiven wird `status: 'signedOut'`,
`signedOutReason: 'expired'` (`baseUrl/user/token` = `null`, `activeId` bleibt); der Login ist mit Server und Benutzername vorbelegt
und aktualisiert dieses Konto, bei weiteren gültigen Servern bietet er „Zu anderem Server wechseln“. Ein 401 bei einem anderen
Konto markiert nur dieses. `switchAccount` auf ein abgelaufenes Konto führt in denselben Zustand. `serverCompat` prüft bei jedem
Kontowechsel neu.
Der Navigator in `_layout.tsx` rendert erst nach `restore()` – so bleiben direkt aufgerufene Routen (`/settings`, `/record`) erhalten.

`src/state/preferences.ts` – `usePreferences` (zustand, persistiert): `{ language: 'system' | 'de' | 'en', autoPlayReplies: 'off' | 'voice' | 'always',
playbackRate: number, sendOnEnter: boolean, aiNoticeAccepted: string[], lastSeen: Record<string, string>, set(patch) }`. `voice` = Antworten vorlesen, wenn per
Sprache gefragt. `aiNoticeAccepted`: Server, für die der Hinweis „Deine Daten und die KI“ (Apple 5.1.2(i)) bestätigt wurde.
`lastSeen`: je Chat (`<scope>:<agent-slug>`, `scope` = `chatScope(baseUrl, userId)`, also je Server + Person) die zuletzt gesehene
Nachrichten-ID – für „ungelesen“ (`features/chat/unread.ts`: `seenKey`, `markSeen`, `adoptUnseenChats`, `isUnread`, `hasUnread`). Alte
Schlüssel `<user-id>:<slug>` (ohne Server) übernimmt das erste Konto, dessen Profil nach dem Update geladen wird; höchstens 500 Einträge.

Chat: **Jeder Server hat seine eigenen Agenten, jeder Agent seinen eigenen Chat.** Die Kopfzeile zeigt den Agenten des offenen Chats; die Agentenwahl
(`AgentSheet`) öffnet einen anderen Chat sofort und merkt sich die Wahl per `POST /agent` (Startchat = `me.currentAgent`).
Sie zeigt je Agent die letzte Nachricht (`agents[].lastMessage`) und einen Punkt bei neuen Antworten. Der Chat-Bildschirm
wird je Konto (`key` = `activeId`) und darin je Chat (`key` = Chat) neu aufgebaut, gepollt wird nur der offene Chat, `/me` etwa minütlich
für die anderen Agenten.
**Server-Menü** (`ServerSheet`, Knopf `ServerButton` in der Kopfzeile neben dem Zahnrad, getrennt von der Agentenwahl): zeigt je Server
Label, Adresse und Person, aktiv = Haken, abgelaufen = „Neu anmelden“ (→ `/add-server?accountId=…`; vorbelegt wird nur aus einem vorhandenen abgelaufenen Konto, nie aus Link-Parametern), unten „Server
hinzufügen“ (→ `/add-server`, bei `MAX_ACCOUNTS` gesperrt) und „Server verwalten“ (→ `/settings`, Liste mit Umbenennen/Abmelden). Ein Punkt
zeigt eine ungelesene Antwort auf einem anderen Server: `servers.ts` fragt `GET /me` über `getApiFor` (parallel, Fehler ignoriert) beim
Öffnen des Menüs, beim Start und alle 5 Minuten im Vordergrund, nur bei mehreren Servern. `/add-server` ist ein Modal (`LoginForm`
im Modus `add`); danach ist das Konto aktiv und `router.dismissTo('/chat')`.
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
- **Gespeicherte Aufnahmen** (`saved.ts`, nur nativ): Eine lange Aufnahme wird vor dem Hochladen dauerhaft abgelegt
  (`<documents>/agenthelper-recordings/<clientId>.<ext>`, Liste in AsyncStorage `agenthelper.savedRecordings`, je Konto über
  `chatScope`) und erst gelöscht, wenn der Server sie hat – sie übersteht Verbindungsfehler, 401, Kontowechsel und App-Ende.
  „Später senden“ (Vorschau und nach gescheitertem Senden) lässt sie liegen; die Startansicht von `/record` listet „Noch nicht
  gesendet“ (anhören, senden, löschen), der Aufnahme-Knopf im Chat zeigt dann einen Punkt. Gesendet wird mit
  `sendSavedRecording(clientId)` in den offenen Chat – immer mit derselben `clientId` (Server idempotent). „Verwerfen“ im Chat
  entfernt nur die Blase, nicht die gespeicherte Aufnahme. `signOut` löscht die Aufnahmen des Kontos (`forgetSavedRecordings`;
  die Rückfrage in den Einstellungen warnt), `startDemo` die der Demo.
