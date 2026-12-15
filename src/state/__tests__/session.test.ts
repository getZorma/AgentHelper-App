import type { LoginResponse } from '@/api/types';

// Audio-Funktionen (Rekorder, Wiedergabe) braucht dieser Test nicht – nur das Aufräumen beim Abmelden.
jest.mock('@/features/audio', () => ({ clearAudioCache: jest.fn() }));

const USER = { id: 'u1', displayName: 'Demo Nutzer', email: 'demo@zorma.test' };
const LOGIN: LoginResponse = { token: 'tok-123', expiresAt: new Date(Date.now() + 90 * 86_400_000).toISOString(), user: USER };

type FetchCall = { url: string; method: string; headers: Record<string, string>; body?: any };
let calls: FetchCall[];
let handler: (call: FetchCall) => { status: number; body?: unknown };

function installFetch() {
  calls = [];
  globalThis.fetch = jest.fn(async (url: any, init: any = {}) => {
    const call: FetchCall = {
      url: String(url),
      method: init.method ?? 'GET',
      headers: init.headers ?? {},
      body: typeof init.body === 'string' ? JSON.parse(init.body) : init.body,
    };
    calls.push(call);
    const { status, body } = handler(call);
    const text = body === undefined ? '' : JSON.stringify(body);
    return { ok: status < 300, status, text: async () => text } as unknown as Response;
  }) as unknown as typeof fetch;
}

/** Frische Modulinstanzen (die Sitzung hält Singletons wie `restoring`). */
function load() {
  jest.resetModules();
  /* eslint-disable @typescript-eslint/no-require-imports */
  const session = require('../session') as typeof import('../session');
  const SecureStore = require('expo-secure-store') as typeof import('expo-secure-store') & { __store: Map<string, string> };
  const AsyncStorage = require('@react-native-async-storage/async-storage').default as typeof import('@react-native-async-storage/async-storage').default;
  const chat = require('@/features/chat/store') as typeof import('@/features/chat/store');
  const audio = require('@/features/audio') as { clearAudioCache: jest.Mock };
  const me = require('../me') as typeof import('../me');
  return { ...session, SecureStore, AsyncStorage, useChatStore: chat.useChatStore, clearAudioCache: audio.clearAudioCache, useMeStore: me.useMeStore };
}

const realFetch = globalThis.fetch;
beforeEach(() => {
  handler = (c) => {
    if (c.url.endsWith('/auth/login')) return { status: 200, body: LOGIN };
    if (c.url.endsWith('/auth/logout')) return { status: 204 };
    return { status: 404, body: { error: 'nein' } };
  };
  installFetch();
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

describe('restore', () => {
  it('ist ohne gespeicherte Sitzung abgemeldet', async () => {
    const { useSession } = load();
    expect(useSession.getState().status).toBe('loading');
    await useSession.getState().restore();
    expect(useSession.getState()).toMatchObject({ status: 'signedOut', token: null, user: null, baseUrl: null });
  });

  it('stellt eine gespeicherte Sitzung her', async () => {
    const { useSession, SecureStore } = load();
    await SecureStore.setItemAsync('agenthelper.session', JSON.stringify({ baseUrl: 'https://x.de', token: 'abc', user: USER }));
    await useSession.getState().restore();
    expect(useSession.getState()).toMatchObject({ status: 'signedIn', token: 'abc', baseUrl: 'https://x.de', user: USER });
  });

  it('verwirft kaputte oder unvollständige Einträge', async () => {
    for (const raw of ['kein json', JSON.stringify({ token: 'x' }), JSON.stringify({ baseUrl: 'a', token: 'b' })]) {
      const { useSession, SecureStore } = load();
      await SecureStore.setItemAsync('agenthelper.session', raw);
      await useSession.getState().restore();
      expect(useSession.getState().status).toBe('signedOut');
    }
  });

  it('ignoriert ein lokal gespeichertes Ablaufdatum – der Server verlängert die Sitzung und meldet sonst 401', async () => {
    const { useSession, SecureStore } = load();
    await SecureStore.setItemAsync(
      'agenthelper.session',
      JSON.stringify({ baseUrl: 'https://x.de', token: 'abc', user: USER, expiresAt: new Date(Date.now() - 1000).toISOString() }),
    );
    await useSession.getState().restore();
    expect(useSession.getState()).toMatchObject({ status: 'signedIn', token: 'abc', signedOutReason: null });
    expect(await SecureStore.getItemAsync('agenthelper.session')).not.toBeNull();
  });

  it('lädt nur einmal, auch bei parallelen Aufrufen', async () => {
    const { useSession, SecureStore } = load();
    await Promise.all([useSession.getState().restore(), useSession.getState().restore()]);
    expect(SecureStore.getItemAsync).toHaveBeenCalledTimes(1);
  });
});

describe('signIn', () => {
  it('normalisiert die URL, sendet Zugangsdaten + Gerät, speichert Token sicher und merkt sich den letzten Login', async () => {
    const { useSession, SecureStore, loadLastLogin } = load();
    await useSession.getState().signIn('  Agenthelper.Firma.de/api/app/v1/ ', '  demo@zorma.test ', 'pw');
    expect(calls[0].url).toBe('https://agenthelper.firma.de/api/app/v1/auth/login');
    expect(calls[0].body).toEqual({ username: 'demo@zorma.test', password: 'pw', deviceName: 'Test-Gerät', platform: 'ios' });
    expect(useSession.getState()).toMatchObject({ status: 'signedIn', token: 'tok-123', baseUrl: 'https://agenthelper.firma.de', user: USER });
    const stored = JSON.parse((await SecureStore.getItemAsync('agenthelper.session'))!);
    expect(stored).toMatchObject({ token: 'tok-123', baseUrl: 'https://agenthelper.firma.de', user: USER });
    expect(await loadLastLogin()).toEqual({ baseUrl: 'https://agenthelper.firma.de', username: 'demo@zorma.test' });
  });

  it('wirft bei falschen Zugangsdaten einen ApiError und bleibt abgemeldet', async () => {
    const { useSession, SecureStore } = load();
    handler = () => ({ status: 401, body: { error: 'Benutzername oder Passwort stimmt nicht.', code: 'invalid_credentials' } });
    await useSession.getState().restore();
    await expect(useSession.getState().signIn('x.de', 'a', 'b')).rejects.toMatchObject({ status: 401, code: 'invalid_credentials' });
    expect(useSession.getState().status).toBe('signedOut');
    expect(await SecureStore.getItemAsync('agenthelper.session')).toBeNull();
  });

  it('übersteht fehlschlagenden sicheren Speicher', async () => {
    const { useSession, SecureStore } = load();
    (SecureStore.setItemAsync as jest.Mock).mockRejectedValueOnce(new Error('keychain'));
    await useSession.getState().signIn('x.de', 'a', 'b');
    expect(useSession.getState().status).toBe('signedIn');
  });
});

describe('signOut', () => {
  it('meldet sofort ab, widerruft das Token auf dem Server, löscht Speicher, Chat, Profil und Audiodateien', async () => {
    const { useSession, SecureStore, useChatStore, clearAudioCache, useMeStore } = load();
    await useSession.getState().signIn('x.de', 'a', 'b');
    useChatStore.getState().mergeMessages('assistent', [
      { id: '1', role: 'user', text: 'Geheim', createdAt: new Date().toISOString(), clientId: 'c1', agent: null, sources: [], audio: null, confirmations: [] },
    ]);
    useMeStore.setState({ me: { user: USER, currentAgent: null, agents: [], features: { speechToText: true, textToSpeech: true, maxAudioSeconds: 60, maxAudioBytes: 1 } } });
    clearAudioCache.mockClear();
    calls.length = 0;
    await useSession.getState().signOut();
    expect(useSession.getState()).toMatchObject({ status: 'signedOut', token: null, user: null, baseUrl: null });
    expect(await SecureStore.getItemAsync('agenthelper.session')).toBeNull();
    expect(useChatStore.getState().chats).toEqual({});
    expect(useMeStore.getState().me).toBeNull();
    expect(clearAudioCache).toHaveBeenCalledTimes(1);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ url: 'https://x.de/api/app/v1/auth/logout', method: 'POST' });
    expect(calls[0].headers.authorization).toBe('Bearer tok-123');
  });

  it('bleibt abgemeldet, wenn der Server nicht erreichbar ist', async () => {
    const { useSession } = load();
    await useSession.getState().signIn('x.de', 'a', 'b');
    globalThis.fetch = jest.fn(async () => {
      throw new TypeError('offline');
    }) as unknown as typeof fetch;
    await expect(useSession.getState().signOut()).resolves.toBeUndefined();
    expect(useSession.getState().status).toBe('signedOut');
  });

  it('ohne Anmeldung ruft es den Server nicht auf', async () => {
    const { useSession } = load();
    await useSession.getState().restore();
    await useSession.getState().signOut();
    expect(calls).toHaveLength(0);
  });
});

describe('getApi / 401', () => {
  it('liefert null ohne Anmeldung und einen Client mit Token danach', async () => {
    const { useSession, getApi } = load();
    await useSession.getState().restore();
    expect(getApi()).toBeNull();
    await useSession.getState().signIn('x.de', 'a', 'b');
    const api = getApi()!;
    expect(api.baseUrl).toBe('https://x.de');
    expect(api.authHeaders()).toEqual({ authorization: 'Bearer tok-123' });
    expect(getApi()).toBe(api); // gecacht
  });

  it('meldet bei 401 lokal ab (ohne /auth/logout), markiert „abgelaufen“ und löscht den Speicher', async () => {
    const { useSession, getApi, SecureStore } = load();
    await useSession.getState().signIn('x.de', 'a', 'b');
    handler = () => ({ status: 401, body: { error: 'Bitte melde dich neu an.', code: 'unauthorized' } });
    calls.length = 0;
    await expect(getApi()!.me()).rejects.toMatchObject({ status: 401 });
    expect(useSession.getState()).toMatchObject({ status: 'signedOut', signedOutReason: 'expired', token: null });
    await new Promise((r) => setTimeout(r, 0));
    expect(await SecureStore.getItemAsync('agenthelper.session')).toBeNull();
    expect(calls.some((c) => c.url.endsWith('/auth/logout'))).toBe(false);
  });

  it('ignoriert ein spätes 401 einer alten Sitzung nach neuem Login', async () => {
    const { useSession, getApi } = load();
    await useSession.getState().signIn('x.de', 'a', 'b');
    const oldApi = getApi()!;
    handler = (c) => (c.url.endsWith('/auth/login') ? { status: 200, body: { ...LOGIN, token: 'neu' } } : { status: 401, body: { error: 'x', code: 'unauthorized' } });
    await useSession.getState().signIn('x.de', 'a', 'b');
    await oldApi.me().catch(() => undefined);
    expect(useSession.getState()).toMatchObject({ status: 'signedIn', token: 'neu' });
  });
});

describe('deviceLabel', () => {
  it('nutzt den Gerätenamen', () => {
    expect(load().deviceLabel()).toBe('Test-Gerät');
  });
});

describe('getApi', () => {
  it('verwirft Antworten, die erst nach dem Abmelden eintreffen', async () => {
    const { useSession, SecureStore, getApi } = load();
    await SecureStore.setItemAsync('agenthelper.session', JSON.stringify({ baseUrl: 'https://x.de', token: 'abc', user: USER }));
    await useSession.getState().restore();
    let release!: () => void;
    handler = () => ({ status: 200, body: { messages: [], hasMore: false } });
    const gate = new Promise<void>((r) => (release = r));
    const original = globalThis.fetch;
    globalThis.fetch = (async (...args: Parameters<typeof fetch>) => {
      await gate;
      return original(...args);
    }) as typeof fetch;
    const pending = getApi()!.listMessages();
    const signingOut = useSession.getState().signOut(); // ruft selbst /auth/logout auf – erst nach dem Freigeben fertig
    release();
    await signingOut;
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
  });
});
