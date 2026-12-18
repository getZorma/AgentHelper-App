/**
 * Erzeugt die Sprachausgabe für die Beispielantworten des Demo-Modus (`src/api/demo/content.ts`) als mp3 in
 * `assets/demo/` und die Zuordnung `src/api/demo/speech.ts`. Nur nach Textänderungen nötig; die Dateien werden
 * eingecheckt.
 *
 *   node tools/generate-demo-speech.ts            (fehlende bzw. geänderte Dateien)
 *   node tools/generate-demo-speech.ts --force    (alle neu)
 *
 * Braucht `uvx` (uv) für edge-tts; Stimme über DEMO_VOICE (Standard de-DE-KatjaNeural).
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Node braucht die Endung .ts, tsc erlaubt sie im Import nicht – daher dynamisch.
const contentPath = '../src/api/demo/content.ts';
const { DEMO_REPLIES } = (await import(contentPath)) as typeof import('../src/api/demo/content');

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const outDir = join(root, 'assets/demo');
const hashFile = join(outDir, 'hashes.json');
const voice = process.env.DEMO_VOICE ?? 'de-DE-KatjaNeural';
const force = process.argv.includes('--force');

mkdirSync(outDir, { recursive: true });
const hashes: Record<string, string> = existsSync(hashFile) ? JSON.parse(readFileSync(hashFile, 'utf8')) : {};

for (const [key, reply] of Object.entries(DEMO_REPLIES)) {
  const file = join(outDir, `${key}.mp3`);
  const hash = createHash('sha256').update(`${voice}\n${reply.speech}`).digest('hex').slice(0, 16);
  if (!force && existsSync(file) && hashes[key] === hash) continue;
  console.log(`→ ${key}`);
  execFileSync('uvx', ['edge-tts', '--voice', voice, '--text', reply.speech, '--write-media', file], { stdio: 'inherit' });
  hashes[key] = hash;
}

writeFileSync(hashFile, JSON.stringify(hashes, null, 2) + '\n');

const keys = Object.keys(DEMO_REPLIES);
const lines = keys.map((k) => `  ${k}: require('@/assets/demo/${k}.mp3'),`);
writeFileSync(
  join(root, 'src/api/demo/speech.ts'),
  `// Erzeugt von tools/generate-demo-speech.ts – nicht von Hand bearbeiten.\nimport type { DemoReplyKey } from './content';\n\n` +
    `/** Sprachausgabe der Beispielantworten (Asset-Module für expo-audio). */\nexport const DEMO_SPEECH: Record<DemoReplyKey, number> = {\n${lines.join('\n')}\n};\n`,
);
console.log(`${keys.length} Antworten, Dateien in assets/demo/`);
