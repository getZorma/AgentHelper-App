import type { Me, Message, User } from '@/api/types';

// Audio-Funktionen (Rekorder, Wiedergabe) braucht dieser Test nicht – nur das Aufräumen beim Abmelden.
jest.mock('@/features/audio/reset', () => ({ clearAudioCache: jest.fn() }));

const USER: User = { id: 'u1', displayName: 'Demo Nutzer', email: 'demo@zorma.test' };
const OTHER: User = { id: 'u2', displayName: 'Zweite Person', email: 'zwei@zorma.test' };
const EXPIRES = new Date(Date.now() + 90 * 86_400_000).toISOString();

type FetchCall = { url: string; method: string; headers: Record<string, string>; body?: any };
let calls: FetchCall[];
let handler: (call: FetchCall) => { status: number; body?: unknown };
let logins: number;

/** Jede Anmeldung bekommt ein eigenes Token (`tok-1`, `tok-2` …); Benutzername `zwei` ist eine andere Person. */
function defaultHandler(c: FetchCall): { status: number; body?: unknown } {
  if (c.url.endsWith('/auth/login')) {
    return { status: 200, body: { token: `tok-${++logins}`, expiresAt: EXPIRES, user: c.body?.username === 'zwei' ? OTHER : USER } };
  }
  if (c.url.endsWith('/auth/logout')) return { status: 204 };
  return { status: 404, body: { error: 'nein' } };
}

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

/** Frische Modulinstanzen (die Sitzung hält Singletons wie `restoring`) – und damit auch ein leerer Speicher. */
function load() {
  jest.resetModules();
  /* eslint-disable @typescript-eslint/no-require-imports */
  const session = require('../session') as typeof import('../session');
  const SecureStore = require('expo-secure-store') as typeof import('expo-secure-store') & { __store: Map<string, string> };
  const AsyncStorage = require('@react-native-async-storage/async-storage').default as typeof import('@react-native-async-storage/async-storage').default;
  const chat = require('@/features/chat/store') as typeof import('@/features/chat/store');
  const audio = require('@/features/audio/reset') as { clearAudioCache: jest.Mock };
  const me = require('../me') as typeof import('../me');
  const prefs = require('../preferences') as typeof import('../preferences');
  /* eslint-enable @typescript-eslint/no-require-imports */
  const stored = (key: string) => {
    const raw = SecureStore.__store.get(key);
    return raw ? JSON.parse(raw) : null;
  };
  return {
    ...session,
    SecureStore,
    AsyncStorage,
    useChatStore: chat.useChatStore,
    clearAudioCache: audio.clearAudioCache,
    useMeStore: me.useMeStore,
    usePreferences: prefs.usePreferences,
    stored,
    index: () => stored('agenthelper.accounts') as { activeId: string | null; ids: string[] } | null,
    state: () => session.useSession.getState(),
  };
}

const ME: Me = { user: USER, currentAgent: null, agents: [], features: { speechToText: true, textToSpeech: true, maxAudioSeconds: 60, maxAudioBytes: 1 } };
const MESSAGE: Message = { id: '1', role: 'user', text: 'Geheim', createdAt: new Date().toISOString(), clientId: 'c1', agent: null, sources: [], audio: null, confirmations: [] };
const tick = () => new Promise((r) => setTimeout(r, 0));
const logouts = () => calls.filter((c) => c.url.endsWith('/auth/logout'));

const realFetch = globalThis.fetch;
beforeEach(() => {
  logins = 0;
  handler = defaultHandler;
  installFetch();
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

describe('restore', () => {
  it('ist ohne gespeicherte Konten abgemeldet', async () => {
    const { useSession } = load();
    expect(useSession.getState().status).toBe('loading');
    await useSession.getState().restore();
    expect(useSession.getState()).toMatchObject({ status: 'signedOut', token: null, user: null, baseUrl: null, accounts: [], activeId: null });
  });

  it('stellt gespeicherte Konten und das aktive wieder her', async () => {
    const { useSession, SecureStore } = load();
    const a = { id: 'a1', label: 'Arbeit', baseUrl: 'https://arbeit.de', user: USER, token: 'ta', lastUsedAt: '2026-01-01T00:00:00.000Z' };
    const b = { id: 'b2', label: 'Privat', baseUrl: 'https://privat.de', user: OTHER, token: 'tb', username: 'zwei', lastUsedAt: '2026-02-01T00:00:00.000Z' };
    await SecureStore.setItemAsync('agenthelper.account.a1', JSON.stringify(a));
    await SecureStore.setItemAsync('agenthelper.account.b2', JSON.stringify(b));
    await SecureStore.setItemAsync('agenthelper.accounts', JSON.stringify({ activeId: 'b2', ids: ['a1', 'b2'] }));
    await useSession.getState().restore();
    expect(useSession.getState()).toMatchObject({ status: 'signedIn', activeId: 'b2', token: 'tb', baseUrl: 'https://privat.de', user: OTHER });
    expect(useSession.getState().accounts).toEqual([a, b]);
  });

  it('überspringt kaputte Konten und nimmt dann das zuletzt genutzte', async () => {
    const { useSession, SecureStore } = load();
    const old = { id: 'a1', label: 'Alt', baseUrl: 'https://alt.de', user: USER, token: 'ta', lastUsedAt: '2026-01-01T00:00:00.000Z' };
    const recent = { id: 'c3', label: 'Neu', baseUrl: 'https://neu.de', user: USER, token: 'tc', lastUsedAt: '2026-03-01T00:00:00.000Z' };
    await SecureStore.setItemAsync('agenthelper.account.a1', JSON.stringify(old));
    await SecureStore.setItemAsync('agenthelper.account.b2', 'kein json');
    await SecureStore.setItemAsync('agenthelper.account.c3', JSON.stringify(recent));
    // d4 fehlt ganz, „../x“ ist keine gültige ID
    await SecureStore.setItemAsync('agenthelper.accounts', JSON.stringify({ activeId: 'b2', ids: ['a1', 'b2', 'c3', 'd4', '../x'] }));
    await useSession.getState().restore();
    expect(useSession.getState().accounts.map((x) => x.id)).toEqual(['a1', 'c3']);
    expect(useSession.getState()).toMatchObject({ status: 'signedIn', activeId: 'c3', token: 'tc' });
  });

  it('ein abgelaufenes aktives Konto führt zum Login – mit Hinweis, das Konto bleibt gewählt', async () => {
    const { useSession, SecureStore } = load();
    await SecureStore.setItemAsync('agenthelper.account.a1', JSON.stringify({ id: 'a1', label: 'Arbeit', baseUrl: 'https://arbeit.de', user: USER, token: null, expired: true, username: 'anna', lastUsedAt: '2026-01-01T00:00:00.000Z' }));
    await SecureStore.setItemAsync('agenthelper.account.b2', JSON.stringify({ id: 'b2', label: 'Privat', baseUrl: 'https://privat.de', user: OTHER, token: 'tb', lastUsedAt: '2026-01-01T00:00:00.000Z' }));
    await SecureStore.setItemAsync('agenthelper.accounts', JSON.stringify({ activeId: 'a1', ids: ['a1', 'b2'] }));
    await useSession.getState().restore();
    expect(useSession.getState()).toMatchObject({ status: 'signedOut', signedOutReason: 'expired', activeId: 'a1', token: null, baseUrl: null, user: null });
    expect(useSession.getState().accounts[0]).toMatchObject({ expired: true, token: null, username: 'anna' });
  });

  it('ignoriert ein lokal gespeichertes Ablaufdatum – der Server verlängert die Sitzung und meldet sonst 401', async () => {
    const { useSession, SecureStore } = load();
    await SecureStore.setItemAsync('agenthelper.account.a1', JSON.stringify({ id: 'a1', label: 'x', baseUrl: 'https://x.de', user: USER, token: 'abc', expiresAt: new Date(Date.now() - 1000).toISOString(), lastUsedAt: '2026-01-01T00:00:00.000Z' }));
    await SecureStore.setItemAsync('agenthelper.accounts', JSON.stringify({ activeId: 'a1', ids: ['a1'] }));
    await useSession.getState().restore();
    expect(useSession.getState()).toMatchObject({ status: 'signedIn', token: 'abc', signedOutReason: null });
    expect(await SecureStore.getItemAsync('agenthelper.account.a1')).not.toBeNull();
  });

  it('lädt nur einmal, auch bei parallelen Aufrufen', async () => {
    const { useSession, SecureStore } = load();
    await Promise.all([useSession.getState().restore(), useSession.getState().restore()]);
    const reads = (SecureStore.getItemAsync as jest.Mock).mock.calls.filter((c) => c[0] === 'agenthelper.accounts');
    expect(reads).toHaveLength(1);
  });
});

describe('Migration der alten Sitzung (ein Konto)', () => {
  it('macht aus `agenthelper.session` das erste Konto und entfernt den alten Eintrag', async () => {
    const { useSession, SecureStore, stored, index } = load();
    await SecureStore.setItemAsync('agenthelper.session', JSON.stringify({ baseUrl: 'https://x.de', token: 'abc', user: USER, expiresAt: EXPIRES }));
    await useSession.getState().restore();
    const state = useSession.getState();
    expect(state).toMatchObject({ status: 'signedIn', token: 'abc', baseUrl: 'https://x.de', user: USER });
    expect(state.accounts).toHaveLength(1);
    const account = state.accounts[0];
    expect(account).toMatchObject({ label: 'x.de', baseUrl: 'https://x.de', user: USER, token: 'abc', expiresAt: EXPIRES });
    expect(state.activeId).toBe(account.id);
    expect(SecureStore.__store.has('agenthelper.session')).toBe(false);
    expect(index()).toEqual({ activeId: account.id, ids: [account.id] });
    expect(stored(`agenthelper.account.${account.id}`)).toMatchObject({ token: 'abc', baseUrl: 'https://x.de' });
  });

  it('übernimmt eine laufende Demo als Demo-Konto', async () => {
    const { useSession, SecureStore, getApi } = load();
    await SecureStore.setItemAsync('agenthelper.session', JSON.stringify({ baseUrl: 'demo://agenthelper', token: 'demo', user: { id: 'demo', displayName: 'Demo', email: 'demo@musterfirma.example' } }));
    await useSession.getState().restore();
    expect(useSession.getState()).toMatchObject({ status: 'signedIn', baseUrl: 'demo://agenthelper', activeId: 'demo' });
    expect(useSession.getState().accounts[0]).toMatchObject({ id: 'demo', label: 'Demo' });
    expect((getApi() as { demo?: boolean }).demo).toBe(true);
  });

  it('verwirft kaputte oder unvollständige Einträge', async () => {
    for (const raw of ['kein json', JSON.stringify({ token: 'x' }), JSON.stringify({ baseUrl: 'a', token: 'b' }), JSON.stringify({ baseUrl: 'https://x.de', user: USER })]) {
      const { useSession, SecureStore } = load();
      SecureStore.__store.clear();
      await SecureStore.setItemAsync('agenthelper.session', raw);
      await useSession.getState().restore();
      expect(useSession.getState()).toMatchObject({ status: 'signedOut', accounts: [] });
    }
  });

  it('behält den alten Eintrag, wenn das Umschreiben scheitert – der nächste Start versucht es wieder', async () => {
    const { useSession, SecureStore } = load();
    await SecureStore.setItemAsync('agenthelper.session', JSON.stringify({ baseUrl: 'https://x.de', token: 'abc', user: USER }));
    (SecureStore.setItemAsync as jest.Mock).mockRejectedValueOnce(new Error('keychain'));
    await useSession.getState().restore();
    expect(useSession.getState()).toMatchObject({ status: 'signedIn', token: 'abc' });
    expect(SecureStore.__store.has('agenthelper.session')).toBe(true);
  });

  it('übernimmt den alten Eintrag nicht noch einmal, wenn es schon Konten gibt – und löscht ihn (best effort)', async () => {
    const { useSession, SecureStore } = load();
    await SecureStore.setItemAsync('agenthelper.accounts', JSON.stringify({ activeId: null, ids: [] }));
    await SecureStore.setItemAsync('agenthelper.session', JSON.stringify({ baseUrl: 'https://x.de', token: 'abc', user: USER }));
    await useSession.getState().restore();
    expect(useSession.getState()).toMatchObject({ status: 'signedOut', accounts: [] });
    // Ist das Löschen bei der Migration gescheitert, bliebe das alte Token sonst für immer liegen.
    expect(SecureStore.__store.has('agenthelper.session')).toBe(false);
  });

  it('startet auch dann, wenn das Löschen des alten Eintrags scheitert', async () => {
    const { useSession, SecureStore } = load();
    await SecureStore.setItemAsync('agenthelper.accounts', JSON.stringify({ activeId: null, ids: [] }));
    await SecureStore.setItemAsync('agenthelper.session', JSON.stringify({ baseUrl: 'https://x.de', token: 'abc', user: USER }));
    (SecureStore.deleteItemAsync as jest.Mock).mockRejectedValueOnce(new Error('keychain'));
    await useSession.getState().restore();
    expect(useSession.getState()).toMatchObject({ status: 'signedOut', accounts: [] });
  });
});

describe('signIn', () => {
  beforeEach(() => load().SecureStore.__store.clear());

  it('normalisiert die URL, sendet Zugangsdaten + Gerät, legt das Konto sicher ab und merkt sich den letzten Login', async () => {
    const { useSession, stored, index, loadLastLogin } = load();
    await useSession.getState().signIn('  Agenthelper.Firma.de/api/app/v1/ ', '  demo@zorma.test ', 'pw');
    expect(calls[0].url).toBe('https://agenthelper.firma.de/api/app/v1/auth/login');
    expect(calls[0].body).toEqual({ username: 'demo@zorma.test', password: 'pw', deviceName: 'Test-Gerät', platform: 'ios' });
    const state = useSession.getState();
    expect(state).toMatchObject({ status: 'signedIn', token: 'tok-1', baseUrl: 'https://agenthelper.firma.de', user: USER, signedOutReason: null });
    expect(state.accounts).toHaveLength(1);
    const account = state.accounts[0];
    expect(account).toMatchObject({ label: 'agenthelper.firma.de', baseUrl: 'https://agenthelper.firma.de', user: USER, token: 'tok-1', expiresAt: EXPIRES, username: 'demo@zorma.test' });
    expect(account.id).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(state.activeId).toBe(account.id);
    expect(stored(`agenthelper.account.${account.id}`)).toEqual(account);
    expect(index()).toEqual({ activeId: account.id, ids: [account.id] });
    expect(await loadLastLogin()).toEqual({ baseUrl: 'https://agenthelper.firma.de', username: 'demo@zorma.test' });
  });

  it('übernimmt einen eigenen Namen (gekürzt auf 40 Zeichen)', async () => {
    const { useSession } = load();
    await useSession.getState().signIn('x.de', 'a', 'b', { label: `  Arbeit   Büro ${'x'.repeat(60)}` });
    const label = useSession.getState().accounts[0].label;
    expect(label).toHaveLength(40);
    expect(label.startsWith('Arbeit Büro x')).toBe(true);
  });

  it('dasselbe Konto noch einmal: neues Token, gleiche ID und gleicher Name, altes Token wird widerrufen', async () => {
    const { useSession, stored } = load();
    await useSession.getState().signIn('x.de', 'a', 'b', { label: 'Arbeit' });
    const first = useSession.getState().accounts[0];
    calls.length = 0;
    await useSession.getState().signIn('https://X.de/', 'a', 'b');
    const state = useSession.getState();
    expect(state.accounts).toHaveLength(1);
    expect(state.accounts[0]).toMatchObject({ id: first.id, label: 'Arbeit', token: 'tok-2' });
    expect(state).toMatchObject({ status: 'signedIn', token: 'tok-2', activeId: first.id });
    expect(stored(`agenthelper.account.${first.id}`)).toMatchObject({ token: 'tok-2', label: 'Arbeit' });
    await tick();
    expect(logouts().map((c) => c.headers.authorization)).toEqual(['Bearer tok-1']);
  });

  it('zweiter Server: eigenes Konto, wird aktiv, das erste bleibt angemeldet', async () => {
    const { useSession, index, useChatStore, useMeStore, clearAudioCache, getApi } = load();
    await useSession.getState().signIn('arbeit.de', 'a', 'b');
    useChatStore.getState().mergeMessages('assistent', [MESSAGE]);
    useMeStore.setState({ me: ME });
    clearAudioCache.mockClear();
    await useSession.getState().signIn('privat.de', 'a', 'b', { label: 'Privat' });
    const state = useSession.getState();
    expect(state.accounts.map((a) => [a.label, a.token])).toEqual([['arbeit.de', 'tok-1'], ['Privat', 'tok-2']]);
    expect(state).toMatchObject({ status: 'signedIn', baseUrl: 'https://privat.de', token: 'tok-2', activeId: state.accounts[1].id });
    expect(index()).toEqual({ activeId: state.accounts[1].id, ids: state.accounts.map((a) => a.id) });
    // Nichts vom vorigen Konto bleibt im Chat
    expect(useChatStore.getState().chats).toEqual({});
    expect(useMeStore.getState().me).toBeNull();
    expect(clearAudioCache).toHaveBeenCalledTimes(1);
    expect(getApi()!.authHeaders()).toEqual({ authorization: 'Bearer tok-2' });
    expect(logouts()).toHaveLength(0);
  });

  it('andere Person am selben Server ist ein eigenes Konto', async () => {
    const { useSession } = load();
    await useSession.getState().signIn('x.de', 'a', 'b');
    await useSession.getState().signIn('x.de', 'zwei', 'b');
    expect(useSession.getState().accounts.map((a) => a.user.id)).toEqual(['u1', 'u2']);
    expect(useSession.getState().user).toEqual(OTHER);
  });

  it('wirft bei falschen Zugangsdaten einen ApiError und bleibt abgemeldet', async () => {
    const { useSession, SecureStore } = load();
    handler = () => ({ status: 401, body: { error: 'Benutzername oder Passwort stimmt nicht.', code: 'invalid_credentials' } });
    await useSession.getState().restore();
    await expect(useSession.getState().signIn('x.de', 'a', 'b')).rejects.toMatchObject({ status: 401, code: 'invalid_credentials' });
    expect(useSession.getState()).toMatchObject({ status: 'signedOut', accounts: [] });
    expect(SecureStore.__store.size).toBe(0);
  });

  it('eine fehlgeschlagene Anmeldung lässt das aktive Konto unberührt', async () => {
    const { useSession, useChatStore } = load();
    await useSession.getState().signIn('x.de', 'a', 'b');
    useChatStore.getState().mergeMessages('assistent', [MESSAGE]);
    handler = () => ({ status: 401, body: { error: 'Nein.', code: 'invalid_credentials' } });
    await expect(useSession.getState().signIn('y.de', 'a', 'b')).rejects.toMatchObject({ code: 'invalid_credentials' });
    expect(useSession.getState()).toMatchObject({ status: 'signedIn', token: 'tok-1', baseUrl: 'https://x.de' });
    expect(useChatStore.getState().chats).not.toEqual({});
  });

  it('übersteht fehlschlagenden sicheren Speicher', async () => {
    const { useSession, SecureStore } = load();
    (SecureStore.setItemAsync as jest.Mock).mockRejectedValue(new Error('keychain'));
    await useSession.getState().signIn('x.de', 'a', 'b');
    expect(useSession.getState().status).toBe('signedIn');
  });

  it('lädt vor der ersten Anmeldung die gespeicherten Konten – sie gehen nicht verloren', async () => {
    const { useSession, SecureStore, index } = load();
    await SecureStore.setItemAsync('agenthelper.account.a1', JSON.stringify({ id: 'a1', label: 'Arbeit', baseUrl: 'https://arbeit.de', user: USER, token: 'ta', lastUsedAt: '2026-01-01T00:00:00.000Z' }));
    await SecureStore.setItemAsync('agenthelper.accounts', JSON.stringify({ activeId: 'a1', ids: ['a1'] }));
    await useSession.getState().signIn('privat.de', 'a', 'b');
    expect(useSession.getState().accounts.map((a) => a.baseUrl)).toEqual(['https://arbeit.de', 'https://privat.de']);
    expect(index()!.ids).toHaveLength(2);
  });

  it('hält den Eintrag je Konto unter 2 KB, auch mit sehr langen Namen', async () => {
    const { useSession, SecureStore } = load();
    const long: User = { id: 'u1', displayName: 'Ä'.repeat(600), email: `${'e'.repeat(600)}@zorma.test` };
    handler = (c) => (c.url.endsWith('/auth/login') ? { status: 200, body: { token: 't'.repeat(64), expiresAt: EXPIRES, user: long } } : defaultHandler(c));
    await useSession.getState().signIn('x.de', 'n'.repeat(300), 'b', { label: 'ö'.repeat(60) });
    const { id } = useSession.getState().accounts[0];
    const raw = SecureStore.__store.get(`agenthelper.account.${id}`)!;
    expect(Buffer.byteLength(raw, 'utf8')).toBeLessThan(2048);
    expect(JSON.parse(raw)).toMatchObject({ token: 't'.repeat(64), baseUrl: 'https://x.de', user: { id: 'u1' } });
    // Im Speicher bleibt der volle Name
    expect(useSession.getState().user).toEqual(long);
  });
});

describe('Limit', () => {
  beforeEach(() => load().SecureStore.__store.clear());

  async function fill(m: ReturnType<typeof load>) {
    for (let i = 0; i < m.MAX_ACCOUNTS; i++) await m.useSession.getState().signIn(`s${i}.de`, 'a', 'b');
    expect(m.state().accounts).toHaveLength(m.MAX_ACCOUNTS);
    calls.length = 0;
  }

  it('ein weiterer Server geht nicht – und der Server wird gar nicht erst gefragt', async () => {
    const m = load();
    await fill(m);
    const before = m.state().token;
    await expect(m.useSession.getState().signIn('neu.de', 'a', 'b')).rejects.toBeInstanceOf(m.TooManyAccountsError);
    expect(calls).toHaveLength(0);
    expect(m.state().accounts).toHaveLength(m.MAX_ACCOUNTS);
    expect(m.state().token).toBe(before);
    await expect(m.useSession.getState().startDemo()).rejects.toBeInstanceOf(m.TooManyAccountsError);
  });

  it('der Fehler ist ein anzeigbarer ApiError', async () => {
    const m = load();
    /* eslint-disable-next-line @typescript-eslint/no-require-imports */
    const { ApiError } = require('@/api/client') as typeof import('@/api/client');
    const error = new m.TooManyAccountsError();
    expect(error).toBeInstanceOf(ApiError);
    expect(error.message).toContain('10 Server');
  });

  it('eine weitere Person an einem bekannten Server: die neue Sitzung wird gleich wieder widerrufen', async () => {
    const m = load();
    await fill(m);
    await expect(m.useSession.getState().signIn('s0.de', 'zwei', 'b')).rejects.toBeInstanceOf(m.TooManyAccountsError);
    await tick();
    expect(logouts().map((c) => [c.url, c.headers.authorization])).toEqual([['https://s0.de/api/app/v1/auth/logout', 'Bearer tok-11']]);
    expect(m.state().accounts).toHaveLength(m.MAX_ACCOUNTS);
  });

  it('ein vorhandenes Konto lässt sich weiter neu anmelden', async () => {
    const m = load();
    await fill(m);
    await m.useSession.getState().signIn('s3.de', 'a', 'b');
    expect(m.state().accounts).toHaveLength(m.MAX_ACCOUNTS);
    expect(m.state()).toMatchObject({ baseUrl: 'https://s3.de', token: 'tok-11' });
  });
});

describe('switchAccount', () => {
  beforeEach(() => load().SecureStore.__store.clear());

  async function two(m: ReturnType<typeof load>) {
    await m.useSession.getState().signIn('arbeit.de', 'a', 'b', { label: 'Arbeit' });
    await m.useSession.getState().signIn('privat.de', 'zwei', 'b', { label: 'Privat' });
    const [arbeit, privat] = m.state().accounts;
    calls.length = 0;
    return { arbeit, privat };
  }

  it('wechselt sofort und ohne Netz: Sitzung, Client, Speicher – und leert Chat, Profil und Audiodateien', async () => {
    const m = load();
    const { arbeit, privat } = await two(m);
    m.useChatStore.getState().mergeMessages('assistent', [MESSAGE]);
    m.useMeStore.setState({ me: ME });
    m.clearAudioCache.mockClear();
    const privatApi = m.getApi()!;
    await m.useSession.getState().switchAccount(arbeit.id);
    expect(m.state()).toMatchObject({ status: 'signedIn', activeId: arbeit.id, baseUrl: 'https://arbeit.de', token: 'tok-1', user: USER, signedOutReason: null });
    expect(m.state().accounts.map((a) => a.id)).toEqual([arbeit.id, privat.id]); // Reihenfolge bleibt
    expect(m.useChatStore.getState().chats).toEqual({});
    expect(m.useMeStore.getState().me).toBeNull();
    expect(m.clearAudioCache).toHaveBeenCalledTimes(1);
    expect(m.getApi()).not.toBe(privatApi);
    expect(m.getApi()!.authHeaders()).toEqual({ authorization: 'Bearer tok-1' });
    expect(m.index()).toEqual({ activeId: arbeit.id, ids: [arbeit.id, privat.id] });
    expect(calls).toHaveLength(0);
  });

  it('merkt sich, welches Konto zuletzt genutzt wurde', async () => {
    const m = load();
    const { arbeit } = await two(m);
    const before = arbeit.lastUsedAt;
    await new Promise((r) => setTimeout(r, 5));
    await m.useSession.getState().switchAccount(arbeit.id);
    const after = m.state().accounts[0].lastUsedAt;
    expect(after > before).toBe(true);
    expect(m.stored(`agenthelper.account.${arbeit.id}`).lastUsedAt).toBe(after);
  });

  it('verwirft Antworten des vorigen Kontos – auch nach dem Wechsel zurück', async () => {
    const m = load();
    const { arbeit, privat } = await two(m);
    handler = () => ({ status: 200, body: { messages: [], hasMore: false } });
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    const original = globalThis.fetch;
    globalThis.fetch = (async (...args: Parameters<typeof fetch>) => {
      await gate;
      return original(...args);
    }) as typeof fetch;
    const pending = m.getApi()!.listMessages();
    await m.useSession.getState().switchAccount(arbeit.id);
    await m.useSession.getState().switchAccount(privat.id);
    release();
    await expect(pending).rejects.toMatchObject({ name: 'AbortError' });
    // Der neue Client desselben Kontos liefert wieder
    await expect(m.getApi()!.listMessages()).resolves.toEqual({ messages: [], hasMore: false });
  });

  it('unbekanntes oder schon aktives Konto: nichts passiert', async () => {
    const m = load();
    const { privat } = await two(m);
    m.useChatStore.getState().mergeMessages('assistent', [MESSAGE]);
    const api = m.getApi();
    await m.useSession.getState().switchAccount('gibt-es-nicht');
    await m.useSession.getState().switchAccount(privat.id);
    expect(m.state().activeId).toBe(privat.id);
    expect(m.useChatStore.getState().chats).not.toEqual({});
    expect(m.getApi()).toBe(api);
  });

  it('ein abgelaufenes Konto führt zum Login für dieses Konto', async () => {
    const m = load();
    const { arbeit } = await two(m);
    handler = () => ({ status: 401, body: { error: 'x', code: 'unauthorized' } });
    await m.getApiFor(arbeit.id)!.me().catch(() => undefined);
    await m.useSession.getState().switchAccount(arbeit.id);
    expect(m.state()).toMatchObject({ status: 'signedOut', signedOutReason: 'expired', activeId: arbeit.id, token: null });
    expect(m.getApi()).toBeNull();
    expect(m.index()!.activeId).toBe(arbeit.id);
  });
});

describe('renameAccount', () => {
  beforeEach(() => load().SecureStore.__store.clear());

  it('benennt um (gekürzt), speichert – und ein leerer Name setzt die Adresse zurück', async () => {
    const m = load();
    await m.useSession.getState().signIn('x.de:8443/pfad', 'a', 'b');
    const { id } = m.state().accounts[0];
    expect(m.state().accounts[0].label).toBe('x.de:8443/pfad');
    const api = m.getApi();
    await m.useSession.getState().renameAccount(id, `  Arbeit ${'y'.repeat(80)}`);
    expect(m.state().accounts[0].label).toBe(`Arbeit ${'y'.repeat(33)}`);
    expect(m.stored(`agenthelper.account.${id}`).label).toBe(`Arbeit ${'y'.repeat(33)}`);
    await m.useSession.getState().renameAccount(id, '   ');
    expect(m.state().accounts[0].label).toBe('x.de:8443/pfad');
    // Umbenennen ändert die Sitzung nicht
    expect(m.getApi()).toBe(api);
    expect(m.state().status).toBe('signedIn');
  });

  it('Standardnamen', () => {
    const { defaultAccountLabel, chatScope } = load();
    expect(defaultAccountLabel('https://agenthelper.firma.de')).toBe('agenthelper.firma.de');
    expect(defaultAccountLabel('http://192.168.1.5:8787')).toBe('192.168.1.5:8787');
    expect(defaultAccountLabel('demo://agenthelper')).toBe('Demo');
    expect(defaultAccountLabel(`https://${'a'.repeat(80)}.de`)).toHaveLength(40);
    expect(chatScope('https://x.de', 'u1')).toBe('https://x.de#u1');
  });
});

describe('signOut', () => {
  beforeEach(() => load().SecureStore.__store.clear());

  it('meldet sofort ab, widerruft das Token auf dem Server, löscht Speicher, Chat, Profil und Audiodateien', async () => {
    const { useSession, SecureStore, useChatStore, clearAudioCache, useMeStore, index } = load();
    await useSession.getState().signIn('x.de', 'a', 'b');
    const { id } = useSession.getState().accounts[0];
    useChatStore.getState().mergeMessages('assistent', [MESSAGE]);
    useMeStore.setState({ me: ME });
    clearAudioCache.mockClear();
    calls.length = 0;
    await useSession.getState().signOut();
    expect(useSession.getState()).toMatchObject({ status: 'signedOut', token: null, user: null, baseUrl: null, accounts: [], activeId: null, signedOutReason: null });
    expect(SecureStore.__store.has(`agenthelper.account.${id}`)).toBe(false);
    expect(index()).toEqual({ activeId: null, ids: [] });
    expect(useChatStore.getState().chats).toEqual({});
    expect(useMeStore.getState().me).toBeNull();
    expect(clearAudioCache).toHaveBeenCalledTimes(1);
    expect(calls).toHaveLength(1);
    expect(calls[0]).toMatchObject({ url: 'https://x.de/api/app/v1/auth/logout', method: 'POST' });
    expect(calls[0].headers.authorization).toBe('Bearer tok-1');
  });

  it('aktives Konto abmelden: das zuletzt genutzte andere wird aktiv', async () => {
    const m = load();
    await m.useSession.getState().signIn('a.de', 'a', 'b');
    await new Promise((r) => setTimeout(r, 3));
    await m.useSession.getState().signIn('b.de', 'a', 'b');
    await new Promise((r) => setTimeout(r, 3));
    await m.useSession.getState().signIn('c.de', 'a', 'b');
    const [a, b, c] = m.state().accounts;
    await new Promise((r) => setTimeout(r, 3));
    await m.useSession.getState().switchAccount(a.id); // a ist jetzt zuletzt genutzt – vor c und b
    await new Promise((r) => setTimeout(r, 3));
    await m.useSession.getState().switchAccount(b.id);
    m.useChatStore.getState().mergeMessages('assistent', [MESSAGE]);
    calls.length = 0;
    await m.useSession.getState().signOut();
    expect(m.state().accounts.map((x) => x.id)).toEqual([a.id, c.id]);
    expect(m.state()).toMatchObject({ status: 'signedIn', activeId: a.id, baseUrl: 'https://a.de', token: 'tok-1', signedOutReason: null });
    expect(m.useChatStore.getState().chats).toEqual({});
    expect(m.index()).toEqual({ activeId: a.id, ids: [a.id, c.id] });
    expect(m.SecureStore.__store.has(`agenthelper.account.${b.id}`)).toBe(false);
    expect(logouts().map((x) => [x.url, x.headers.authorization])).toEqual([['https://b.de/api/app/v1/auth/logout', 'Bearer tok-2']]);
    expect(m.getApi()!.authHeaders()).toEqual({ authorization: 'Bearer tok-1' });
  });

  it('Abmelden vergisst gelesen-Stand und KI-Hinweis des Kontos – den Hinweis nur, wenn kein anderes Konto den Server nutzt', async () => {
    const m = load();
    await m.useSession.getState().signIn('a.de', 'a', 'b');
    await m.useSession.getState().signIn('a.de', 'zwei', 'b'); // dieselbe Adresse, andere Person
    await m.useSession.getState().signIn('b.de', 'a', 'b');
    const [a1, a2, b] = m.state().accounts;
    expect(a1.baseUrl).toBe(a2.baseUrl);
    const key = (acc: typeof a1, slug: string) => `${acc.baseUrl}#${acc.user.id}:${slug}`;
    m.usePreferences.getState().set({
      aiNoticeAccepted: ['https://a.de', 'https://b.de'],
      lastSeen: { [key(a1, 'x')]: '1', [key(a1, 'y')]: '2', [key(a2, 'x')]: '3', [key(b, 'x')]: '4' },
    });
    await m.useSession.getState().signOut(a2.id);
    // a2 und a1 haben dieselbe User-ID-Konstante USER bzw. OTHER – der Schlüssel gehört je Person; a1 ≠ a2 nur über die ID
    const seen = m.usePreferences.getState().lastSeen;
    expect(Object.keys(seen).some((k) => k.startsWith(`${a2.baseUrl}#${a2.user.id}:`))).toBe(false);
    expect(m.usePreferences.getState().aiNoticeAccepted).toEqual(['https://a.de', 'https://b.de']); // a1 nutzt a.de noch
    await m.useSession.getState().signOut(b.id);
    expect(m.usePreferences.getState().aiNoticeAccepted).toEqual(['https://a.de']);
    expect(Object.keys(m.usePreferences.getState().lastSeen).some((k) => k.startsWith('https://b.de#'))).toBe(false);
    await m.useSession.getState().signOut(a1.id);
    expect(m.usePreferences.getState().aiNoticeAccepted).toEqual([]);
    expect(m.usePreferences.getState().lastSeen).toEqual({});
  });

  it('bei abgelaufener Sitzung (401) bleiben gelesen-Stand und KI-Hinweis erhalten', async () => {
    const m = load();
    await m.useSession.getState().signIn('a.de', 'a', 'b');
    await m.useSession.getState().signIn('b.de', 'a', 'b');
    const [a] = m.state().accounts;
    m.usePreferences.getState().set({ aiNoticeAccepted: ['https://a.de'], lastSeen: { [`https://a.de#${a.user.id}:x`]: '1' } });
    handler = (c) => (c.url.endsWith('/me') ? { status: 401, body: { error: 'x', code: 'unauthorized' } } : defaultHandler(c));
    await m.getApiFor(a.id)!.me().catch(() => undefined);
    expect(m.state().accounts[0]).toMatchObject({ expired: true });
    expect(m.usePreferences.getState().aiNoticeAccepted).toEqual(['https://a.de']);
    expect(m.usePreferences.getState().lastSeen).toEqual({ [`https://a.de#${a.user.id}:x`]: '1' });
  });

  it('ein anderes Konto abmelden stört das aktive nicht', async () => {
    const m = load();
    await m.useSession.getState().signIn('a.de', 'a', 'b');
    await m.useSession.getState().signIn('b.de', 'a', 'b');
    const [a, b] = m.state().accounts;
    m.useChatStore.getState().mergeMessages('assistent', [MESSAGE]);
    m.useMeStore.setState({ me: ME });
    const api = m.getApi();
    calls.length = 0;
    await m.useSession.getState().signOut(a.id);
    expect(m.state().accounts.map((x) => x.id)).toEqual([b.id]);
    expect(m.state()).toMatchObject({ status: 'signedIn', activeId: b.id, token: 'tok-2' });
    expect(m.useChatStore.getState().chats).not.toEqual({});
    expect(m.useMeStore.getState().me).toEqual(ME);
    expect(m.getApi()).toBe(api);
    expect(m.index()).toEqual({ activeId: b.id, ids: [b.id] });
    expect(logouts().map((x) => x.headers.authorization)).toEqual(['Bearer tok-1']);
    expect(m.getApiFor(a.id)).toBeNull();
  });

  it('alle nacheinander abmelden: am Ende ist niemand angemeldet und nichts gespeichert', async () => {
    const m = load();
    await m.useSession.getState().signIn('a.de', 'a', 'b');
    await m.useSession.getState().signIn('b.de', 'a', 'b');
    await m.useSession.getState().startDemo();
    calls.length = 0;
    for (const account of [...m.state().accounts]) await m.useSession.getState().signOut(account.id);
    expect(m.state()).toMatchObject({ status: 'signedOut', accounts: [], activeId: null, token: null });
    expect([...m.SecureStore.__store.keys()]).toEqual(['agenthelper.accounts']);
    expect(m.index()).toEqual({ activeId: null, ids: [] });
    // Die Demo hat keinen Server
    expect(logouts().map((x) => x.url)).toEqual(['https://a.de/api/app/v1/auth/logout', 'https://b.de/api/app/v1/auth/logout']);
  });

  it('den letzten Server abmelden: der Login belegt ihn vor, nicht den zuletzt angemeldeten', async () => {
    const m = load();
    await m.useSession.getState().signIn('a.de', 'anna', 'b');
    await m.useSession.getState().signIn('b.de', 'bert', 'b');
    const [a, b] = m.state().accounts;
    await m.useSession.getState().signOut(b.id);
    expect(m.state().activeId).toBe(a.id);
    expect(await m.loadLastLogin()).toEqual({ baseUrl: 'https://b.de', username: 'bert' });
    await m.useSession.getState().signOut();
    expect(await m.loadLastLogin()).toEqual({ baseUrl: 'https://a.de', username: 'anna' });
  });

  it('bleiben nur abgelaufene Konten, ist niemand angemeldet', async () => {
    const m = load();
    await m.useSession.getState().signIn('a.de', 'a', 'b');
    await m.useSession.getState().signIn('b.de', 'a', 'b');
    const [a] = m.state().accounts;
    handler = (c) => (c.url.endsWith('/me') ? { status: 401, body: { error: 'x', code: 'unauthorized' } } : defaultHandler(c));
    await m.getApiFor(a.id)!.me().catch(() => undefined);
    await m.useSession.getState().signOut();
    expect(m.state()).toMatchObject({ status: 'signedOut', activeId: null, signedOutReason: null });
    expect(m.state().accounts).toHaveLength(1);
    expect(m.state().accounts[0]).toMatchObject({ id: a.id, expired: true });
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
    await useSession.getState().signOut('gibt-es-nicht');
    expect(calls).toHaveLength(0);
  });
});

describe('getApi / 401', () => {
  beforeEach(() => load().SecureStore.__store.clear());

  it('liefert null ohne Anmeldung und einen Client mit Token danach', async () => {
    const { useSession, getApi } = load();
    await useSession.getState().restore();
    expect(getApi()).toBeNull();
    await useSession.getState().signIn('x.de', 'a', 'b');
    const api = getApi()!;
    expect(api.baseUrl).toBe('https://x.de');
    expect(api.authHeaders()).toEqual({ authorization: 'Bearer tok-1' });
    expect(getApi()).toBe(api); // gecacht
  });

  it('401 im aktiven Konto: abgemeldet mit Hinweis (ohne /auth/logout), das Konto bleibt ohne Token in der Liste', async () => {
    const m = load();
    await m.useSession.getState().signIn('x.de', 'anna', 'b', { label: 'Arbeit' });
    const { id } = m.state().accounts[0];
    m.useChatStore.getState().mergeMessages('assistent', [MESSAGE]);
    handler = () => ({ status: 401, body: { error: 'Bitte melde dich neu an.', code: 'unauthorized' } });
    calls.length = 0;
    await expect(m.getApi()!.me()).rejects.toMatchObject({ status: 401 });
    expect(m.state()).toMatchObject({ status: 'signedOut', signedOutReason: 'expired', token: null, baseUrl: null, user: null, activeId: id });
    expect(m.state().accounts).toHaveLength(1);
    expect(m.state().accounts[0]).toMatchObject({ id, label: 'Arbeit', baseUrl: 'https://x.de', user: USER, username: 'anna', token: null, expired: true });
    expect(m.state().accounts[0].expiresAt).toBeUndefined();
    expect(m.useChatStore.getState().chats).toEqual({});
    expect(m.getApi()).toBeNull();
    await tick();
    expect(m.stored(`agenthelper.account.${id}`)).toMatchObject({ token: null, expired: true, label: 'Arbeit' });
    expect(logouts()).toHaveLength(0);
  });

  it('danach neu anmelden: dasselbe Konto, Name bleibt, wieder gültig', async () => {
    const m = load();
    await m.useSession.getState().signIn('x.de', 'anna', 'b', { label: 'Arbeit' });
    const { id } = m.state().accounts[0];
    handler = (c) => (c.url.endsWith('/me') ? { status: 401, body: { error: 'x', code: 'unauthorized' } } : defaultHandler(c));
    await m.getApi()!.me().catch(() => undefined);
    calls.length = 0;
    await m.useSession.getState().signIn('x.de', 'anna', 'b');
    expect(m.state()).toMatchObject({ status: 'signedIn', signedOutReason: null, token: 'tok-2', activeId: id });
    expect(m.state().accounts).toHaveLength(1);
    expect(m.state().accounts[0]).toMatchObject({ id, label: 'Arbeit', token: 'tok-2' });
    expect(m.state().accounts[0].expired).toBeUndefined();
    expect(m.stored(`agenthelper.account.${id}`).expired).toBeUndefined();
    await tick();
    expect(logouts()).toHaveLength(0); // das alte Token war schon ungültig
  });

  it('401 in einem anderen Konto (getApiFor): nur dieses ist abgelaufen, das aktive läuft weiter', async () => {
    const m = load();
    await m.useSession.getState().signIn('a.de', 'a', 'b');
    await m.useSession.getState().signIn('b.de', 'a', 'b');
    const [a, b] = m.state().accounts;
    m.useChatStore.getState().mergeMessages('assistent', [MESSAGE]);
    m.useMeStore.setState({ me: ME });
    const api = m.getApi();
    handler = (c) => (c.url.startsWith('https://a.de') ? { status: 401, body: { error: 'x', code: 'unauthorized' } } : { status: 200, body: ME });
    calls.length = 0;
    const other = m.getApiFor(a.id)!;
    expect(other.authHeaders()).toEqual({ authorization: 'Bearer tok-1' });
    await expect(other.me()).rejects.toMatchObject({ status: 401 });
    expect(m.state()).toMatchObject({ status: 'signedIn', activeId: b.id, token: 'tok-2', signedOutReason: null });
    expect(m.state().accounts[0]).toMatchObject({ id: a.id, token: null, expired: true });
    expect(m.state().accounts[1]).toEqual(b);
    expect(m.useChatStore.getState().chats).not.toEqual({});
    expect(m.useMeStore.getState().me).toEqual(ME);
    expect(m.getApi()).toBe(api);
    await expect(m.getApi()!.me()).resolves.toEqual(ME);
    expect(m.getApiFor(a.id)).toBeNull();
    await tick();
    expect(m.stored(`agenthelper.account.${a.id}`)).toMatchObject({ token: null, expired: true });
    expect(m.index()!.activeId).toBe(b.id);
  });

  it('ignoriert ein spätes 401 einer alten Sitzung nach neuem Login', async () => {
    const { useSession, getApi } = load();
    await useSession.getState().signIn('x.de', 'a', 'b');
    const oldApi = getApi()!;
    handler = (c) => (c.url.endsWith('/auth/login') ? { status: 200, body: { token: 'neu', expiresAt: EXPIRES, user: USER } } : { status: 401, body: { error: 'x', code: 'unauthorized' } });
    await useSession.getState().signIn('x.de', 'a', 'b');
    await oldApi.me().catch(() => undefined);
    expect(useSession.getState()).toMatchObject({ status: 'signedIn', token: 'neu' });
    expect(useSession.getState().accounts[0].expired).toBeUndefined();
  });

  it('verwirft Antworten, die erst nach dem Abmelden eintreffen', async () => {
    const { useSession, getApi } = load();
    await useSession.getState().signIn('x.de', 'a', 'b');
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

describe('getApiFor', () => {
  beforeEach(() => load().SecureStore.__store.clear());

  it('unbekanntes Konto: null; aktives Konto: derselbe Client wie getApi(); anderes Konto: dessen Token, gecacht', async () => {
    const m = load();
    await m.useSession.getState().signIn('a.de', 'a', 'b');
    await m.useSession.getState().signIn('b.de', 'a', 'b');
    const [a, b] = m.state().accounts;
    expect(m.getApiFor('gibt-es-nicht')).toBeNull();
    expect(m.getApiFor(b.id)).toBe(m.getApi());
    const other = m.getApiFor(a.id)!;
    expect(other.baseUrl).toBe('https://a.de');
    expect(m.getApiFor(a.id)).toBe(other);
    // Nach neuem Login dort gilt das neue Token
    await m.useSession.getState().signIn('a.de', 'a', 'b');
    await m.useSession.getState().switchAccount(b.id);
    expect(m.getApiFor(a.id)!.authHeaders()).toEqual({ authorization: 'Bearer tok-3' });
  });

  it('Antworten für ein anderes Konto kommen an, auch wenn inzwischen gewechselt wurde', async () => {
    const m = load();
    await m.useSession.getState().signIn('a.de', 'a', 'b');
    await m.useSession.getState().signIn('b.de', 'a', 'b');
    const [a] = m.state().accounts;
    handler = () => ({ status: 200, body: ME });
    const pending = m.getApiFor(a.id)!.me();
    await m.useSession.getState().switchAccount(a.id);
    await expect(pending).resolves.toEqual(ME);
  });
});

describe('Demo-Modus', () => {
  beforeEach(() => load().SecureStore.__store.clear());

  it('startet ohne Netz: Demo-Konto, Demo-Client', async () => {
    const m = load();
    await m.useSession.getState().startDemo();
    expect(m.state()).toMatchObject({ status: 'signedIn', baseUrl: 'demo://agenthelper', token: 'demo', activeId: 'demo' });
    expect(m.state().accounts).toEqual([expect.objectContaining({ id: 'demo', label: 'Demo', baseUrl: 'demo://agenthelper' })]);
    expect((m.getApi() as { demo?: boolean }).demo).toBe(true);
    expect(m.index()).toEqual({ activeId: 'demo', ids: ['demo'] });
    expect(calls).toHaveLength(0);
  });

  it('neben einem echten Konto: wechseln hin und zurück, die Demo gibt es nur einmal', async () => {
    const m = load();
    await m.useSession.getState().signIn('x.de', 'a', 'b');
    const real = m.state().accounts[0];
    await m.useSession.getState().startDemo();
    expect(m.state().accounts.map((a) => a.id)).toEqual([real.id, 'demo']);
    expect(m.state().activeId).toBe('demo');
    const demoMe = await m.getApi()!.me();
    expect(demoMe.user.id).toBe('demo');

    await m.useSession.getState().switchAccount(real.id);
    expect(m.state()).toMatchObject({ status: 'signedIn', baseUrl: 'https://x.de', token: 'tok-1' });
    expect((m.getApi() as { demo?: boolean }).demo).toBeUndefined();
    // Die Demo lässt sich auch im Hintergrund abfragen (Server-Menü)
    expect((m.getApiFor('demo') as { demo?: boolean }).demo).toBe(true);

    await m.useSession.getState().startDemo();
    expect(m.state().accounts.map((a) => a.id)).toEqual([real.id, 'demo']);
    expect(m.state().activeId).toBe('demo');
    expect(logouts()).toHaveLength(0);
  });

  it('jede neu gestartete Demo beginnt mit frischem Client, auch wenn die Demo schon läuft', async () => {
    const m = load();
    await m.useSession.getState().startDemo();
    const first = m.getApi();
    m.useChatStore.getState().mergeMessages('assistent', [MESSAGE]);
    await m.useSession.getState().startDemo();
    expect(m.getApi()).not.toBe(first);
    expect(m.useChatStore.getState().chats).toEqual({});
  });

  it('Demo abmelden: zurück zum echten Konto, ohne Server-Aufruf', async () => {
    const m = load();
    await m.useSession.getState().signIn('x.de', 'a', 'b');
    await m.useSession.getState().startDemo();
    calls.length = 0;
    await m.useSession.getState().signOut();
    expect(m.state()).toMatchObject({ status: 'signedIn', baseUrl: 'https://x.de' });
    expect(m.state().accounts).toHaveLength(1);
    expect(calls).toHaveLength(0);
  });
});

describe('deviceLabel', () => {
  it('nutzt den Gerätenamen', () => {
    expect(load().deviceLabel()).toBe('Test-Gerät');
  });
});
