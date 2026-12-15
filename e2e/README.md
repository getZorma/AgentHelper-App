# E2E-Tests

| Ebene | Ordner | Läuft | Befehl |
| --- | --- | --- | --- |
| Web (Playwright, Chromium) | `e2e/*.spec.ts` | lokal + CI (jeder PR/Push) | `npm run e2e:web` |
| Android/iOS (Maestro) | `.maestro/*.yaml` | Emulator/Simulator, CI nachts + manuell | siehe unten |

## Web

`npm run e2e:web` baut den statischen Web-Export (`expo export -p web` → `/tmp/ah-web-e2e`), startet den Mock-Server
(`:8794`, setzt sich vor jedem Test per `POST /__mock/reset` zurück) und einen statischen Server (`:8095`) und führt die
Tests aus. Schneller Wiederholungslauf ohne Neubau: `npm run e2e:web:fast` (oder `E2E_SKIP_BUILD=1`).
Berichte/Traces/Videos bei Fehlern: `e2e/.results`, `e2e/.report` (nicht eingecheckt).
Umgebung: `E2E_MOCK_PORT`, `E2E_WEB_PORT`, `E2E_WEB_DIR`, `E2E_MOCK_DELAY_MS`.

Audio im Browser: Chromium startet mit `--use-fake-device-for-media-stream` und `--use-fake-ui-for-media-stream`
(Testton statt Mikrofon, kein Berechtigungsdialog). Das Transkript liefert der Mock (`MOCK_TRANSCRIPT`).

## Maestro (Android / iOS)

```bash
curl -fsSL "https://get.maestro.mobile.dev" | bash      # Java 17+ nötig
PORT=8794 node tools/mock-server.ts &                   # Mock auf dem Host
# Android-Emulator (App installiert, Release- oder Debug-Build):
maestro test .maestro -e SERVER_URL=http://10.0.2.2:8794
# iOS-Simulator:
maestro test .maestro -e SERVER_URL=http://localhost:8794
```

Optional `-e USERNAME=… -e PASSWORD=…` (Standard: Demo-Nutzer des Mocks). Jeder Flow beginnt mit
`subflows/launch-fresh.yaml` (Mock-Reset + `launchApp` mit leerem Zustand). Der Android-Test-Build braucht
`usesCleartextTraffic` (Klartext-HTTP zum Mock) – in CI patcht der Workflow das Manifest nach `expo prebuild`.
