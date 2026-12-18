import type { User } from '@/api/types';

jest.mock('@/features/audio/reset', () => ({ clearAudioCache: jest.fn() }));

const USER: User = { id: 'u1', displayName: 'Demo Nutzer', email: 'demo@zorma.test' };
const info = (serverVersion: string) => ({ product: 'AgentHelper', apiVersion: 1, serverVersion, appEnabled: true, features: {} });

/** Je Server (Host) die Antwort auf `GET /info`; ein Promise hält die Antwort zurück. */
let servers: Record<string, unknown>;
let infoCalls: string[];

function load() {
  jest.resetModules();
  /* eslint-disable @typescript-eslint/no-require-imports */
  const session = require('../session') as typeof import('../session');
  const compat = require('../serverCompat') as typeof import('../serverCompat');
  const SecureStore = require('expo-secure-store') as { __store: Map<string, string> };
  /* eslint-enable @typescript-eslint/no-require-imports */
  SecureStore.__store.clear();
  return { ...session, ...compat };
}

const realFetch = globalThis.fetch;
beforeEach(() => {
  servers = {};
  infoCalls = [];
  let n = 0;
  globalThis.fetch = jest.fn(async (input: any) => {
    const url = String(input);
    const host = /^https:\/\/([^/]+)/.exec(url)?.[1] ?? '';
    let body: unknown = { error: 'nein' };
    let status = 404;
    if (url.endsWith('/auth/login')) [status, body] = [200, { token: `tok-${++n}`, expiresAt: new Date(Date.now() + 1e9).toISOString(), user: USER }];
    else if (url.endsWith('/auth/logout')) [status, body] = [204, undefined];
    else if (url.endsWith('/info')) {
      infoCalls.push(host);
      [status, body] = [200, await servers[host]];
    }
    const text = body === undefined ? '' : JSON.stringify(body);
    return { ok: status < 300, status, text: async () => text } as unknown as Response;
  }) as unknown as typeof fetch;
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

const settle = async () => {
  for (let i = 0; i < 10; i++) await new Promise((r) => setTimeout(r, 0));
};

describe('Server-Prüfung je Konto', () => {
  it('prüft nach der Anmeldung und sperrt bei zu altem Server', async () => {
    const m = load();
    servers['alt.de'] = info('0.1.0');
    await m.useSession.getState().signIn('alt.de', 'a', 'b');
    await settle();
    expect(infoCalls).toEqual(['alt.de']);
    expect(m.useServerCompat.getState()).toMatchObject({ problem: { kind: 'serverTooOld', serverVersion: '0.1.0' }, checking: false });
  });

  it('Kontowechsel: Ergebnis des vorigen Servers verwerfen und den neuen prüfen', async () => {
    const m = load();
    servers['alt.de'] = info('0.1.0');
    servers['neu.de'] = info('99.0.0');
    await m.useSession.getState().signIn('alt.de', 'a', 'b');
    await settle();
    expect(m.useServerCompat.getState().problem).not.toBeNull();
    await m.useSession.getState().signIn('neu.de', 'a', 'b');
    expect(m.useServerCompat.getState().problem).toBeNull(); // sofort, nicht erst mit der Antwort
    await settle();
    expect(infoCalls).toEqual(['alt.de', 'neu.de']);
    expect(m.useServerCompat.getState()).toMatchObject({ problem: null, checking: false });

    const [alt] = m.useSession.getState().accounts;
    await m.useSession.getState().switchAccount(alt.id);
    await settle();
    expect(infoCalls).toEqual(['alt.de', 'neu.de', 'alt.de']);
    expect(m.useServerCompat.getState().problem).toMatchObject({ kind: 'serverTooOld' });
  });

  it('eine späte Antwort des vorigen Servers sperrt das neue Konto nicht – und hält dessen Prüfung nicht auf', async () => {
    const m = load();
    let release!: (v: unknown) => void;
    servers['alt.de'] = new Promise((r) => (release = r));
    servers['neu.de'] = info('99.0.0');
    await m.useSession.getState().signIn('alt.de', 'a', 'b');
    await settle();
    expect(m.useServerCompat.getState().checking).toBe(true);
    await m.useSession.getState().signIn('neu.de', 'a', 'b');
    await settle();
    expect(infoCalls).toEqual(['alt.de', 'neu.de']);
    expect(m.useServerCompat.getState()).toMatchObject({ problem: null, checking: false });
    release(info('0.1.0'));
    await settle();
    expect(m.useServerCompat.getState()).toMatchObject({ problem: null, checking: false });
  });

  it('die Demo hat keinen Server; Wechsel zurück prüft wieder, Abmelden hebt die Sperre auf', async () => {
    const m = load();
    servers['alt.de'] = info('0.1.0');
    await m.useSession.getState().signIn('alt.de', 'a', 'b');
    await settle();
    await m.useSession.getState().startDemo();
    await settle();
    expect(m.useServerCompat.getState().problem).toBeNull();
    expect(infoCalls).toEqual(['alt.de']); // die Demo hat keinen Server
    const [alt] = m.useSession.getState().accounts;
    await m.useSession.getState().switchAccount(alt.id);
    await settle();
    expect(m.useServerCompat.getState().problem).not.toBeNull();
    await m.useSession.getState().signOut(alt.id);
    await m.useSession.getState().signOut();
    expect(m.useServerCompat.getState().problem).toBeNull();
  });
});
