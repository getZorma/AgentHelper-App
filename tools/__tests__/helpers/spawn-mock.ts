/// <reference types="node" />
/**
 * Startet tools/mock-server.ts als eigenen Prozess (Node führt TypeScript nativ aus) auf einem freien Port.
 * Wird von den Mock-Tests und den Integrationstests des API-Clients genutzt.
 */
import { spawn } from 'node:child_process';
import type { ChildProcess } from 'node:child_process';
import path from 'node:path';

export type MockProcess = { url: string; baseUrl: string; port: number; stop(): Promise<void> };

export async function spawnMock(env: Record<string, string> = {}): Promise<MockProcess> {
  const script = path.resolve(__dirname, '../../mock-server.ts');
  const child: ChildProcess = spawn(process.execPath, ['--disable-warning=MODULE_TYPELESS_PACKAGE_JSON', script], {
    env: { ...process.env, PORT: '0', MOCK_DELAY_MS: '0', MOCK_PUSH_SECONDS: '0', ...env },
    stdio: ['ignore', 'pipe', 'pipe'],
  });

  const url = await new Promise<string>((resolve, reject) => {
    let out = '';
    let err = '';
    const timer = setTimeout(() => reject(new Error(`Mock-Server startete nicht in 10 s.\n${out}\n${err}`)), 10_000);
    child.stdout!.on('data', (chunk: Buffer) => {
      out += chunk.toString();
      const m = /läuft auf (http:\/\/localhost:\d+)/.exec(out);
      if (m) {
        clearTimeout(timer);
        resolve(m[1]);
      }
    });
    child.stderr!.on('data', (chunk: Buffer) => {
      err += chunk.toString();
    });
    child.once('exit', (code) => {
      clearTimeout(timer);
      reject(new Error(`Mock-Server beendet (Code ${code}).\n${out}\n${err}`));
    });
  });

  return {
    url,
    baseUrl: url,
    port: Number(new URL(url).port),
    stop: () =>
      new Promise<void>((resolve) => {
        if (child.exitCode !== null) return resolve();
        child.once('exit', () => resolve());
        child.kill('SIGTERM');
      }),
  };
}
