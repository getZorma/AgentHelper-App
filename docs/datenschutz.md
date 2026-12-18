# Datenschutzerklärung – AgentHelper App

*Stand: Dezember 2026 · [English version below](#privacy-policy--agenthelper-app)*

## 1. Worum es geht

AgentHelper ist eine mobile App (iOS, Android), mit der du dich mit dem **AgentHelper-Server deines Unternehmens** verbindest:
Chat mit KI-Assistenten, Sprachnachrichten, Audioaufnahmen, Diktat und Vorlesen. Die App ist ein reiner **Kanal** zu diesem Server.
Alle KI-Funktionen (Assistenten, Spracherkennung, Sprachausgabe) laufen auf dem Server deines Unternehmens, nicht beim App-Anbieter.

## 2. Wer ist verantwortlich?

**Für die App (Anbieter):**
Zorma – IT-Solutions Robin Wolff · c/o Postflex · Emsdettener Straße 10 #1081 · 48268 Greven · Deutschland · E-Mail: info@it-rwo.eu

**Für die Daten auf dem Server (Nachrichten, Audio, Benutzerkonto):**
das **Unternehmen, das deinen AgentHelper-Server betreibt** (in der Regel dein Arbeitgeber). Es entscheidet, welche Daten verarbeitet werden,
welche KI-Modelle und Dienste es einsetzt, wie lange Daten gespeichert werden und wie Auskunfts- und Löschwünsche bearbeitet werden.
Für Fragen dazu wende dich an die Datenschutz- bzw. IT-Stelle deines Unternehmens. Der App-Anbieter hat auf diese Daten keinen Zugriff.

## 3. Welche Daten verarbeitet die App?

| Daten | Wozu | Wohin | Wo gespeichert |
| --- | --- | --- | --- |
| Server-Adresse, E-Mail-Adresse (Benutzername), Passwort, frei gewählter Servername (z. B. „Arbeit“) | Anmeldung, Wechsel zwischen mehreren Servern | **nur** an den von dir eingegebenen Server (der Servername verlässt das Gerät nicht) | Passwort wird nicht gespeichert. Server-Adresse, Benutzername und Servername liegen lokal auf dem Gerät. |
| Anmelde-Token (Sitzung) | angemeldet bleiben | nur an den jeweiligen Server (als Authentifizierung bei jeder Anfrage) | im sicheren Speicher des Geräts, je hinterlegtem Server ein eigenes Token (iOS Keychain / Android Keystore über SecureStore) |
| Gerätename und Plattform („iOS“/„Android“) | Anzeige deiner Geräte-Sitzungen im Dashboard deines Unternehmens | nur an deinen Server beim Anmelden | – |
| Nachrichten, Antworten, Bestätigungen | Chat | nur an deinen Server | beim Server; auf dem Gerät nur zur Anzeige |
| Gemeldete Antworten (Antwort, deine Frage, optionaler Grund) | Meldung anstößiger oder falscher KI-Antworten | nur an deinen Server; dort sehen sie die Administratoren deines Unternehmens | beim Server |
| Sprachnachrichten, Diktate, Audioaufnahmen und optionale Notiz | Spracherkennung und Verarbeitung durch den Assistenten | nur an deinen Server | beim Server; auf dem Gerät bis zum erfolgreichen Senden bzw. zur Wiedergabe zwischengespeichert |
| Vorgelesene Antworten (Audio) | Vorlesen | werden vom Server geladen | vorübergehend im Zwischenspeicher der App |
| Einstellungen der App (z. B. automatisches Vorlesen, Wiedergabegeschwindigkeit, bestätigter KI-Hinweis) | App-Komfort | verlassen das Gerät nicht | lokal auf dem Gerät |

**Verarbeitung mit KI.** Deine Nachrichten, Sprachnachrichten und Aufnahmen werden auf dem Server deines Unternehmens mit KI verarbeitet
(Sprachmodell, Spracherkennung, Sprachausgabe). Der Server kann sie dafür an KI-Dienste anderer Anbieter weitergeben, die das Unternehmen
eingerichtet hat. Das geschieht außerhalb der App und in der Verantwortung deines Unternehmens; frage dort nach, welche Dienste genutzt werden.
Die App weist dich nach der ersten Anmeldung an einem Server einmal darauf hin; unter *Einstellungen › KI und deine Daten* kannst du den Hinweis
jederzeit erneut lesen.

**Antworten melden.** KI-Antworten können falsch oder unpassend sein. Hältst du eine Antwort gedrückt, kannst du sie melden (optional mit Grund).
Die Meldung geht mit der Antwort und deiner Frage an den Server deines Unternehmens; dort sehen sie die Administratoren.

**Demo-Modus.** Über „Ohne Server ausprobieren“ kannst du die App ohne Server und ohne Konto testen. Im Demo-Modus verlässt nichts
dein Gerät: Antworten, Transkripte und Sprachausgabe sind feste Beispiele, die in der App enthalten sind. Aufnahmen bleiben nur bis zum Beenden
der Demo im Speicher des Geräts.

## 4. Berechtigungen

- **Mikrofon:** nur, wenn du aktiv eine Sprachnachricht, ein Diktat oder eine Aufnahme startest. Die App hört nie im Hintergrund mit.
  Eine längere Aufnahme kann bei gesperrtem Bildschirm weiterlaufen; unter iOS zeigt das System dann die Aufnahmeanzeige,
  unter Android eine laufende Benachrichtigung.
- **Benachrichtigungen (Android 13+):** nur für die Anzeige „Aufnahme läuft“. Die App sendet keine Werbe- oder Push-Nachrichten.
- **Lokales Netzwerk (iOS):** nötig, wenn dein Server im Firmennetz oder lokalen Netzwerk steht.
- Kein Zugriff auf Kontakte, Standort, Fotos, Kamera oder Dateien.

## 5. Verschlüsselung und Server-Adressen

Die App verwendet standardmäßig **HTTPS**. Weil Unternehmen ihren Server oft intern betreiben, kann die Person, die sich anmeldet, auch eine Adresse
mit `http://` eingeben, sofern das Betriebssystem das für das lokale Netz erlaubt. Dann werden Daten **unverschlüsselt** übertragen.
Nutze das nur in einem vertrauenswürdigen Netz oder frage deine IT nach einer HTTPS-Adresse.

## 6. Kein Tracking, keine Weitergabe

- Die App enthält **keine Werbung**, **kein Tracking**, **keine Analyse- oder Absturzberichts-Dienste** und **keine Drittanbieter-SDKs zur Datenerhebung**.
- Der App-Anbieter erhält **keine** Nachrichten, Aufnahmen, Zugangsdaten oder Nutzungsdaten und gibt auch nichts weiter.
- Die App betreibt keinen eigenen Cloud-Dienst. Datenverkehr geht ausschließlich an die Server-Adresse, die du eingibst.
- Die App-Stores (Apple App Store, Google Play) verarbeiten beim Herunterladen eigene Daten nach ihren eigenen Datenschutzbestimmungen;
  darauf hat der App-Anbieter keinen Einfluss.

## 7. Speicherdauer und Löschen

- Die Sitzung gilt 90 Tage ab der letzten Nutzung. Mit **Abmelden** in den Einstellungen wird der Token des jeweiligen Servers auf dem Gerät gelöscht und auf dem Server widerrufen; andere hinterlegte Server bleiben angemeldet.
- Deinstallierst du die App, werden alle lokalen Daten der App vom Gerät entfernt.
- Nachrichten und Aufnahmen auf dem Server löscht bzw. bearbeitet dein Unternehmen nach seinen Regeln (siehe Abschnitt 2).

## 8. Deine Rechte

Du hast – je nach Rechtslage, z. B. nach der DSGVO – das Recht auf Auskunft, Berichtigung, Löschung, Einschränkung der Verarbeitung,
Datenübertragbarkeit und Widerspruch sowie das Recht auf Beschwerde bei einer Datenschutz-Aufsichtsbehörde.
Für Serverdaten richte diese Anliegen an dein Unternehmen (Abschnitt 2). Für Fragen zur App an den Anbieter unter der oben genannten Adresse.

## 9. Änderungen

Wir passen diese Erklärung an, wenn sich die App ändert. Das Datum „Stand“ oben zeigt die letzte Änderung.

---

# Privacy Policy – AgentHelper App

*Last updated: December 2026*

## 1. What this is about

AgentHelper is a mobile app (iOS, Android) that connects you to **your company's AgentHelper server**: chat with AI assistants,
voice messages, audio recordings, dictation and read-aloud. The app is purely a **channel** to that server. All AI features
(assistants, speech recognition, speech output) run on your company's server, not with the app provider.

## 2. Who is responsible?

**For the app (provider):**
Zorma – IT-Solutions Robin Wolff · c/o Postflex · Emsdettener Straße 10 #1081 · 48268 Greven · Germany · email: info@it-rwo.eu

**For data on the server (messages, audio, user account):**
the **company that operates your AgentHelper server** (usually your employer). It decides which data is processed, which AI models and
services it uses, how long data is kept and how access and deletion requests are handled. Please contact your company's data protection
or IT department. The app provider has no access to this data.

## 3. What data does the app process?

| Data | Purpose | Sent to | Stored |
| --- | --- | --- | --- |
| Server address, email address (username), password, server name you choose (e.g. "Work") | Sign-in, switching between several servers | **only** the server you entered (the server name never leaves the device) | The password is not stored. Server address, username and server name are stored locally on the device. |
| Sign-in token (session) | Stay signed in | only the respective server (as authentication with each request) | In the device's secure storage (iOS Keychain / Android Keystore via SecureStore), one token per saved server |
| Device name and platform ("iOS"/"Android") | Show your device sessions in your company's dashboard | only your server, when signing in | – |
| Messages, replies, confirmations | Chat | only your server | On the server; on the device for display only |
| Reported replies (reply, your question, optional reason) | Reporting offensive or wrong AI replies | only your server; visible to your company's administrators | On the server |
| Voice messages, dictation, audio recordings and optional note | Speech recognition and processing by the assistant | only your server | On the server; on the device cached until sent or played back |
| Read-aloud audio | Read-aloud | downloaded from the server | temporarily in the app's cache |
| App settings (e.g. automatic read-aloud, playback speed, acknowledged AI notice) | Convenience | never leave the device | locally on the device |

**Processing with AI.** Your messages, voice messages and recordings are processed with AI on your company's server (language model, speech
recognition, speech output). The server may pass them on to AI services from other providers that your company has set up. This happens outside
the app and under your company's responsibility; ask your company which services are used. The app shows a notice about this once after you first
sign in to a server; you can read it again at any time under *Einstellungen › KI und deine Daten* (Settings › AI and your data).

**Reporting replies.** AI replies can be wrong or inappropriate. Press and hold a reply to report it (optionally with a reason). The report is sent
with the reply and your question to your company's server, where its administrators can see it.

**Demo mode.** With "Ohne Server ausprobieren" (Try without a server) you can try the app without a server or account. In demo mode
nothing leaves your device: replies, transcripts and speech are fixed examples bundled with the app. Recordings stay on the device only until
you end the demo.

## 4. Permissions

- **Microphone:** only when you actively start a voice message, dictation or recording. The app never listens in the background.
  A longer recording may continue while the screen is locked; iOS then shows its recording indicator, Android an ongoing notification.
- **Notifications (Android 13+):** only to show "Recording in progress". The app sends no marketing or push messages.
- **Local network (iOS):** needed if your server is on your company or local network.
- No access to contacts, location, photos, camera or files.

## 5. Encryption and server addresses

The app uses **HTTPS** by default. Because companies often run the server internally, the person signing in can also enter an address
starting with `http://` where the operating system allows it for local networks. Data is then transmitted **unencrypted**.
Use this only on a trusted network, or ask your IT department for an HTTPS address.

## 6. No tracking, no sharing

- The app contains **no advertising**, **no tracking**, **no analytics or crash-reporting services** and **no third-party data-collection SDKs**.
- The app provider receives **no** messages, recordings, credentials or usage data and does not pass anything on.
- The app does not run any cloud service of its own. Traffic goes only to the server address you enter.
- The app stores (Apple App Store, Google Play) process their own data when you download the app under their own privacy policies,
  which the app provider cannot influence.

## 7. Retention and deletion

- A session is valid for 90 days from last use. **Signing out** in the settings deletes the token of that server on the device and revokes it on the server; other saved servers stay signed in.
- Uninstalling the app removes all of the app's local data from the device.
- Messages and recordings on the server are deleted or handled by your company under its own rules (see section 2).

## 8. Your rights

Depending on applicable law (e.g. the GDPR) you have the right of access, rectification, erasure, restriction of processing,
data portability and objection, and the right to lodge a complaint with a supervisory authority.
For server data, direct these requests to your company (section 2). For questions about the app, contact the provider at the address above.

## 9. Changes

We update this policy when the app changes. The "last updated" date above shows the latest change.
