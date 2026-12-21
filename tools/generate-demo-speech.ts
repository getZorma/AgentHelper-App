/**
 * Erzeugt die Sprachausgabe für die Beispielantworten des Demo-Modus (`src/api/demo/content.ts`) als mp3 in
 * `assets/demo/` und die Zuordnung `src/api/demo/speech.ts`. Nur nach Textänderungen nötig; die Dateien werden
 * eingecheckt.
 *
 *   node tools/generate-demo-speech.ts            (fehlende bzw. geänderte Dateien)
 *   node tools/generate-demo-speech.ts --force    (alle neu)
 *
 * Braucht `uvx` (uv) für edge-tts; Stimmen über DEMO_VOICE_DE (Standard de-DE-KatjaNeural) und DEMO_VOICE_EN
 * (Standard en-US-AvaNeural). Deutsch landet in `assets/demo/`, Englisch in `assets/demo/en/`.
 */
import { execFileSync } from 'node:child_process';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { fileURLToPath } from 'node:url';

// Node braucht die Endung .ts, tsc erlaubt sie im Import nicht – daher dynamisch.
const contentPath = '../src/api/demo/content.ts';
const { DEMO_REPLIES, DEMO_LANGUAGES } = (await import(contentPath)) as typeof import('../src/api/demo/content');
type DemoLanguage = (typeof DEMO_LANGUAGES)[number];

const root = join(dirname(fileURLToPath(import.meta.url)), '..');
const VOICES: Record<DemoLanguage, string> = {
  de: process.env.DEMO_VOICE_DE ?? process.env.DEMO_VOICE ?? 'de-DE-KatjaNeural',
  en: process.env.DEMO_VOICE_EN ?? 'en-US-AvaNeural',
};
/** Deutsch liegt (wie bisher) direkt in assets/demo/, weitere Sprachen in einem Unterordner. */
const DIRS: Record<DemoLanguage, string> = { de: 'assets/demo', en: 'assets/demo/en' };
const force = process.argv.includes('--force');

for (const lang of DEMO_LANGUAGES) {
  const outDir = join(root, DIRS[lang]);
  const hashFile = join(outDir, 'hashes.json');
  const voice = VOICES[lang];
  mkdirSync(outDir, { recursive: true });
  const hashes: Record<string, string> = existsSync(hashFile) ? JSON.parse(readFileSync(hashFile, 'utf8')) : {};

  for (const [key, reply] of Object.entries(DEMO_REPLIES[lang])) {
    const file = join(outDir, `${key}.mp3`);
    const hash = createHash('sha256').update(`${voice}\n${reply.speech}`).digest('hex').slice(0, 16);
    if (!force && existsSync(file) && hashes[key] === hash) continue;
    console.log(`→ ${lang}/${key}`);
    execFileSync('uvx', ['edge-tts', '--voice', voice, '--text', reply.speech, '--write-media', file], { stdio: 'inherit' });
    hashes[key] = hash;
  }

  writeFileSync(hashFile, JSON.stringify(hashes, null, 2) + '\n');
}

const keys = Object.keys(DEMO_REPLIES.de);
const block = (lang: DemoLanguage) =>
  `  ${lang}: {\n${keys.map((k) => `    ${k}: require('@/${DIRS[lang]}/${k}.mp3'),`).join('\n')}\n  },`;
writeFileSync(
  join(root, 'src/api/demo/speech.ts'),
  `// Erzeugt von tools/generate-demo-speech.ts – nicht von Hand bearbeiten.\nimport type { DemoLanguage, DemoReplyKey } from './content';\n\n` +
    `/** Sprachausgabe der Beispielantworten je Sprache (Asset-Module für expo-audio). */\n` +
    `export const DEMO_SPEECH: Record<DemoLanguage, Record<DemoReplyKey, number>> = {\n${DEMO_LANGUAGES.map(block).join('\n')}\n};\n`,
);
console.log(`${keys.length} Antworten × ${DEMO_LANGUAGES.length} Sprachen, Dateien in ${Object.values(DIRS).join(', ')}`);
