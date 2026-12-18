# Store-Eintrag: Angaben, Antworten und Review-Hinweise

Stand der Store-Regeln: Dezember 2026 (geprüft gegen die Apple- und Google-Hilfeseiten, siehe Links). Platzhalter `<…>` sind offen.
Texte liegen unter `fastlane/metadata/` (iOS: `de-DE`, `en-US`; Android: `android/de-DE`, `android/en-US`).

## 1. Basisdaten

| Feld | Wert |
| --- | --- |
| Name | AgentHelper (iOS) / AgentHelper by Zorma (Play) |
| Bundle-ID / Paketname | `com.zorma.agenthelper` |
| Kategorie | iOS primär **Business**, sekundär **Productivity**; Play: **Produktivität** (Auswahl in der Play Console, nicht in fastlane) |
| Sprachen | Deutsch (Standard), Englisch |
| Preis | kostenlos, keine In-App-Käufe, keine Werbung |
| Datenschutz-URL | `https://getzorma.github.io/AgentHelper-App/datenschutz` (**Platzhalter** – Seite aus `docs/datenschutz.md` veröffentlichen) |
| Support-URL | `https://github.com/getZorma/AgentHelper-App/issues` (**Platzhalter**) |
| Marketing-URL (iOS) | `https://github.com/getZorma/AgenticSupport` (**Platzhalter**, optional) |
| Kontakt Play (E-Mail, Pflicht) | `<support-email>` |
| Copyright | `2026 Zorma` (`fastlane/metadata/copyright.txt`, ggf. Firmenname ergänzen) |

## 2. Altersfreigabe / Inhaltsfreigabe

Die App ist ein Chat-Kanal zu einem KI-Assistenten im Unternehmen. Die App selbst enthält keine Inhalte.

**Apple (Altersfreigabe-Fragebogen)** – alle Inhaltsfragen „Keine“/„Nein“: keine Gewalt, kein sexueller Inhalt, kein Glücksspiel, keine Medizin-/Gesundheitsinhalte,
keine Horror-Themen, keine Alkohol-/Tabak-/Drogeninhalte. Zu klären: Frage nach **Chatfunktion bzw. nutzergenerierten Inhalten / uneingeschränktem Web-Zugriff**.
Die App ist ein Chat nur mit dem eigenen Firmenserver (keine Nutzer-zu-Nutzer-Kommunikation, kein offenes Web) → „Nein“. Erwartetes Ergebnis: **4+**
(bzw. nach neuer Skala die niedrigste Stufe; ggf. durch KI-generierte Antworten höher eingestuft – Fragebogen aktuell prüfen).
**Verteilung:** Die App ist öffentlich (nicht „Custom App“), weil jedes Unternehmen ihr eigener Server-Betreiber ist.

**Google Play (IARC-Fragebogen)** – Kategorie „Dienstprogramm, Produktivität, Kommunikation oder andere“. Antworten:
keine Gewalt, keine sexuellen Inhalte, keine Schimpfwörter, keine Drogen, kein Glücksspiel, **Nutzer können nicht miteinander interagieren**
(Chat nur mit dem Server/den Assistenten des eigenen Unternehmens), kein Standort-Teilen, keine digitalen Käufe.
Zielgruppe: **18+** (Arbeits-/Business-App, nicht für Kinder; „Designed for Families“ **nein**).
Werbung: **nein**. Regierungs-/Finanz-/Gesundheits-App: **nein**.

## 3. Google Play – „Datensicherheit“

Hintergrund (Google-Definition): *Erheben* = Daten verlassen das Gerät; *Weitergeben* = Übermittlung an Dritte. Die App sendet Daten ausschließlich an den
vom Nutzer eingegebenen Server (betrieben vom Unternehmen des Nutzers). Der Anbieter Zorma erhält nichts. Weil das Verlassen des Geräts
zählt, deklarieren wir vorsichtig als **erhoben**, aber **nicht weitergegeben** (Übermittlung auf ausdrückliche Nutzeraktion an den selbst gewählten Server).

| Frage | Antwort |
| --- | --- |
| Erhebt oder teilt die App Nutzerdaten? | Ja (erhoben) |
| Teilt die App Daten mit Dritten? | Nein |
| Alle Daten bei der Übertragung verschlüsselt? | **Ja** (HTTPS ist Standard). *Offen/zu entscheiden:* Die App erlaubt auf Wunsch `http://`-Adressen im Firmennetz; Google erlaubt „Ja“ nur, wenn die Verschlüsselung für **alle** übertragenen Daten gilt. Konservative Alternative: „Nein“. Empfehlung: „Ja“, solange `http` nur eine ausdrückliche Nutzerentscheidung für lokale Server bleibt – mit Datenschutzbehörde/Rechtsberatung gegenprüfen. |
| Können Nutzer die Löschung beantragen? | Ja – über das Unternehmen, das den Server betreibt (Datenschutzerklärung, Abschnitt 2/7). Die App legt keine Konten an. Konto-Löschungs-URL: nicht erforderlich (keine Registrierung in der App). |
| Sicherheitspraktiken: unabhängige Sicherheitsprüfung | nein |

Datentypen (jeweils **erhoben, nicht weitergegeben, nicht optional**, Zweck: **App-Funktionen**; keine Nutzung für Werbung, Analyse, Personalisierung):

| Kategorie → Datentyp | Hinweis |
| --- | --- |
| Persönliche Informationen → **E-Mail-Adresse** | Benutzername bei der Anmeldung |
| Nachrichten → **Sonstige In-App-Nachrichten** | Chat mit den Assistenten |
| Audio → **Sprach- oder Tonaufnahmen** | Sprachnachrichten, Diktat, Aufnahmen |
| Audio → **Sonstige Audiodateien** | nur falls Google Aufnahmen nicht als Sprachaufnahmen einordnet |
| App-Informationen und -Leistung | **keine** (keine Absturzberichte, keine Diagnose) |
| Geräte-/sonstige IDs | **keine** (Gerätename wird beim Login an den Server gesendet und dort zur Sitzungsanzeige genutzt; kein Werbe-ID, kein Geräte-Fingerprint – Gerätename ggf. unter „Sonstige Daten“ aufführen, falls Google-Review das verlangt) |
| Standort, Kontakte, Fotos, Dateien, Kalender, Gesundheit, Finanzen, Web-Verlauf | **keine** |

### Weitere Play-Console-Erklärungen (App-Inhalte)

- **Foreground-Service-Typ `microphone`** (Android 14+, `FOREGROUND_SERVICE_MICROPHONE`): Beschreibung: „Der Nutzer startet in der App eine längere Audioaufnahme
  (z. B. Besprechung). Die Aufnahme läuft über einen Vordergrunddienst weiter, wenn der Bildschirm gesperrt wird oder die App im Hintergrund ist, und
  zeigt dazu eine Benachrichtigung.“ Auswirkung bei Unterbrechung: „Die Aufnahme bricht ab, Teile der Besprechung gehen verloren.“
  Anwendungsfall: „Background Audio Access / Sprachaufnahme“. **Ein Demo-Video ist Pflicht** (zeigt: Nutzer startet Aufnahme, Sperrbildschirm, Benachrichtigung, Stopp) – **offen, aufzunehmen**.
- Der Medien-Foreground-Service (`mediaPlayback`) ist bewusst **nicht** aktiviert (`enableBackgroundPlayback: false`) → keine zweite Erklärung nötig.
- **Berechtigungen**: `RECORD_AUDIO`, `POST_NOTIFICATIONS`, `FOREGROUND_SERVICE(_MICROPHONE)`, `MODIFY_AUDIO_SETTINGS`, `VIBRATE`, `INTERNET`. Keine Speicher-, Standort- oder Kontakt-Berechtigungen.
- **Klartext-Traffic** (`usesCleartextTraffic=true`): keine Play-Deklaration nötig; Begründung wie ATS (Abschnitt 4).
- **KI-generierte Inhalte (Play-Richtlinie [„AI-Generated Content“](https://support.google.com/googleplay/android-developer/answer/13985936), geprüft Dezember 2026)**:
  Apps mit generativer KI „must contain in-app user reporting or flagging features“, mit denen Nutzer anstößige Inhalte melden können, **ohne die App zu verlassen**;
  die Meldungen sollen in Filterung und Moderation einfließen. **Umgesetzt:** Antwort gedrückt halten → „Antwort melden“ (optional mit Grund) →
  `POST /api/app/v1/messages/:id/report`. Die Meldung landet beim Betreiber des Servers im Dashboard unter *Sprache & App › Gemeldete Antworten* (mit Antwort und Frage),
  der Anweisungen und Wissen der Agenten anpasst. Im Play-Fragebogen „Generative KI“ angeben: Inhalte werden vom Unternehmensserver erzeugt, Meldung in der App vorhanden.
- **Zugriff auf die App**: Die App funktioniert nur mit einem Server; Play verlangt dafür eine Anleitung für das Review (App-Zugriff → „Ohne Server ausprobieren“, eingebauter Demo-Modus, siehe Abschnitt 6).

## 4. Apple – „App-Datenschutz“ (Privacy Nutrition Label)

Apple: Daten gelten als „erhoben“, wenn sie **an den Entwickler oder Dritte** übertragen werden. Der Anbieter Zorma empfängt nichts; der vom Unternehmen betriebene Server
ist weder Zorma noch ein von Zorma beauftragter Dritter. Die App enthält keine Dritt-SDKs, die Daten erheben.

Empfehlung (an Antwort-Assistent in App Store Connect): **„Daten werden nicht erhoben“** – mit der Begründung, dass Nachrichten, Audio und Zugangsdaten ausschließlich an den
vom Nutzer eingegebenen, firmeneigenen Server gesendet werden und weder der Entwickler noch Dritte darauf zugreifen. Dazu passen im Privacy Manifest
`NSPrivacyTracking = false`, `NSPrivacyTrackingDomains = []`, `NSPrivacyCollectedDataTypes = []`.

*Fallback, falls App Review das anders sieht:* Kontaktinfo → E-Mail-Adresse; Nutzerinhalte → Audiodaten, Sonstige Nutzerinhalte (Nachrichten); jeweils **App-Funktionalität**,
**mit der Identität verknüpft: ja**, **Tracking: nein**.

**Tracking (ATT):** nein; kein `NSUserTrackingUsageDescription`. **Privacy Manifest** der App (`app.config.ts` → `privacyManifests`):
Required-Reason-APIs `UserDefaults` (CA92.1, AsyncStorage), `FileTimestamp` (C617.1, expo-file-system), `SystemBootTime` (35F9.1, React Native), `DiskSpace` (E174.1).
Bei Warnungen (ITMS-91053) nach dem Upload Kategorie/Grund ergänzen.

**Apple 5.1.2(i) – Weitergabe an KI von Dritten:** Die Richtlinie verlangt, dass offengelegt wird und Zustimmung eingeholt wird, wenn personenbezogene Daten an Dritt-KI gehen.
Die App selbst sendet nichts an Dritt-KI; der **Server des Unternehmens** entscheidet, welche Modelle er nutzt. Im Review-Hinweis klarstellen (siehe `notes.txt`) und in der Datenschutzerklärung
darauf hinweisen (Abschnitt 3, ist enthalten). **Umgesetzt:** einmaliger Hinweis nach dem ersten Login (pro Server) „Deine Daten und die KI“: Nachrichten und Aufnahmen gehen an den
Server des Unternehmens und werden dort mit KI verarbeitet, ggf. über KI-Dienste anderer Anbieter; erst nach „Verstanden“ ist der Chat bedienbar. Jederzeit erneut unter
*Einstellungen › KI und deine Daten*. Im Review-Hinweis erwähnen.

## 5. Begründung für App Transport Security (Review)

**Konfiguration (Standard-Build):**
```
NSAppTransportSecurity
  NSAllowsLocalNetworking = YES        (Adressen im lokalen Netz: IP-Adressen, *.local, einteilige Hostnamen)
NSLocalNetworkUsageDescription          (DE/EN, begründet die Systemabfrage „Lokales Netzwerk“)
```
`NSAllowsArbitraryLoads` ist **aus**. Alles außerhalb des lokalen Netzes läuft über HTTPS (Standard der App; die App ergänzt `https://`, wenn keine Adresse angegeben wird).

**Warum nicht `NSAllowsArbitraryLoads`:** Es würde jede unverschlüsselte Verbindung erlauben und wird im Review hinterfragt. Wir nutzen es nur, wenn Kunden ihren Server unter einem vollqualifizierten
internen Namen **ohne TLS** betreiben (z. B. `http://agenthelper.firma.intern`) – das deckt `NSAllowsLocalNetworking` nicht ab.
Dafür gibt es einen Schalter: Beim Bauen `IOS_ALLOW_ARBITRARY_LOADS=1` setzen (siehe `app.config.ts`).

**Textvorschlag für die Frage in App Store Connect / Review-Notiz, falls `NSAllowsArbitraryLoads` aktiviert wird:**
> AgentHelper is a client for a company's self-hosted AgentHelper server. The user enters the server address themselves. Servers run on company-internal networks under internal host names,
> often without a public TLS certificate. The app uses HTTPS by default and only connects to the single server address the user entered. It does not load web content, ads or third-party
> domains. Because the host names are not known at build time, we cannot list them as ATS exceptions (`NSExceptionDomains`).

**Entscheidung offen (für den Nutzer):** Standard-Build ohne `ARBITRARY_LOADS` einreichen (empfohlen, risikoärmer; `http` nur im lokalen Netz) oder mit. Android: `usesCleartextTraffic=true`
(über `expo-build-properties`), da Android 9+ Klartext sonst für alle Adressen blockiert; Play verlangt dafür keine Begründung.

## 6. Hinweise für das App-Review (Demo-Modus)

Die App braucht im Alltag einen AgentHelper-Server, den das Unternehmen selbst betreibt. Zorma bietet keinen öffentlichen
Server an. Apple (Richtlinie 2.1) und Google („App-Zugriff“) verlangen für die Prüfung aber entweder einen Demo-Zugang
**oder einen vollwertigen Demo-Modus**. Deshalb hat die App einen **eingebauten Demo-Modus**:

- Einstieg: Login-Bildschirm → **„Ohne Server ausprobieren“** (`login-demo`). Kein Konto, kein Server, kein Netz.
- Drei Beispiel-Agenten der erfundenen „Musterfirma“ (Assistent, IT-Support mit Bestätigung, Protokoll für Aufnahmen),
  feste Beispielantworten mit Quellen, Diktat/Sprachnachricht/Aufnahme mit festen Beispiel-Transkripten.
- Vorlesen mit mitgelieferten Sprachdateien (`assets/demo/*.mp3`, erzeugt mit `node tools/generate-demo-speech.ts`).
- Eine Leiste im Chat kennzeichnet die Demo; Einstellungen → „Demo beenden“ führt zurück zum Login.
- Code: `src/api/demo/` (ein `ApiClient`, der nur im Speicher arbeitet), Sitzung über `useSession.startDemo()`.

Für die Prüfung:

1. **App Store Connect → TestFlight → Testinformationen** (Beta-App-Review) bzw. **App-Prüfung** beim Release:
   „Anmeldung erforderlich“ **aus**, Hinweise = Text aus `fastlane/metadata/review_information/notes.txt`.
2. **Play Console → App-Inhalte → App-Zugriff**: „Alle oder einige Funktionen sind eingeschränkt“ → Anleitung ohne
   Zugangsdaten: „Auf dem Anmeldebildschirm ‚Ohne Server ausprobieren‘ antippen“.
3. Kontaktperson fürs Review (Name, Telefon, E-Mail) in `fastlane/metadata/review_information/`.
4. Demo-Video (Play, Foreground-Service) – Abschnitt 3.

Ein eigener Demo-Server ist damit nicht nötig. Wer trotzdem einen angeben will, kann über die Secrets
`APP_REVIEW_DEMO_USER`, `APP_REVIEW_DEMO_PASSWORD` und `APP_REVIEW_NOTES` Zugangsdaten mitgeben.

## 7. Export-Compliance (Verschlüsselung)

- iOS: `ITSAppUsesNonExemptEncryption = false` (gesetzt). Die App nutzt nur die vom Betriebssystem bereitgestellte Verschlüsselung (HTTPS/TLS via URLSession, Keychain) zur Authentifizierung und Übertragung –
  **keine** eigene oder nicht standardisierte Kryptografie. Das fällt unter die Ausnahme (nur systemeigene Verschlüsselung); keine Jahresberichte oder Dokumente zu Frankreich nötig.
  Die Frage nach Verschlüsselung in App Store Connect wird dadurch automatisch beantwortet.
  Falls später eigene Krypto-Bibliotheken dazukommen, neu bewerten.
- Android: keine Angabe nötig; Play fragt nicht danach (Exportvorgaben der US-Regeln trägt der Anbieter selbst; Ergebnis wie iOS).

## 8. Screenshot-Plan

Gleiche Inhalte für Deutsch und Englisch (Demo-Modus der App oder Mock-Server `npm run mock-server`; Hell-Modus, optional ein Dunkel-Screenshot). Keine echten Namen/Firmendaten; Statusleiste sauber (9:41, volle Akku-/Empfangsanzeige).

| # | Screen | Zeigt | Kurzer Titel (DE / EN) |
| --- | --- | --- | --- |
| 1 | Chat mit Antwort und Quellen | Frage zu VPN, Antwort mit Quellenliste | „Frag deinen Assistenten“ / “Ask your assistant” |
| 2 | Chat mit Sprachnachricht | Mikrofon gedrückt, Sprachblase mit Transkript | „Sprich statt zu tippen“ / “Speak instead of typing” |
| 3 | Aufnahme-Bildschirm | laufende Aufnahme (Zeit, Pause, Notiz) | „Besprechungen aufnehmen“ / “Record meetings” |
| 4 | Agentenwahl | Liste der freigeschalteten Assistenten | „Der richtige Assistent“ / “The right assistant” |
| 5 | Bestätigung | Karte „Ausführen / Abbrechen“ | „Du entscheidest“ / “You decide” |
| 6 | Vorlesen / Einstellungen | Vorlese-Button an Antwort, Einstellungen | „Lass dir vorlesen“ / “Have it read aloud” |
| 7 | Anmeldung (optional) | Server-Adresse, E-Mail, Passwort | „Verbinde dich mit deinem Server“ / “Connect to your server” |

**Größen (Stand der Hilfeseiten):**

- **iPhone (Pflicht)**: mindestens ein Satz für 6,1-Zoll mit Dynamic Island: **1179 × 2556** oder 1206 × 2622 px (Hochformat); 1–10 Bilder, PNG/JPEG **ohne Alphakanal**.
  Empfehlung: 1206 × 2622 (iPhone 17/16 Pro); App Store Connect skaliert für kleinere Geräte.
- **iPad (Pflicht, weil `supportsTablet: true`)**: mindestens ein Satz für 13 Zoll: **2064 × 2752** oder 2048 × 2732 px, 1–10 Bilder. Alternativ `supportsTablet: false` setzen, wenn kein iPad-Support gewünscht ist.
- **Google Play Telefon**: 2–8 Screenshots, 9:16 Hochformat, je Seite 320–3840 px, PNG/JPEG ≤ 8 MB; Empfehlung **1080 × 1920** oder 1080 × 2400.
- **Google Play Tablet (7"/10")**: mindestens 4 Screenshots für Tablet/Chromebook (Pflicht, wenn die App als tablet-tauglich angeboten wird), 1080–7680 px, 16:9/9:16.
- **Play-Grafiken**: App-Symbol 512 × 512 PNG (`assets/images/icon.png` auf 512 skalieren), **Feature-Grafik 1024 × 500** (Indigo-Fläche + Symbol + Claim).
- fastlane-Ablage: `fastlane/metadata/<locale>/` bzw. `fastlane/screenshots/<locale>/` (iOS `deliver`) und `fastlane/metadata/android/<locale>/images/phoneScreenshots/` (`supply`). PNGs in `fastlane/screenshots/` sind per `.gitignore` ausgeschlossen.

Quellen: [Apple Screenshot-Spezifikationen](https://developer.apple.com/help/app-store-connect/reference/app-information/screenshot-specifications),
[Play-Vorschaumedien](https://support.google.com/googleplay/android-developer/answer/9866151), [Play Datensicherheit](https://support.google.com/googleplay/android-developer/answer/10787469),
[Play Foreground-Service-Deklaration](https://support.google.com/googleplay/android-developer/answer/13392821), [App Review Guidelines](https://developer.apple.com/app-store/review/guidelines/).

## 9. Offene Punkte (Zusammenfassung)

- Anschrift/Kontakt Anbieter (Datenschutzerklärung, Play-Kontakt), Support-E-Mail.
- URLs bestätigen: Datenschutz, Support, Marketing (Repo `getZorma/AgentHelper-App` / GitHub-Pages müssen existieren).
- Review-Kontaktperson + Play-Demo-Video (Prüfzugang: eingebauter Demo-Modus, Abschnitt 6).
- Entscheidung ATS: Standard (nur lokales Netz für `http`) oder `IOS_ALLOW_ARBITRARY_LOADS=1`.
- Play-Datensicherheit: Antwort „verschlüsselt bei Übertragung“ trotz optionalem `http`.
- ~~Play-Richtlinie Generative KI: Melde-Funktion für KI-Inhalte~~ – umgesetzt (Abschnitt 3).
- ~~Apple 5.1.2(i): Hinweis/Zustimmung zur KI-Weitergabe durch den Firmenserver~~ – umgesetzt (Abschnitt 4).
- Screenshots erzeugen (iPhone, iPad, Play Telefon + Tablet) und Play-Feature-Grafik.
