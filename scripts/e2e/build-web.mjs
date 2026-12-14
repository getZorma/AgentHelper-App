// Baut den statischen Web-Export für die E2E-Tests (Standard: /tmp/ah-web-e2e).
// E2E_SKIP_BUILD=1 überspringt den Build, wenn das Verzeichnis schon einen Export enthält.
import { spawnSync } from 'node:child_process';
import { existsSync } from 'node:fs';

const out = process.env.E2E_WEB_DIR ?? '/tmp/ah-web-e2e';

if (process.env.E2E_SKIP_BUILD === '1' && existsSync(`${out}/index.html`)) {
  console.log(`build-web: überspringe Build (${out} vorhanden)`);
  process.exit(0);
}

console.log(`build-web: expo export -p web → ${out}`);
const r = spawnSync('npx', ['expo', 'export', '-p', 'web', '--output-dir', out], {
  stdio: 'inherit',
  env: { ...process.env, CI: '1', EXPO_NO_TELEMETRY: '1' },
});
process.exit(r.status ?? 1);
