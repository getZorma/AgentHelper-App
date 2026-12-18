# Builds und Store-Releases

AgentHelper wird ohne EAS gebaut: **GitHub Actions** erzeugt die nativen Projekte per `npx expo prebuild`
(CNG – `ios/` und `android/` sind nie eingecheckt), **fastlane** signiert und lädt hoch.

| Workflow | Auslöser | Was passiert |
|---|---|---|
| [`ci.yml`](../.github/workflows/ci.yml) | jeder Push, jeder Pull Request | Typecheck, Lint, Tests, `expo export` (web/android/ios), Android-Release-APK (Debug-Signatur) als Artefakt, iOS-Simulator-Build ohne Signatur (+ `.app` als Artefakt) |
| [`release.yml`](../.github/workflows/release.yml) | Tag `vX.Y.Z` oder manuell | signiertes AAB → Google Play (Track wählbar), signiertes IPA → TestFlight, optional Store-Texte |

Lanes ([`fastlane/Fastfile`](../fastlane/Fastfile)): `android build|release|metadata`, `ios build|release|metadata`.

> **Releases nie selbstständig taggen.** Ein Tag `v…` löst sofort Store-Uploads aus – nur auf ausdrückliche
> Anweisung setzen (siehe [Release-Ablauf](#release-ablauf)).

Stand der Fakten: Dezember 2026. Store-Regeln ändern sich – bei Abweichungen gelten die verlinkten Originalquellen.

---

## Test-Builds aus der CI

Jeder CI-Lauf hängt zwei Artefakte an (Actions → Lauf → *Artifacts*, 7–14 Tage aufbewahrt):

- **`agenthelper-android-apk`** – Release-APK mit Debug-Signatur für arm64-Geräte und x86_64-Emulatoren.
  Auf dem Android-Gerät installieren (Installation aus unbekannten Quellen erlauben). Weil alle CI-APKs mit
  demselben Debug-Schlüssel signiert sind, lassen sie sich übereinander installieren.
  Store-Builds sind anders signiert – vor dem Wechsel auf die Store-Version die Test-App deinstallieren.
- **`agenthelper-ios-simulator-app`** – `.app` für den iOS-Simulator (`xcrun simctl install booted AgentHelper.app`).

Dauer (Dezember 2026): Checks/Bundles je 2–4 Min., Android ≈ 15 Min., iOS auf `macos-26-intel` ≈ 55 Min.
(auf arm64 deutlich schneller, siehe `MACOS_RUNNER`).

---

## Einmalige Einrichtung

### 1. Apple (iOS → TestFlight)

1. **Apple Developer Program** beitreten: <https://developer.apple.com/programs/enroll/>
   (Jahresgebühr; als Organisation mit D-U-N-S-Nummer, damit „Zorma“ als Anbieter im Store steht).
2. **Team-ID** notieren: <https://developer.apple.com/account> → *Membership details* → *Team ID* (10 Zeichen).
3. **Bundle-ID registrieren**: *Certificates, Identifiers & Profiles* → *Identifiers* → **+** → *App IDs* → *App* →
   Beschreibung „AgentHelper“, **Explicit** `com.zorma.agenthelper`. Zusätzliche Capabilities sind nicht nötig
   (Hintergrund-Audio ist ein Background Mode und braucht keine Freigabe im Portal).
4. **Mindestens ein Gerät registrieren** (*Devices* → **+**, UDID des eigenen iPhones). Xcode legt beim
   Archivieren mit automatischer Signatur ggf. ein Entwicklungsprofil an, und das geht nur mit einem Gerät
   (siehe [Fehlerbehebung](#ios)).
5. **App in App Store Connect anlegen** (geht nicht per API): <https://appstoreconnect.apple.com/apps> → **+** →
   *Neue App* → Plattform iOS, Name **AgentHelper** (muss im Store eindeutig sein – falls vergeben, z. B.
   „AgentHelper by Zorma“; der Name unter dem App-Symbol bleibt „AgentHelper“), Primärsprache Deutsch,
   Bundle-ID `com.zorma.agenthelper`, SKU z. B. `agenthelper-ios`.
6. **App-Store-Connect-API-Key** (Team-Key) erzeugen: *Benutzer und Zugriff* → *Integrationen* →
   *App Store Connect API* → *Team-Schlüssel*. (Beim ersten Mal muss der Account Holder den API-Zugang
   beantragen.) **Rolle: Admin.**
   - Warum Admin: Die Pipeline signiert ohne gepflegte Zertifikate – Xcode holt bzw. erzeugt das
     *cloud-verwaltete* Distributionszertifikat und die Profile selbst (`-allowProvisioningUpdates` mit
     API-Key-Anmeldung). Laut [Apples Rollentabelle](https://developer.apple.com/support/roles/) dürfen nur
     Account Holder und Admin cloud-verwaltete Zertifikate erzeugen bzw. Profile anlegen; *App Manager* reicht
     für TestFlight-Uploads, aber nicht für die Signatur.
   - `.p8` herunterladen (geht **nur einmal**), **Key-ID** und **Issuer-ID** (oben auf der Seite) notieren.
7. Secrets setzen (siehe [Tabelle](#github-secrets)): `APP_STORE_CONNECT_API_KEY_ID`,
   `APP_STORE_CONNECT_API_ISSUER_ID`, `APP_STORE_CONNECT_API_KEY_P8` (kompletter Dateiinhalt inkl.
   `-----BEGIN PRIVATE KEY-----`), `APPLE_TEAM_ID`.

   ```bash
   gh secret set APP_STORE_CONNECT_API_KEY_P8 -R getZorma/AgentHelper-App --env release < AuthKey_XXXXXXXXXX.p8
   ```

**Fallback, falls die Cloud-Signatur scheitert:** [fastlane match](https://docs.fastlane.tools/actions/match/)
(Zertifikat + Profil verschlüsselt in einem privaten Git-Repo). Das braucht ein weiteres Repo und drei weitere
Secrets und muss jährlich erneuert werden – deshalb ist es nicht der Standard.

**Apple-Vorgaben, die die Pipeline erfüllt:** Uploads seit 28.04.2026 nur mit Xcode 26 / iOS-26-SDK
([Upcoming requirements](https://developer.apple.com/news/upcoming-requirements/)); Expo SDK 58 braucht
Xcode ≥ 26.4. Die Workflows verwenden fest **Xcode 26.6** auf `macos-26-intel`
([Runner-Image](https://github.com/actions/runner-images/blob/main/images/macos/macos-26-Readme.md)) – die
arm64-Runner (`macos-26`) bekamen im Dezember 2026 wegen Kapazitätsengpässen oft keine Maschine. Umschalten per
Repository-Variable `MACOS_RUNNER=macos-26` (schneller, sobald wieder verfügbar). `macos-15` hat höchstens Xcode 26.3
und reicht für SDK 58 nicht.
Exportverschlüsselung: `ITSAppUsesNonExemptEncryption = false` steht in `app.config.ts`.

### 2. Google Play (Android)

1. **Entwicklerkonto** anlegen: <https://play.google.com/console/signup> (einmalig 25 USD,
   [Anleitung](https://support.google.com/googleplay/android-developer/answer/6112435)).
   - **Organisationskonto empfohlen** (für Zorma): braucht eine D-U-N-S-Nummer und Identitätsprüfung der Organisation,
     dafür **keine** Testpflicht vor der Veröffentlichung.
   - **Privates Konto**: Identitätsprüfung mit Ausweis, Nachweis eines Android-Geräts über die Play-Console-App
     und – für Konten, die nach dem 13.11.2023 angelegt wurden – **Pflicht zum geschlossenen Test: mindestens
     12 Tester, 14 Tage ununterbrochen**, bevor der Produktionszugang beantragt werden kann
     ([Regeln](https://support.google.com/googleplay/android-developer/answer/14151465)).
   - Android-Entwicklerverifizierung: Apps in Google Play werden automatisch registriert
     ([Übersicht](https://developer.android.com/developer-verification)); für Store-Releases ist nichts extra zu tun.
2. **App anlegen**: *Alle Apps* → *App erstellen* → Name „AgentHelper“, Standardsprache Deutsch, App, kostenlos,
   Erklärungen bestätigen. Der Paketname wird mit dem ersten Upload festgelegt (`com.zorma.agenthelper`).
3. **App-Inhalte** ausfüllen (*Richtlinie → App-Inhalte*): Datenschutzerklärung, Datensicherheit, Zielgruppe,
   Inhaltseinstufung, Werbe-ID (nein), **App-Zugriff** (Anleitung: „Ohne Server ausprobieren“ – eingebauter Demo-Modus, siehe `store-listing.md` Abschnitt 6) und die
   Erklärung zum **Foreground-Service „Mikrofon“** (Aufnahme im Hintergrund). Zielplattform: Expo SDK 58 nutzt
   targetSdk 36 – das erfüllt die aktuelle Vorgabe (Android 16 / API 36,
   [Target-API-Regeln](https://support.google.com/googleplay/android-developer/answer/11926878)).
4. **Upload-Schlüssel** erzeugen (Rechner mit JDK, z. B. 17):

   ```bash
   scripts/create-android-upload-key.sh                     # legt ~/agenthelper-upload-key/ an
   # oder gleich die vier GitHub-Secrets setzen (gh angemeldet):
   SET_GITHUB_SECRETS=1 scripts/create-android-upload-key.sh
   ```

   Keystore und Passwort sicher aufbewahren (Passwortmanager). Geht der Upload-Schlüssel verloren, kann er in der
   Play Console zurückgesetzt werden – der eigentliche App-Signaturschlüssel liegt bei Google
   ([Play App Signing](https://developer.android.com/studio/publish/app-signing)).
5. **Erstes AAB von Hand hochladen** (die Play-API kennt die App erst nach dem ersten Upload):
   1. GitHub → *Actions* → *Release* → *Run workflow*: `platform = android`, **`android_upload` aus**.
      Dafür reichen die vier `ANDROID_UPLOAD_*`-Secrets.
   2. Artefakt `agenthelper-android-<version>-<build>` herunterladen und entpacken (`.aab`).
   3. Play Console → *Testen und veröffentlichen → Interner Test* → *Neuen Release erstellen* →
      **Play App Signing**: Standard (Google erzeugt den App-Signaturschlüssel) übernehmen → AAB hochladen →
      Release speichern und für interne Tester freigeben.
6. **Service-Account** für Uploads ([fastlane-Anleitung](https://docs.fastlane.tools/getting-started/android/setup/)):
   1. Play Console → *Einstellungen → Entwicklerkonto → Kontodetails*: verknüpftes Google-Cloud-Projekt notieren
      (oder ein eigenes Projekt anlegen).
   2. Google Cloud → *APIs & Dienste* → **Google Play Android Developer API** aktivieren.
   3. *IAM → Dienstkonten* → *Dienstkonto erstellen* (z. B. `agenthelper-release`), ohne Rollen → **Fertig**.
      Dann *Schlüssel* → *Schlüssel hinzufügen* → JSON → herunterladen.
   4. Play Console → *Nutzer und Berechtigungen* → *Neue Nutzer einladen* → E-Mail des Dienstkontos →
      App-Berechtigungen für AgentHelper: *Releases in Testtracks veröffentlichen*, *Testtracks verwalten*,
      *Release in der Produktion …* (wenn auch Produktion aus der CI kommen soll) und *Store-Eintrag bearbeiten*
      (für Store-Texte). Alternativ „Administrator“ (von fastlane empfohlen, aber mehr als nötig).
   5. Secret `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` = kompletter Inhalt der JSON-Datei:
      `gh secret set GOOGLE_PLAY_SERVICE_ACCOUNT_JSON -R getZorma/AgentHelper-App --env release < key.json`
   6. Optional lokal prüfen: `bundle exec fastlane run validate_play_store_json_key json_key:key.json`
7. **Release-Status**: Solange die App noch nie veröffentlicht wurde, nimmt Google Play nur Releases mit Status
   `draft` an (Standard der Pipeline). Freigeben dann in der Play Console. Nach der ersten Veröffentlichung kann die
   Repository-Variable `ANDROID_RELEASE_STATUS=completed` gesetzt werden (bzw. beim manuellen Start `completed` wählen).

### 3. GitHub-Secrets

Alle Secrets gehören in die **Umgebung `release`** (*Settings → Environments → release → Environment secrets*,
per CLI `gh secret set NAME --env release -R getZorma/AgentHelper-App`), nicht zu den Repository-Secrets. Nur die
Jobs des Release-Workflows laufen in dieser Umgebung; CI und Pull Requests sehen die Secrets nie. Nichts davon gehört in Dateien.

**Schutz der Secrets** (das Repo ist öffentlich):
- Der Release-Workflow bricht ab, wenn der Tag bzw. der gestartete Stand nicht in `main` enthalten ist.
- Empfohlen: unter *Settings → Rules → Rulesets* eine Tag-Regel für `v*` anlegen, die das Erstellen nur Admins erlaubt –
  sonst könnte jemand mit Schreibrechten einen Tag auf einen eigenen Stand mit geändertem Workflow setzen.
- Optional: unter *Environments → release* „Required reviewers“ eintragen; dann wartet jeder Release-Lauf auf eine
  Freigabe per Klick (weniger automatisch, dafür ein zweites Paar Augen vor jedem Store-Upload).

| Secret | Pflicht für | Herkunft |
|---|---|---|
| `ANDROID_UPLOAD_KEYSTORE_BASE64` | Android | `scripts/create-android-upload-key.sh` → `upload-keystore.jks.base64` |
| `ANDROID_UPLOAD_KEYSTORE_PASSWORD` | Android | dasselbe Skript → `password.txt` |
| `ANDROID_UPLOAD_KEY_ALIAS` | Android | `upload` (vom Skript) |
| `ANDROID_UPLOAD_KEY_PASSWORD` | Android | wie Keystore-Passwort (PKCS12) |
| `GOOGLE_PLAY_SERVICE_ACCOUNT_JSON` | Android-Upload | JSON-Schlüssel des Service-Accounts (Schritt 2.6) |
| `APP_STORE_CONNECT_API_KEY_ID` | iOS | App Store Connect → Integrationen → Key-ID |
| `APP_STORE_CONNECT_API_ISSUER_ID` | iOS | gleiche Seite, „Issuer-ID“ |
| `APP_STORE_CONNECT_API_KEY_P8` | iOS | Inhalt der heruntergeladenen `AuthKey_<KeyID>.p8` |
| `APPLE_TEAM_ID` | iOS | developer.apple.com → Membership details |
| `APP_REVIEW_DEMO_USER` | optional (iOS-Store-Texte) | Demo-Zugang für die App-Prüfung |
| `APP_REVIEW_DEMO_PASSWORD` | optional (iOS-Store-Texte) | dito – gehört nicht ins öffentliche Repo |
| `APP_REVIEW_NOTES` | optional (iOS-Store-Texte) | Prüfhinweise (ersetzt `review_information/notes.txt`; Standard: Anleitung für den Demo-Modus) |

Fehlt ein Pflicht-Secret, bricht der Job **Vorbereitung** sofort ab und listet die fehlenden Namen auf
(Annotation + Job-Zusammenfassung) – es wird nichts gebaut.

**Repository-Variablen** (*… → Variables*, alle optional):

| Variable | Standard | Wirkung |
|---|---|---|
| `RELEASE_PLATFORMS` | `both` | Plattformen bei Tag-Releases (`android`, `ios`, `both`) – z. B. `android`, solange Apple noch nicht eingerichtet ist |
| `ANDROID_TRACK` | `internal` | Track bei Tag-Releases (`internal`, `alpha`, `beta`, `production`) |
| `ANDROID_RELEASE_STATUS` | `draft` | `completed`, sobald die App veröffentlicht ist |
| `UPLOAD_METADATA` | – | `true` = Store-Texte bei Tag-Releases mit hochladen |
| `BUILD_NUMBER_OFFSET` | `0` | wird zur Build-Nummer addiert (siehe unten) |
| `MACOS_RUNNER` | `macos-26-intel` | Runner für iOS-Jobs (CI und Release), z. B. `macos-26` (arm64) |
| `IOS_ALLOW_ARBITRARY_LOADS` | – | `1` = `NSAllowsArbitraryLoads` im iOS-Build (siehe `app.config.ts`) |

---

## Release-Ablauf

**Version** = Tag ohne `v` (`v1.2.0` → `1.2.0`); beim manuellen Start die Eingabe `version`, sonst `version` aus
`package.json`. Format immer `X.Y.Z`.
**Build-Nummer** (iOS `CFBundleVersion`, Android `versionCode`) = `BUILD_NUMBER_OFFSET + Laufnummer × 10 + Versuch`.
Sie steigt mit jedem Release-Lauf und auch beim *Re-run* eines Laufs. Beides reicht die Pipeline über
`APP_VERSION` / `APP_BUILD_NUMBER` an `app.config.ts` weiter; fastlane prüft nach dem Prebuild, dass sie im
nativen Projekt angekommen sind.

### Per Tag (nur auf ausdrückliche Anweisung)

```bash
git switch main && git pull
git tag v1.0.0
git push origin v1.0.0
```

→ Android in den Track `ANDROID_TRACK` (Standard `internal`, Status `draft`), iOS zu TestFlight.

### Manuell

GitHub → *Actions* → *Release* → *Run workflow* (Branch oder Tag wählen):

| Eingabe | Werte |
|---|---|
| `platform` | `both`, `android`, `ios` |
| `android_track` | `internal` (Standard), `alpha`, `beta`, `production` |
| `android_release_status` | `draft` (Standard), `completed` |
| `android_upload` | aus = nur signiertes AAB als Artefakt |
| `upload_metadata` | Store-Texte aus `fastlane/metadata` mit hochladen |
| `version` | leer = Tag bzw. `package.json` |

Nach dem Lauf:

- **Android**: Play Console → Track → Release prüfen und (bei `draft`) freigeben.
- **iOS**: Die Verarbeitung in App Store Connect dauert einige Minuten. Interne Tester bekommen den Build automatisch,
  externe Tester brauchen eine Gruppe und beim ersten Build die Beta-App-Prüfung.

### Öffentliche Beta (TestFlight, externe Tester)

GitHub → *Actions* → *TestFlight-Beta* → *Run workflow* mit `version` (z. B. `1.2.0`), optional `build_number`
(leer = neuester Build der Version) und `group` (leer = die vorhandene externe Gruppe mit öffentlichem Link). Der Workflow
([`testflight-beta.yml`](../.github/workflows/testflight-beta.yml), Lane `ios beta`) baut nichts, sondern

1. wartet, bis der von `release.yml` hochgeladene Build verarbeitet ist,
2. sucht die externe Gruppe (angegeben oder die eine mit öffentlichem Link),
3. setzt „Was testen?“ aus `fastlane/metadata/testflight/<sprache>/whats_new.txt`, Beschreibung, Feedback-Adresse und
   Prüfhinweise (`review_information/notes.txt` bzw. Secret `APP_REVIEW_NOTES`; Demo-Zugang nicht nötig – Demo-Modus),
4. weist den Build der Gruppe zu und reicht ihn zur Beta-App-Prüfung ein.

Den öffentlichen Link zeigt die Zusammenfassung des Laufs; er funktioniert, sobald Apple den Build freigegeben hat.
Kontakt für die Prüfung: Secrets `APP_REVIEW_CONTACT_FIRST_NAME`, `…_LAST_NAME`, `…_EMAIL`, `…_PHONE` (Umgebung `release`);
fehlen sie, gilt der in App Store Connect hinterlegte Kontakt.

### Store-Texte

`fastlane/metadata/<sprache>/…` (App Store, deliver) und `fastlane/metadata/android/<sprache>/…` (Google Play, supply).
Hochladen mit `upload_metadata` bzw. einzeln per `bundle exec fastlane ios metadata` / `android metadata`.
Platzhalter der Form `<…>` werden erkannt und brechen den Upload ab. Den Demo-Zugang für die App-Prüfung
nicht ins Repo schreiben, sondern über die Secrets `APP_REVIEW_*` setzen.

### Lokal (optional)

Ruby ≥ 3.3 (siehe `.ruby-version`), dann:

```bash
bundle install
export APP_VERSION=1.0.0 APP_BUILD_NUMBER=1
export ANDROID_KEYSTORE_PATH=~/agenthelper-upload-key/upload-keystore.jks \
       ANDROID_KEYSTORE_PASSWORD=… ANDROID_KEY_ALIAS=upload ANDROID_KEY_PASSWORD=…
bundle exec fastlane android build          # → build/android/AgentHelper-1.0.0-1.aab
```

Für iOS (macOS mit Xcode ≥ 26.4): `ASC_KEY_ID`, `ASC_ISSUER_ID`, `ASC_KEY_PATH` (Pfad zur `.p8`), `APPLE_TEAM_ID`
setzen, dann `bundle exec fastlane ios build`. Achtung: `prebuild --clean` erzeugt `ios/` bzw. `android/` neu.

---

## Fehlerbehebung

### Allgemein

| Meldung | Ursache / Lösung |
|---|---|
| `Secret fehlt (…)` im Job *Vorbereitung* | Secret aus der [Tabelle](#github-secrets) setzen. Nur eine Plattform eingerichtet → `platform` wählen bzw. Variable `RELEASE_PLATFORMS`. |
| `Ungültige Version` | Tag/Eingabe muss `X.Y.Z` sein (`v1.2.0`, nicht `v1.2`). |
| `Das erzeugte …-Projekt hat … erwartet …` | `app.config.ts` übernimmt `APP_VERSION`/`APP_BUILD_NUMBER` nicht (mehr). |
| `Store-Metadaten enthalten noch Platzhalter` | Platzhalter `<…>` in `fastlane/metadata` ersetzen oder per `APP_REVIEW_*` setzen. |
| Build-Nummer schon vergeben (`version code … has already been used` / `bundle version must be higher`) | Es wurde von Hand ein höherer Build hochgeladen → `BUILD_NUMBER_OFFSET` so setzen, dass die nächste Nummer darüber liegt. |
| `invalid byte sequence in UTF-8` (lokal) | `export LANG=en_US.UTF-8 LC_ALL=en_US.UTF-8` |

### Android

| Meldung | Ursache / Lösung |
|---|---|
| `Package not found: com.zorma.agenthelper` / `applicationNotFound` | Erstes AAB noch nicht von Hand hochgeladen (Schritt 2.5) oder Service-Account hat keinen Zugriff auf die App. |
| `The caller does not have permission` | Berechtigungen des Service-Accounts in *Nutzer und Berechtigungen* prüfen; neue Berechtigungen brauchen manchmal etwas, bis sie greifen. |
| `Only releases with status draft may be created on draft app` | App noch nie veröffentlicht → `android_release_status = draft`. |
| `The Android App Bundle was signed with the wrong key` | Falscher Upload-Keystore in den Secrets. SHA-256 mit Play Console → *App-Signatur* vergleichen; bei Verlust Upload-Schlüssel zurücksetzen lassen. |
| Schlüsselerstellung für Dienstkonten deaktiviert (`iam.disableServiceAccountKeyCreation`) | Organisationsrichtlinie in Google Cloud für das Projekt lockern – oder auf Workload Identity Federation umstellen (siehe fastlane-Anleitung). |
| `Das AAB ist mit dem Debug-Schlüssel signiert` | Die Signatur-Properties kamen nicht an – Gradle-Ausgabe prüfen (Keystore-Pfad, Alias). |

### iOS

| Meldung | Ursache / Lösung |
|---|---|
| `Cloud signing permission error` / `No profiles for 'com.zorma.agenthelper' were found` | API-Key hat nicht die Rolle **Admin**, oder die Bundle-ID ist nicht registriert (Schritt 1.3). |
| `Your team has no devices from which to generate a provisioning profile` | Ein Gerät registrieren (Schritt 1.4). |
| `No App Store Connect access for …` / App nicht gefunden beim Upload | App in App Store Connect anlegen (Schritt 1.5). |
| `Xcode_26.6.app` nicht gefunden | Runner-Image hat die Version entfernt → `DEVELOPER_DIR` in `ci.yml` und `release.yml` auf eine vorhandene Version ≥ 26.4 setzen ([Liste](https://github.com/actions/runner-images/blob/main/images/macos/macos-26-Readme.md)). |
| `xcodebuild -showBuildSettings timed out after 4 retries` | Der Runner war zu langsam für fastlanes Zeitlimit. `release.yml` setzt es per `FASTLANE_XCODEBUILD_SETTINGS_TIMEOUT` auf 60 s (verdoppelt sich je Versuch); reicht das nicht, den Wert erhöhen. Der Job lässt sich gefahrlos neu starten – bis dahin wurde nichts hochgeladen. |
| iOS-Job startet nicht: `The job was not acquired by Runner … capacity constraints` | Kein macOS-Runner frei → später erneut starten oder `MACOS_RUNNER` auf ein anderes Label mit Xcode ≥ 26.4 setzen. |
| Upload abgelehnt wegen SDK-Version | Apple verlangt ein neueres Xcode/SDK ([Upcoming requirements](https://developer.apple.com/news/upcoming-requirements/)) → Runner/Xcode anheben (z. B. Label `xcode-27`) und prüfen, ob die Expo-Version das unterstützt. |
| `Your account already has an Apple Development signing certificate for this machine, but its private key is not installed` | Tritt auf, wenn Xcode selbst ein Entwicklungszertifikat anlegen will (alle Runner eines Images gelten als dieselbe Maschine). Die Pipeline legt deshalb pro Lauf ein eigenes an (`get_certificates`) und widerruft es am Ende wieder. Kommt die Meldung trotzdem: unter *Certificates* alte „Created via API“-Entwicklungszertifikate prüfen, die zu keinem anderen Projekt gehören. |
| `Entwicklungszertifikat … konnte nicht widerrufen werden` | Nur eine Warnung, der Release läuft weiter. Das Zertifikat unter *Certificates* von Hand widerrufen (Name „Created via API“, Typ Development, Datum des Laufs). |
| Logs | Im Job-Log des Schritts „fastlane ios release“ (das Artefakt enthält nur das IPA, keine Logs). |

---

## Wartung

- **fastlane/CocoaPods aktualisieren**: `bundle update fastlane cocoapods` und `Gemfile.lock` einchecken
  (fastlane 2.243 braucht Ruby ≥ 3.3; `.ruby-version` = 3.4).
- **Actions** sind auf Hauptversionen gepinnt (`actions/checkout@v7` usw.).
- **Node** in den Workflows: 26 (`NODE_VERSION`), wie lokal.
- **Xcode**: siehe oben; bei einem Expo-SDK-Wechsel die Mindestversion in den
  [Expo-Docs](https://docs.expo.dev/versions/latest/) prüfen.
