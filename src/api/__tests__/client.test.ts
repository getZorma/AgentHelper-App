import {
  ApiError,
  checkServer,
  createApiClient,
  fetchServerInfo,
  hostOf,
  isInsecureRemoteUrl,
  isServerOutdated,
  login,
  normalizeBaseUrl,
  serverIncompatibility,
} from '../client';

describe('normalizeBaseUrl', () => {
  it.each([
    ['agenthelper.firma.de', 'https://agenthelper.firma.de'],
    ['  agenthelper.firma.de  ', 'https://agenthelper.firma.de'],
    ['https://agenthelper.firma.de/', 'https://agenthelper.firma.de'],
    ['https://agenthelper.firma.de///', 'https://agenthelper.firma.de'],
    ['https://agenthelper.firma.de/api/app/v1', 'https://agenthelper.firma.de'],
    ['https://agenthelper.firma.de/api/app/v1/', 'https://agenthelper.firma.de'],
    ['agenthelper.firma.de/api/app/v1', 'https://agenthelper.firma.de'],
    ['https://agenthelper.firma.de/api/app', 'https://agenthelper.firma.de'],
    ['HTTPS://AgentHelper.Firma.DE', 'https://agenthelper.firma.de'],
    ['Agenthelper.Firma.de:8443', 'https://agenthelper.firma.de:8443'],
    ['https://firma.de/agenthelper/', 'https://firma.de/agenthelper'],
    ['https://firma.de/agenthelper/api/app/v1', 'https://firma.de/agenthelper'],
    ['https://firma.de/Pfad', 'https://firma.de/Pfad'],
    ['http://192.168.1.20:8787', 'http://192.168.1.20:8787'],
    ['192.168.1.20:8787', 'https://192.168.1.20:8787'],
    ['http://localhost:8787/', 'http://localhost:8787'],
    ['localhost:8787', 'https://localhost:8787'],
    ['http://localhost:8787/api/app/v1', 'http://localhost:8787'],
    ['//agenthelper.firma.de', 'https://agenthelper.firma.de'],
    ['https://agenthelper.firma.de/?x=1#y', 'https://agenthelper.firma.de'],
    ['https://agenthelper.firma.de/API/APP/V1', 'https://agenthelper.firma.de'],
  ])('%j → %j', (input, expected) => {
    expect(normalizeBaseUrl(input)).toBe(expected);
  });

  it('gibt bei leerer Eingabe einen leeren String zurück', () => {
    expect(normalizeBaseUrl('')).toBe('');
    expect(normalizeBaseUrl('   ')).toBe('');
  });

  it('ist idempotent', () => {
    for (const input of ['Foo.de/api/app/v1/', 'http://10.0.0.1:80/', 'x.de']) {
      const once = normalizeBaseUrl(input);
      expect(normalizeBaseUrl(once)).toBe(once);
    }
  });
});

describe('hostOf / isInsecureRemoteUrl', () => {
  it('extrahiert den Host', () => {
    expect(hostOf('https://Foo.de:8443/x')).toBe('foo.de');
    expect(hostOf('http://192.168.1.1:80')).toBe('192.168.1.1');
    expect(hostOf('kaputt')).toBe('');
  });

  it('warnt nur bei http zu nicht-lokalen Adressen', () => {
    expect(isInsecureRemoteUrl('https://firma.de')).toBe(false);
    expect(isInsecureRemoteUrl('http://firma.de')).toBe(true);
    expect(isInsecureRemoteUrl('http://localhost:8787')).toBe(false);
    expect(isInsecureRemoteUrl('http://127.0.0.1:8787')).toBe(false);
    expect(isInsecureRemoteUrl('http://192.168.0.5')).toBe(false);
    expect(isInsecureRemoteUrl('http://10.1.2.3')).toBe(false);
    expect(isInsecureRemoteUrl('http://172.20.0.1')).toBe(false);
    expect(isInsecureRemoteUrl('http://172.32.0.1')).toBe(true);
    expect(isInsecureRemoteUrl('http://intranet')).toBe(false);
    expect(isInsecureRemoteUrl('http://8.8.8.8')).toBe(true);
    // Domainnamen, die nur wie lokale Adressen anfangen, sind nicht lokal
    expect(isInsecureRemoteUrl('http://10.evil.com')).toBe(true);
    expect(isInsecureRemoteUrl('http://192.168.evil.example')).toBe(true);
    expect(isInsecureRemoteUrl('http://127.0.0.1.attacker.net')).toBe(true);
    expect(isInsecureRemoteUrl('http://999.1.1.1')).toBe(true);
  });
});

// --- gemocktes fetch -----------------------------------------------------------------------------------------------

type FetchCall = { url: string; init: RequestInit & { headers: Record<string, string> } };
let calls: FetchCall[];
const realFetch = globalThis.fetch;

function respond(status: number, body?: unknown, raw?: string): Response {
  const text = raw ?? (body === undefined ? '' : JSON.stringify(body));
  return {
    ok: status >= 200 && status < 300,
    status,
    text: async () => text,
    json: async () => JSON.parse(text),
  } as unknown as Response;
}

function mockFetch(handler: (url: string, init: FetchCall['init']) => Response | Promise<Response>) {
  calls = [];
  globalThis.fetch = jest.fn(async (url: any, init: any) => {
    calls.push({ url: String(url), init });
    return handler(String(url), init);
  }) as unknown as typeof fetch;
}

afterEach(() => {
  globalThis.fetch = realFetch;
  jest.useRealTimers();
});

describe('Anfragen', () => {
  it('fetchServerInfo ruft /info unter normalisierter URL auf', async () => {
    mockFetch(() => respond(200, { product: 'AgentHelper', apiVersion: 1 }));
    const info = await fetchServerInfo('Agenthelper.firma.de/api/app/v1/');
    expect(info.product).toBe('AgentHelper');
    expect(calls[0].url).toBe('https://agenthelper.firma.de/api/app/v1/info');
    expect(calls[0].init.method).toBe('GET');
  });

  it('login sendet JSON ohne Authorization', async () => {
    mockFetch(() => respond(200, { token: 't', expiresAt: 'x', user: { id: '1', displayName: 'A', email: 'a@b.de' } }));
    const res = await login('http://localhost:8787/', { username: 'a@b.de', password: 'pw', deviceName: 'Test', platform: 'ios' });
    expect(res.token).toBe('t');
    expect(calls[0].url).toBe('http://localhost:8787/api/app/v1/auth/login');
    expect(calls[0].init.method).toBe('POST');
    expect(calls[0].init.headers['content-type']).toBe('application/json');
    expect(calls[0].init.headers.authorization).toBeUndefined();
    expect(JSON.parse(calls[0].init.body as string)).toEqual({ username: 'a@b.de', password: 'pw', deviceName: 'Test', platform: 'ios' });
  });

  it('createApiClient setzt Bearer-Token und baut URLs', async () => {
    mockFetch(() => respond(200, { messages: [], hasMore: false }));
    const api = createApiClient({ baseUrl: 'localhost:8787/api/app/v1/', token: 'abc' });
    expect(api.baseUrl).toBe('https://localhost:8787');
    expect(api.authHeaders()).toEqual({ authorization: 'Bearer abc' });
    expect(api.speechUrl('12')).toBe('https://localhost:8787/api/app/v1/messages/12/speech');
    expect(api.audioUrl('a b')).toBe('https://localhost:8787/api/app/v1/audio/a%20b');
    await api.listMessages({ before: '100', limit: 20 });
    await api.listMessages({ after: '5' });
    await api.listMessages();
    await api.listMessages({ agent: 'it support', after: '7' });
    expect(calls.map((c) => c.url)).toEqual([
      'https://localhost:8787/api/app/v1/messages?before=100&limit=20',
      'https://localhost:8787/api/app/v1/messages?after=5',
      'https://localhost:8787/api/app/v1/messages',
      'https://localhost:8787/api/app/v1/messages?agent=it%20support&after=7',
    ]);
    expect(calls[0].init.headers.authorization).toBe('Bearer abc');
  });

  it('sendMessage, setAgent und decideConfirmation senden den richtigen Body', async () => {
    mockFetch(() => respond(200, {}));
    const api = createApiClient({ baseUrl: 'http://x.test', token: 't' });
    await api.sendMessage({ text: 'Hallo', clientId: 'c1' });
    await api.sendMessage({ text: 'Hi', clientId: 'c2', agent: 'buchhaltung' });
    await api.setAgent('it-support');
    await api.setAgent(null);
    await api.decideConfirmation('conf/1', 'approve');
    expect(calls.map((c) => [c.init.method, c.url.replace('http://x.test/api/app/v1', ''), c.init.body])).toEqual([
      ['POST', '/messages', JSON.stringify({ text: 'Hallo', clientId: 'c1' })],
      ['POST', '/messages', JSON.stringify({ text: 'Hi', clientId: 'c2', agent: 'buchhaltung' })],
      ['POST', '/agent', JSON.stringify({ slug: 'it-support' })],
      ['POST', '/agent', JSON.stringify({ slug: null })],
      ['POST', '/confirmations/conf%2F1', JSON.stringify({ decision: 'approve' })],
    ]);
  });

  it('logout behandelt 204 ohne Body', async () => {
    mockFetch(() => respond(204));
    const api = createApiClient({ baseUrl: 'http://x.test', token: 't' });
    await expect(api.logout()).resolves.toBeUndefined();
    expect(calls[0].url).toBe('http://x.test/api/app/v1/auth/logout');
    expect(calls[0].init.method).toBe('POST');
  });

  it('sendAudio / transcribe senden multipart mit den Feldern des Vertrags (ohne Content-Type-Header)', async () => {
    // React Native hängt Datei-Referenzen ({ uri, name, type }) an – im Test zeichnet ein Fake-FormData die Teile auf.
    const RealFormData = globalThis.FormData;
    class RecordingFormData {
      _parts: [string, unknown][] = [];
      append(k: string, v: unknown) {
        this._parts.push([k, v]);
      }
    }
    globalThis.FormData = RecordingFormData as unknown as typeof FormData;
    try {
      await runMultipart();
    } finally {
      globalThis.FormData = RealFormData;
    }
  });

  async function runMultipart() {
    mockFetch(() => respond(200, { text: 'x' }));
    const api = createApiClient({ baseUrl: 'http://x.test', token: 't' });
    const file = { uri: 'file:///a.m4a', mimeType: 'audio/mp4', name: 'a.m4a' };
    await api.sendAudio({ file, kind: 'recording', clientId: 'c1', durationMs: 5300.4, note: '  Fass zusammen  ' });
    await api.sendAudio({ file, kind: 'voice', clientId: 'c2', durationMs: 1000, note: '   ', agent: 'buchhaltung' });
    await api.transcribe(file);
    const [a, b, c] = calls;
    expect(a.url).toBe('http://x.test/api/app/v1/audio');
    expect(a.init.headers['content-type']).toBeUndefined();
    expect(a.init.headers.authorization).toBe('Bearer t');
    const parts = (form: any) => Object.fromEntries((form._parts ?? []).map(([k, v]: [string, unknown]) => [k, v]));
    const fa = a.init.body as any;
    expect(parts(fa)).toMatchObject({ kind: 'recording', clientId: 'c1', durationMs: '5300', note: 'Fass zusammen' });
    expect(parts(fa).file).toEqual({ uri: 'file:///a.m4a', name: 'a.m4a', type: 'audio/mp4' });
    expect(parts(b.init.body)).not.toHaveProperty('note');
    expect(parts(b.init.body)).toMatchObject({ agent: 'buchhaltung' });
    expect(parts(fa)).not.toHaveProperty('agent');
    expect(c.url).toBe('http://x.test/api/app/v1/transcribe');
    expect(Object.keys(parts(c.init.body))).toEqual(['file']);
  }
});

describe('Fehlerabbildung', () => {
  it('bildet Fehlerantworten auf ApiError mit status, code und deutscher Meldung ab', async () => {
    mockFetch(() => respond(401, { error: 'Benutzername oder Passwort stimmt nicht.', code: 'invalid_credentials' }));
    const err = await login('x.test', { username: 'a', password: 'b', deviceName: 'd', platform: 'ios' }).catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(401);
    expect(err.code).toBe('invalid_credentials');
    expect(err.message).toBe('Benutzername oder Passwort stimmt nicht.');
    expect(err.kind).toBe('http');
  });

  it.each([
    [429, 'rate_limited'],
    [403, 'app_disabled'],
    [409, 'speech_not_configured'],
    [413, 'audio_too_large'],
    [415, 'audio_unsupported'],
    [422, 'empty_transcript'],
    [409, 'in_progress'],
    [404, 'not_found'],
    [500, 'internal'],
  ])('Status %i mit code %s', async (status, code) => {
    mockFetch(() => respond(status, { error: 'Text', code }));
    const err = await createApiClient({ baseUrl: 'http://x.test', token: 't' }).me().catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect([err.status, err.code]).toEqual([status, code]);
  });

  it('nutzt eine Standardmeldung, wenn der Body kein JSON ist (z. B. Proxy-Fehlerseite)', async () => {
    mockFetch(() => respond(502, undefined, '<html>Bad Gateway</html>'));
    const err = await createApiClient({ baseUrl: 'http://x.test', token: 't' }).me().catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(502);
    expect(err.code).toBeUndefined();
    expect(err.message).toMatch(/502/);
  });

  it('meldet Netzwerkfehler als status 0 / kind network', async () => {
    mockFetch(() => {
      throw new TypeError('Network request failed');
    });
    const err = await createApiClient({ baseUrl: 'http://x.test', token: 't' }).me().catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect([err.status, err.kind]).toEqual([0, 'network']);
  });

  it('meldet 200 mit Nicht-JSON als invalid_response', async () => {
    mockFetch(() => respond(200, undefined, '<html>Login</html>'));
    const err = await fetchServerInfo('http://x.test').catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.kind).toBe('invalid_response');
  });

  it('bricht auf Wunsch ab (aborted, name AbortError)', async () => {
    mockFetch((_url, init) => new Promise<Response>((_res, rej) => init.signal!.addEventListener('abort', () => rej(new Error('abort')))));
    const ctrl = new AbortController();
    const api = createApiClient({ baseUrl: 'http://x.test', token: 't' });
    const p = api.sendMessage({ text: 'a', clientId: 'c' }, ctrl.signal).catch((e) => e);
    ctrl.abort();
    const err = await p;
    expect(err).toBeInstanceOf(ApiError);
    expect([err.kind, err.name]).toEqual(['aborted', 'AbortError']);
    const already = await api.sendMessage({ text: 'a', clientId: 'c' }, ctrl.signal).catch((e) => e);
    expect(already.kind).toBe('aborted');
  });

  it('meldet Zeitüberschreitung (kind timeout)', async () => {
    jest.useFakeTimers();
    mockFetch((_url, init) => new Promise<Response>((_res, rej) => init.signal!.addEventListener('abort', () => rej(new Error('abort')))));
    const p = createApiClient({ baseUrl: 'http://x.test', token: 't' }).me().catch((e) => e);
    await jest.advanceTimersByTimeAsync(31_000);
    const err = await p;
    expect([err.status, err.kind]).toEqual([0, 'timeout']);
  });
});

describe('401 → onUnauthorized', () => {
  it('ruft onUnauthorized bei 401 unauthorized und wirft trotzdem', async () => {
    mockFetch(() => respond(401, { error: 'Bitte melde dich neu an.', code: 'unauthorized' }));
    const onUnauthorized = jest.fn();
    const api = createApiClient({ baseUrl: 'http://x.test', token: 't', onUnauthorized });
    await expect(api.me()).rejects.toMatchObject({ status: 401, code: 'unauthorized' });
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it('ruft onUnauthorized nicht bei anderen Fehlern', async () => {
    const onUnauthorized = jest.fn();
    const api = createApiClient({ baseUrl: 'http://x.test', token: 't', onUnauthorized });
    for (const [status, code] of [[403, 'app_disabled'], [500, 'internal'], [429, 'rate_limited']] as const) {
      mockFetch(() => respond(status, { error: 'x', code }));
      await api.me().catch(() => undefined);
    }
    mockFetch(() => {
      throw new TypeError('offline');
    });
    await api.me().catch(() => undefined);
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it('login mit falschen Zugangsdaten (invalid_credentials) meldet nicht ab', async () => {
    mockFetch(() => respond(401, { error: 'x', code: 'invalid_credentials' }));
    await expect(login('http://x.test', { username: 'a', password: 'b', deviceName: 'd', platform: 'ios' })).rejects.toMatchObject({ code: 'invalid_credentials' });
  });
});

describe('checkServer', () => {
  const info = { product: 'AgentHelper', apiVersion: 1, serverVersion: '1', appEnabled: true, features: {} };

  it('akzeptiert einen passenden Server', async () => {
    mockFetch(() => respond(200, info));
    expect(await checkServer('http://x.test')).toMatchObject({ ok: true });
  });

  it.each([
    ['fremdes Produkt', { ...info, product: 'Nextcloud' }, 'not_agenthelper'],
    ['andere API-Version', { ...info, apiVersion: 2 }, 'version_mismatch'],
    ['App abgeschaltet', { ...info, appEnabled: false }, 'app_disabled'],
    ['Server zu alt (ohne Chats je Agent)', { ...info, serverVersion: '0.11.3' }, 'version_mismatch'],
  ])('%s', async (_name, body, reason) => {
    mockFetch(() => respond(200, body));
    expect(await checkServer('http://x.test')).toMatchObject({ ok: false, reason });
  });

  it('unterscheidet nicht erreichbar von „kein AgentHelper“', async () => {
    mockFetch(() => {
      throw new TypeError('offline');
    });
    expect(await checkServer('http://x.test')).toMatchObject({ ok: false, reason: 'unreachable' });
    mockFetch(() => respond(404, { error: 'nope' }));
    expect(await checkServer('http://x.test')).toMatchObject({ ok: false, reason: 'not_agenthelper' });
    mockFetch(() => respond(200, undefined, '<html></html>'));
    expect(await checkServer('http://x.test')).toMatchObject({ ok: false, reason: 'not_agenthelper' });
    mockFetch(() => respond(503, { error: 'x' }));
    expect(await checkServer('http://x.test')).toMatchObject({ ok: false, reason: 'unreachable' });
  });
});

describe('Server-Version', () => {
  it.each([
    ['0.11.9', true],
    ['v0.11.0', true],
    ['0.9', true],
    ['0.12.0', false],
    ['0.12.1-rc.1', false],
    ['1.4.0-mock', false],
    ['1', false],
    ['dev', false],
    ['', false],
    [undefined, false],
  ])('%s → zu alt: %s', (version, outdated) => {
    expect(isServerOutdated(version)).toBe(outdated);
  });

  it('unterscheidet zu alten Server und zu alte App', () => {
    expect(serverIncompatibility({ apiVersion: 1, serverVersion: '0.12.0' })).toBeNull();
    expect(serverIncompatibility({ apiVersion: 1, serverVersion: '0.10.1' })).toBe('serverTooOld');
    expect(serverIncompatibility({ apiVersion: 0, serverVersion: '0.12.0' })).toBe('serverTooOld');
    expect(serverIncompatibility({ apiVersion: 2, serverVersion: '0.20.0' })).toBe('appTooOld');
  });
});
