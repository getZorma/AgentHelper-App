#!/usr/bin/env bash
# Läuft INNERHALB des Emulators (reactivecircus/android-emulator-runner): APK installieren, Mock-Server starten,
# Maestro-Flows ausführen. Ergebnisse (JUnit, Screenshots, Logcat) landen in $E2E_ARTIFACTS.
set -uo pipefail

APK="${APK:?APK-Pfad fehlt}"
PORT="${E2E_MOCK_PORT:-8794}"
OUT="${E2E_ARTIFACTS:-e2e-artifacts}"
mkdir -p "$OUT"

adb install -r "$APK"

PORT="$PORT" MOCK_DELAY_MS=300 node tools/mock-server.ts >"$OUT/mock-server.log" 2>&1 &
MOCK_PID=$!
trap 'kill $MOCK_PID 2>/dev/null || true' EXIT
for _ in $(seq 1 30); do
  curl -fsS "http://127.0.0.1:$PORT/__mock/health" >/dev/null 2>&1 && break
  sleep 1
done

adb logcat -c || true
adb shell screenrecord --time-limit 180 /sdcard/e2e-1.mp4 >/dev/null 2>&1 &

maestro test .maestro \
  -e SERVER_URL="http://10.0.2.2:$PORT" \
  -e USERNAME="demo@zorma.test" \
  -e PASSWORD="demo-passwort" \
  --format=JUNIT --output="$OUT/maestro-junit.xml" \
  --test-output-dir="$OUT/maestro" \
  --debug-output="$OUT/maestro-debug" \
  --no-ansi
status=$?

sleep 2
adb pull /sdcard/e2e-1.mp4 "$OUT/screenrecord-1.mp4" >/dev/null 2>&1 || true
adb logcat -d -v time >"$OUT/logcat.txt" 2>&1 || true
exit $status
