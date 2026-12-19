# AgentHelper App-API – Vertrag v1

Verbindliche Schnittstelle zwischen der Mobile-App (`zorma-agents-app`) und dem AgentHelper-Server
(`zorma-agents`, Repo `getZorma/AgenticSupport`). Server, App und Mock-Server (`tools/mock-server.ts` in diesem Repo)
implementieren **genau** diesen Vertrag. Änderungen nur hier und in `src/api/types.ts` gleichzeitig.

Grundsätze

- Die App ist ein **Kanal** wie Telegram oder Teams, keine Verwaltung. Alles Fachliche (Agenten, KI-Modelle,
  Spracherkennung, Sprachausgabe) läuft auf dem Server und wird im Dashboard eingerichtet.
- Die App kennt nur: Base-URL, Benutzername (= E-Mail des Nutzers im Dashboard), Passwort.
- Intern ist die App der Kanal `"app"`. **Jeder Agent hat seinen eigenen Chat** (wie getrennte Direktchats):
  `conversations.channel = 'app'`, `conversations.external_id = <users.id>:<agents.id>`, `type = 'direct'`.
  In einem Agenten-Chat antwortet immer dieser Agent – keine Anrede „IT-Support, …“, kein `@slug`; `/agent <name>`
  verweist dort auf die Agentenwahl der App. Gewechselt wird in der App, indem sie einen anderen Chat öffnet.
- Welcher Chat gemeint ist, sagt das Feld `agent` (Slug) an `GET /messages`, `POST /messages` und `POST /audio`.
  **Ohne** `agent` gilt der Chat des aktuellen Agenten (`currentAgent` aus `/me`) – so laufen ältere App-Versionen mit
  nur einem Chat weiter. Unbekannter oder nicht (mehr) freigegebener Agent → 404 `not_found`.
- Nachrichten-IDs, Aufnahmen, Bestätigungen und `clientId`s sind über alle Chats einer Person eindeutig;
  `/messages/:id/speech`, `/messages/:id/report`, `/audio/:id` und `/confirmations/:id` brauchen deshalb kein `agent`.
- Server bis 1.4 kannten nur eine gemeinsame Unterhaltung. Beim Update verteilt der Server sie auf die Agenten-Chats
  (Migration 016); Zeilen ohne Agent (Befehle) gehen zum Agenten, mit dem davor geschrieben wurde.

## Allgemeines

- Präfix: `<baseUrl>/api/app/v1`. Die App normalisiert die Base-URL (Schema ergänzen: `https://` wenn keins angegeben,
  abschließende `/` entfernen, ein versehentlich mitkopiertes `/api/app/v1` entfernen).
- JSON (UTF-8), Zeitstempel als ISO-8601-Strings (UTC), IDs als Strings.
- Authentifizierung: `Authorization: Bearer <token>` (außer `/info` und `/auth/login`). Keine Cookies.
- CORS für `/api/app/*`: `Access-Control-Allow-Origin: *`, erlaubte Header `authorization, content-type, range`,
  sichtbare Header (`Expose-Headers`) `content-range, accept-ranges`, Methoden `GET, POST, DELETE, OPTIONS`
  (nötig für die Web-Variante der App in Tests; sicher, da kein Cookie-Auth).
- Grenzen: JSON-Anfragen bis 256 KB (sonst 413 `bad_request`), Uploads bis `features.maxAudioBytes`.
- Fehler: HTTP-Status + `{ "error": "<deutscher, anzeigbarer Text>", "code"?: "<maschinenlesbar>" }`.
  Feste `code`-Werte:
  - `unauthorized` (401) – Token fehlt/ungültig/abgelaufen → App meldet ab und zeigt Login.
  - `invalid_credentials` (401) – nur bei `/auth/login`.
  - `rate_limited` (429)
  - `app_disabled` (403) – App-Zugang im Dashboard abgeschaltet (alle Endpunkte außer `/info`, auch `/auth/login`).
  - `speech_not_configured` (409) – Spracherkennung bzw. Sprachausgabe nicht eingerichtet.
  - `speech_failed` (502) – Sprach-Endpunkt nicht erreichbar oder lehnt ab (Spracherkennung, Vorlesen). Nichts wurde
    gespeichert; die App darf es gleich noch einmal versuchen.
  - `audio_too_large` (413, Datei zu groß oder Aufnahme zu lang), `audio_unsupported` (415),
    `empty_transcript` (422, nur `/audio`), `in_progress` (409)
  - `not_found` (404), `bad_request` (400; 413 bei zu großer JSON-Anfrage), `internal` (500)
- Ein Fehler **mit** `code` stammt immer vom AgentHelper-Server und ist endgültig (außer `in_progress`). 502/503/504
  **ohne** `code` kommen von einem Proxy davor: Dann kann die Anfrage trotzdem angekommen sein.

## Endpunkte

### `GET /info` (ohne Anmeldung)
Prüft in der App, ob die Base-URL ein AgentHelper-Server ist.
```json
{
  "product": "AgentHelper",
  "apiVersion": 1,
  "serverVersion": "1.4.0",
  "appEnabled": true,
  "features": { "speechToText": true, "textToSpeech": true, "maxAudioSeconds": 3600, "maxAudioBytes": 26214400 }
}
```
Die App lehnt Server ab, deren `product` nicht `"AgentHelper"` ist oder deren `apiVersion` ≠ 1.

### `POST /auth/login`
Request: `{ "username": "anna@firma.de", "password": "…", "deviceName"?: "iPhone von Anna", "platform"?: "ios" | "android" | "web" }`
- `deviceName` und `platform` sind optional (nur für die Geräteliste im Dashboard); die App schickt beide.
- `username` wird getrimmt und klein geschrieben und mit `users.email` verglichen. Jeder Nutzer mit Passwort
  (Rolle `user` oder `admin`) darf sich anmelden. Ratenbegrenzung wie beim Dashboard-Login.
- Beim ersten Login legt der Server die Kanal-Identität `('app', <users.id>)` an.
- Fehler: 401 `invalid_credentials`, 429 `rate_limited`, 403 `app_disabled`, 400 `bad_request`.

Response 200:
```json
{ "token": "<opaque, ≥ 32 Byte base64url>", "expiresAt": "2027-03-14T…Z",
  "user": { "id": "uuid", "displayName": "Anna Muster", "email": "anna@firma.de" } }
```
Sitzung: 90 Tage, gleitend verlängert bei Nutzung. Gespeichert nur als SHA-256-Hash (Tabelle `app_sessions`).

### `POST /auth/logout` → 204
Widerruft die aktuelle Sitzung.

### `GET /me`
```json
{
  "user": { "id": "uuid", "displayName": "Anna Muster", "email": "anna@firma.de" },
  "currentAgent": { "slug": "assistent", "name": "Assistent", "description": "…" } ,
  "agents": [ { "slug": "assistent", "name": "Assistent", "description": "…", "personal": false,
                "lastMessage": { "id": "1234", "role": "assistant", "text": "…", "createdAt": "…" } | null } ],
  "features": { "speechToText": true, "textToSpeech": true, "maxAudioSeconds": 3600, "maxAudioBytes": 26214400 }
}
```
`currentAgent` kann `null` sein (kein Agent freigeschaltet). Er ist der zuletzt gewählte Agent: Dessen Chat öffnet die
App beim Start. `agents[].lastMessage` ist die letzte Nachricht im Chat mit diesem Agenten (`text` höchstens 200 Zeichen,
`null` = noch nichts geschrieben) – für die Vorschau in der Agentenwahl und „ungelesen“ (die App merkt sich je Chat die
zuletzt gesehene `id`). Fehlt das Feld (Server bis 1.4), zeigt die App keine Vorschau.

### `POST /agent`
Request `{ "slug": "it-support" }` oder `{ "slug": null }` (zurück zum Standard). Setzt `users.default_agent_id`
wie `/agent <name>`. Response: wie `GET /me`. Die App ruft das beim Öffnen eines Agenten-Chats auf, damit sie beim
nächsten Start (auch auf anderen Geräten) dort weitermacht; der Verlauf wechselt dadurch nicht.

### `GET /messages?agent=<slug>&before=<id>&after=<id>&limit=<n>`
Verlauf des Chats mit dem Agenten `agent` (ohne: mit dem aktuellen Agenten), **aufsteigend** nach `id` sortiert. `limit` Standard 50, max 200.
`before`: ältere Seite (Pagination nach oben). `after`: nur neuere (Polling, z. B. Erinnerungen), die ältesten zuerst.
```json
{ "messages": [ Message, … ], "hasMore": true }
```
`hasMore` gilt in Blätterrichtung: ohne `after` gibt es **ältere** Nachrichten als diese Seite (weiter mit
`before=<erste id>`), mit `after` gibt es weitere **neuere** (weiter mit `after=<letzte id>`).

**Message**
```json
{
  "id": "1234",
  "role": "user" | "assistant",
  "text": "Markdown-Text",
  "createdAt": "…",
  "clientId": "<clientId der App>" | null,
  "agent": { "slug": "assistent", "name": "Assistent" } | null,
  "sources": [ { "title": "VPN-Anleitung", "uri": "https://wiki/…", "space": "IT" } ],
  "audio": { "id": "uuid", "durationMs": 5300, "kind": "voice" | "recording", "transcript": "…" } | null,
  "confirmations": [ ConfirmationRequest ]
}
```
- `id` ist die `messages.id` (bigint) als String; Vergleich in der App numerisch (`BigInt`/`Number`).
- `clientId`: bei Nutzernachrichten die `clientId` aus `POST /messages` bzw. `/audio` (die App ordnet darüber nach
  einem Verbindungsabbruch ihre wartende Nachricht zu), bei Antworten `null`.
- `agent`: Agent, der geantwortet hat. Bei Nutzernachrichten und Antworten ohne Agentenlauf `null`.
- Bei Nutzernachrichten aus einer Audioaufnahme steht in `text` das Transkript bzw. die Notiz, `audio` ist gesetzt.
- Antworten ohne Agentenlauf (Befehle wie `/agents`, Fehlermeldungen, Bestätigungs-Ergebnisse) speichert der Server
  ebenfalls in `messages` (mit `agent_id = null`), damit der Verlauf in der App vollständig ist. Diese Zeilen gehen
  **nicht** in den LLM-Verlauf ein (der filtert auf `agent_id`).
- `confirmations`: noch offene Bestätigungen, die zu dieser Antwort gehören (Status `pending`, nicht abgelaufen).
  Eine Antwort, die auf Bestätigung wartet, hat als `text` genau die Zusammenfassung aus `confirmations[].text`
  (Markdown); die App zeigt dann nur die Karte und nicht denselben Text noch einmal.

**ConfirmationRequest** (wie `@zorma/channel-sdk`)
```json
{ "id": "uuid", "text": "Markdown-Zusammenfassung", "approveLabel": "Ausführen", "denyLabel": "Abbrechen", "expiresAt": "…", "alwaysLabel"?: "Immer erlauben" }
```
`alwaysLabel` gibt es nur bei MCP-Tools ohne ausdrückliche Freigabe: Die App zeigt dann einen dritten Button, der
`decision: "always"` sendet (ausführen und das Tool für diese Person künftig ohne Rückfrage erlauben; widerrufen im
Dashboard). Ältere Server senden das Feld nicht – dann gibt es nur die zwei Buttons.

### `POST /messages`
Request: `{ "text": "Wie komme ich ins VPN?", "clientId": "<uuid der App, für Idempotenz/Zuordnung>", "agent"?: "it-support" }`
(`text` 1–20 000 Zeichen; `agent` wählt den Chat, ohne Angabe der des aktuellen Agenten.) Läuft synchron durch `handleInbound` (kann bis ~3 min dauern).
Response 200:
```json
{ "clientId": "…", "userMessage": Message, "replies": [ Message ] }
```
`replies` enthält die neu gespeicherten Antworten (normalerweise eine). Die Aufteilung in mehrere Chat-Blasen
(`OutboundReply.messages`) macht die App **nicht** – sie zeigt pro gespeicherter Antwort eine Blase mit Absätzen.
Bricht die Verbindung ab (App im Hintergrund), läuft der Server weiter; die App holt die Antwort per
`GET /messages?after=…`. Ein erneutes `POST` mit derselben `clientId` liefert (ohne Zeitgrenze) das
gespeicherte Ergebnis statt eines zweiten Laufs (Server merkt sich `client_id` an der Nutzernachricht;
läuft der erste Lauf noch, antwortet er 409 `{ "code": "in_progress" }`).

### `POST /audio` (multipart/form-data)
Felder:
- `file`: Audiodatei. Die App schickt `audio/mp4` (`.m4a`, AAC, mono). Server akzeptiert zusätzlich
  `audio/mpeg`, `audio/wav`, `audio/webm`, `audio/ogg` (`audio_unsupported` sonst).
- `kind`: `"voice"` (Sprachnachricht/gesprochene Anweisung) oder `"recording"` (längere Aufnahme, z. B. Besprechung,
  Diktat, Notiz – der Agent soll sie verarbeiten).
- `clientId`: wie bei `/messages`.
- `agent` (optional): Chat, wie bei `/messages`.
- `durationMs`: Länge laut App (Ganzzahl).
- `note` (optional, nur `recording`): Begleittext der Person, z. B. „Fass das bitte zusammen“.

Ablauf auf dem Server: Datei speichern (`<UPLOAD_DIR>/app-audio/<uuid>.<ext>`), mit dem STT-Modell transkribieren,
Text an `handleInbound` geben:
- `voice`: Der Agent bekommt das Transkript wie eine getippte Nachricht.
- `recording`: Der Agent bekommt
  `[Audioaufnahme, <Dauer mm:ss>, automatisch transkribiert]\n<note, falls vorhanden>\n\nTranskript:\n<transkript>`
  bzw. ohne Notiz zusätzlich die Bitte, die Aufnahme sinnvoll zu verarbeiten (zusammenfassen, Aufgaben erkennen, nachfragen).

Response 200: wie `POST /messages` (`userMessage.audio` gesetzt, `userMessage.audio.transcript` = Rohtranskript).
Leeres Transkript → 422 `{ "code": "empty_transcript", "error": "Ich konnte in der Aufnahme nichts verstehen." }`.

### `POST /transcribe` (multipart/form-data)
Nur Spracherkennung (Diktat ins Eingabefeld), nichts wird gespeichert oder an einen Agenten geschickt.
Felder: `file` (wie oben). Response `{ "text": "…" }`. Nichts erkannt → 200 `{ "text": "" }` (kein Fehler; die App
sagt der Person Bescheid). Sprach-Endpunkt gestört → 502 `speech_failed`.

### `GET /audio/:id`
Liefert die gespeicherte Original-Aufnahme (nur eigene) mit passendem `content-type`. Unterstützt `Range`.

### `GET /messages/:id/speech`
Sprachausgabe (TTS) einer **Assistenten**-Nachricht der eigenen Unterhaltung. Der Server entfernt vorher Markdown
(Links → Linktext, Code-Blöcke → „Codebeispiel“, Quellenmarker weg) und cached das Ergebnis
(`<UPLOAD_DIR>/app-tts/<messageId>-<hash der TTS-Einstellungen>.mp3`). Response: `audio/mpeg`, `Content-Length`,
`Cache-Control: private, max-age=86400`. Lange Texte (> 4000 Zeichen) werden in Abschnitten synthetisiert und
aneinandergehängt.

### `POST /messages/:id/report`
Antwort des Assistenten melden (anstößig, falsch …) – Pflicht für KI-Inhalte bei Google Play. Request
`{ "reason"?: "…" }` (höchstens 1000 Zeichen). Response **204**. Nur Assistenten-Nachrichten der eigenen Unterhaltung,
sonst 404 `not_found`. Eine zweite Meldung derselben Antwort ersetzt den Grund. Der Server speichert eine Kopie von
Antwort und Frage (Tabelle `message_reports`); Admins sehen die Meldungen im Dashboard unter „Sprache & App“
(`GET /api/v1/message-reports`, erledigen per `DELETE /api/v1/message-reports/:id`).

### `POST /confirmations/:id`
Request `{ "decision": "approve" | "deny" | "always" }` (`always` wirkt wie `approve`, wenn die Anfrage kein `alwaysLabel` hatte). Server ruft `decideConfirmation` mit Kanal `app` auf.
Response: `{ "notice": "…", "settled": "approved" | "denied" | "expired" | null, "replies": [ Message ] }`
(die Antwort auf die Entscheidung wird wie oben gespeichert und zurückgegeben).
- Schon entschieden → 200 mit dem ersten Ergebnis (`settled`) und `replies: []`.
- Unbekannte oder fremde Anfrage → 200 `{ "notice": "Diese Anfrage gibt es nicht (mehr).", "settled": null, "replies": [] }`.
- Keine UUID → 404 `not_found`; ungültige `decision` → 400 `bad_request`.

## Serverseitige Einstellungen (Dashboard, nicht in der App)

Neuer Einstellungsabschnitt `speech` (Dashboard › Einstellungen › „Sprache & App“):
```ts
{
  appEnabled: boolean,           // Standard true
  sttModel: string,              // z. B. "whisper-1", "gpt-4o-transcribe"; leer = Spracherkennung aus
  sttLanguage: string,           // ISO-639-1, Standard "de"; leer = automatisch
  ttsModel: string,              // z. B. "tts-1", "gpt-4o-mini-tts"; leer = Sprachausgabe aus
  ttsVoice: string,              // z. B. "alloy"
  ttsSpeed: number,              // 0.5–2, Standard 1
  maxAudioMinutes: number,       // Standard 60
  // optional eigener Endpunkt; leer = KI-Endpunkt aus „KI-Modelle“ (llm.baseUrl/apiKey)
  baseUrl: string, apiKey: string /* geheim */, hostIp: string, ignoreTlsErrors: boolean
}
```
Genutzt werden die OpenAI-kompatiblen Routen `/v1/audio/transcriptions` und `/v1/audio/speech`.

Dashboard › Nutzer: Passwort kann für **alle** Nutzer gesetzt werden („Passwort für App und Dashboard“; nur Admins
kommen ins Dashboard). Pro Nutzer Liste der App-Geräte (`GET /api/v1/users/:id/app-sessions`,
`DELETE /api/v1/users/:id/app-sessions/:sessionId`) mit Gerätename, Plattform, zuletzt aktiv.

## testIDs in der App (für Maestro/Testing Library)

Login: `login-server-url`, `login-username`, `login-password`, `login-submit`, `login-error`.
Chat: `chat-list`, `chat-input`, `chat-send`, `chat-mic`, `chat-record`, `chat-agent-button`,
`message-<id>`, `message-speak-<id>`, `confirmation-approve-<id>`, `confirmation-deny-<id>`, `confirmation-always-<id>`,
`agent-option-<slug>`, `agent-option-default`, `agent-preview-<slug>` (letzte Nachricht), `agent-unread-<slug>`
(neue Antwort in diesem Chat), `chat-unread-elsewhere` (Punkt in der Kopfzeile: neue Antwort in einem anderen Chat).
Nachricht (langes Drücken): `message-actions`, `message-action-copy`, `message-action-report`, `report-reason`,
`report-submit`, `report-cancel`.
KI-Hinweis (einmalig nach dem Login, erneut in den Einstellungen): `ai-notice`, `ai-notice-accept`, `settings-ai-notice`.
Aufnahme: `recorder-start`, `recorder-pause`, `recorder-stop`, `recorder-send`, `recorder-cancel`, `recorder-note` (Notiz erst nach dem
Stoppen, zusammen mit dem Vorhören).
Einstellungen: `settings-button`, `settings-logout`, `settings-autoplay`.
