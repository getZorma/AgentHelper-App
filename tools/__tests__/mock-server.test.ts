/**
 * @jest-environment node
 *
 * Vertragstests gegen den echten Mock-Server (eigener Prozess). Dient zugleich als ausführbare Spezifikation von
 * docs/api-contract.md: Jede Antwortform wird hier geprüft.
 */
import { type MockProcess, spawnMock } from './helpers/spawn-mock';

const PREFIX = '/api/app/v1';
const DEMO = { username: 'demo@zorma.test', password: 'demo-passwort', deviceName: 'Test', platform: 'web' };

jest.setTimeout(30_000);

let mock: MockProcess;
let api: string;

beforeAll(async () => {
  mock = await spawnMock({ MOCK_USERS: 'anna@firma.de:geheim:Anna Muster', MOCK_RATE_LIMIT_SECONDS: '60' });
  api = mock.baseUrl + PREFIX;
});
afterAll(async () => {
  await mock.stop();
});
beforeEach(async () => {
  await fetch(`${mock.baseUrl}/__mock/reset`, { method: 'POST' });
});

// ── Hilfen ──

type Json = any;

async function call(path: string, init: RequestInit & { token?: string; json?: unknown } = {}) {
  const { token, json, headers, ...rest } = init;
  const res = await fetch(api + path, {
    ...rest,
    headers: {
      ...(json !== undefined ? { 'content-type': 'application/json' } : null),
      ...(token ? { authorization: `Bearer ${token}` } : null),
      ...(headers as Record<string, string> | undefined),
    },
    body: json !== undefined ? JSON.stringify(json) : rest.body,
  });
  const text = await res.text();
  let body: Json = undefined;
  if (text) {
    try {
      body = JSON.parse(text);
    } catch {
      body = text;
    }
  }
  return { status: res.status, headers: res.headers, body };
}

async function loginAs(user: { username: string; password: string } = DEMO) {
  const r = await call('/auth/login', { method: 'POST', json: { ...DEMO, ...user } });
  expect(r.status).toBe(200);
  return r.body.token as string;
}

function expectError(r: { status: number; body: Json }, status: number, code: string) {
  expect(r.status).toBe(status);
  expect(r.body.code).toBe(code);
  expect(typeof r.body.error).toBe('string');
  expect(r.body.error.length).toBeGreaterThan(0);
  expect(Object.keys(r.body).sort()).toEqual(['code', 'error']);
}

const isIso = (v: unknown) => typeof v === 'string' && !Number.isNaN(Date.parse(v)) && new Date(v).toISOString() === v;

function expectMessage(m: Json) {
  expect(typeof m.id).toBe('string');
  expect(m.id).toMatch(/^\d+$/);
  expect(['user', 'assistant']).toContain(m.role);
  expect(typeof m.text).toBe('string');
  expect(isIso(m.createdAt)).toBe(true);
  if (m.agent !== null) {
    expect(Object.keys(m.agent).sort()).toEqual(['name', 'slug']);
  }
  expect(Array.isArray(m.sources)).toBe(true);
  for (const s of m.sources) {
    expect(typeof s.title).toBe('string');
    expect(s.uri === null || typeof s.uri === 'string').toBe(true);
    expect(typeof s.space).toBe('string');
  }
  if (m.audio !== null) {
    expect(typeof m.audio.id).toBe('string');
    expect(Number.isInteger(m.audio.durationMs)).toBe(true);
    expect(['voice', 'recording']).toContain(m.audio.kind);
    expect(typeof m.audio.transcript).toBe('string');
  }
  expect(Array.isArray(m.confirmations)).toBe(true);
  for (const c of m.confirmations) {
    const keys = Object.keys(c).filter((k) => k !== 'alwaysLabel').sort();
    expect(keys).toEqual(['approveLabel', 'denyLabel', 'expiresAt', 'id', 'text']);
    if ('alwaysLabel' in c) expect(c.alwaysLabel).toBe('Immer erlauben');
    expect(isIso(c.expiresAt)).toBe(true);
  }
  expect(Object.keys(m).sort()).toEqual(['agent', 'audio', 'clientId', 'confirmations', 'createdAt', 'id', 'role', 'sources', 'text']);
  // clientId nur an Nutzernachrichten, Agent nur an Antworten
  if (m.role === 'assistant') expect(m.clientId).toBeNull();
  if (m.role === 'user') expect(m.agent).toBeNull();
}

function expectFeatures(f: Json) {
  expect(Object.keys(f).sort()).toEqual(['maxAudioBytes', 'maxAudioSeconds', 'speechToText', 'textToSpeech']);
  expect(typeof f.speechToText).toBe('boolean');
  expect(typeof f.textToSpeech).toBe('boolean');
  expect(typeof f.maxAudioSeconds).toBe('number');
  expect(typeof f.maxAudioBytes).toBe('number');
}

function expectSendResult(r: Json, clientId: string) {
  expect(r.clientId).toBe(clientId);
  expectMessage(r.userMessage);
  expect(r.userMessage.role).toBe('user');
  expect(r.replies.length).toBeGreaterThanOrEqual(1);
  r.replies.forEach((m: Json) => {
    expectMessage(m);
    expect(m.role).toBe('assistant');
  });
}

let counter = 0;
const newClientId = () => `client-${Date.now()}-${++counter}`;

async function send(token: string, text: string, clientId = newClientId()) {
  return call('/messages', { method: 'POST', token, json: { text, clientId } });
}

function audioForm(fields: Record<string, string>, opts: { type?: string; bytes?: number; omitFile?: boolean } = {}) {
  const form = new FormData();
  if (!opts.omitFile) {
    form.append('file', new Blob([new Uint8Array(opts.bytes ?? 2048).fill(7)], { type: opts.type ?? 'audio/mp4' }), 'aufnahme.m4a');
  }
  for (const [k, v] of Object.entries(fields)) form.append(k, v);
  return form;
}

// ── Info, CORS ──

describe('GET /info', () => {
  it('liefert Produkt, Version und Features ohne Anmeldung', async () => {
    const r = await call('/info');
    expect(r.status).toBe(200);
    expect(r.body.product).toBe('AgentHelper');
    expect(r.body.apiVersion).toBe(1);
    expect(typeof r.body.serverVersion).toBe('string');
    expect(r.body.appEnabled).toBe(true);
    expectFeatures(r.body.features);
    expect(r.body.features.speechToText).toBe(true);
    expect(r.body.features.textToSpeech).toBe(true);
    expect(r.headers.get('content-type')).toContain('application/json');
  });

  it('setzt CORS-Header und beantwortet OPTIONS', async () => {
    const r = await call('/messages', { method: 'OPTIONS' });
    expect(r.status).toBe(204);
    expect(r.headers.get('access-control-allow-origin')).toBe('*');
    expect(r.headers.get('access-control-allow-headers')).toBe('authorization, content-type, range');
    expect(r.headers.get('access-control-expose-headers')).toBe('content-range, accept-ranges');
    expect(r.headers.get('access-control-allow-methods')).toBe('GET, POST, DELETE, OPTIONS');
    const info = await call('/info');
    expect(info.headers.get('access-control-allow-origin')).toBe('*');
    const err = await call('/me');
    expect(err.headers.get('access-control-allow-origin')).toBe('*');
  });

  it('antwortet auf unbekannte Pfade mit 404 not_found', async () => {
    const token = await loginAs();
    expectError(await call('/gibt-es-nicht', { token }), 404, 'not_found');
    expectError(await call('/messages/1/unbekannt', { token }), 404, 'not_found');
  });
});

// ── Login ──

describe('POST /auth/login', () => {
  it('meldet an und liefert Token (≥ 32 Byte base64url), Ablauf (~90 Tage) und Nutzer', async () => {
    const r = await call('/auth/login', { method: 'POST', json: DEMO });
    expect(r.status).toBe(200);
    expect(Object.keys(r.body).sort()).toEqual(['expiresAt', 'token', 'user']);
    expect(r.body.token).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(Buffer.from(r.body.token, 'base64url').length).toBeGreaterThanOrEqual(32);
    expect(isIso(r.body.expiresAt)).toBe(true);
    const days = (Date.parse(r.body.expiresAt) - Date.now()) / 86_400_000;
    expect(days).toBeGreaterThan(89);
    expect(days).toBeLessThanOrEqual(90.1);
    expect(Object.keys(r.body.user).sort()).toEqual(['displayName', 'email', 'id']);
    expect(r.body.user.email).toBe('demo@zorma.test');
  });

  it('trimmt Benutzernamen und ignoriert Groß-/Kleinschreibung', async () => {
    const r = await call('/auth/login', { method: 'POST', json: { ...DEMO, username: '  Demo@Zorma.TEST ' } });
    expect(r.status).toBe(200);
    expect(r.body.user.email).toBe('demo@zorma.test');
  });

  it('kennt weitere Nutzer aus MOCK_USERS', async () => {
    const r = await call('/auth/login', { method: 'POST', json: { ...DEMO, username: 'anna@firma.de', password: 'geheim' } });
    expect(r.status).toBe(200);
    expect(r.body.user.displayName).toBe('Anna Muster');
  });

  it('stellt pro Anmeldung ein neues Token aus', async () => {
    const a = await loginAs();
    const b = await loginAs();
    expect(a).not.toBe(b);
  });

  it('lehnt falsche Zugangsdaten mit 401 invalid_credentials ab', async () => {
    expectError(await call('/auth/login', { method: 'POST', json: { ...DEMO, password: 'falsch' } }), 401, 'invalid_credentials');
    expectError(await call('/auth/login', { method: 'POST', json: { ...DEMO, username: 'wer@niemand.de' } }), 401, 'invalid_credentials');
  });

  it('antwortet auf fehlende Felder mit 400 bad_request', async () => {
    expectError(await call('/auth/login', { method: 'POST', json: { username: 'demo@zorma.test' } }), 400, 'bad_request');
    expectError(await call('/auth/login', { method: 'POST', json: { ...DEMO, platform: 'blackberry' } }), 400, 'bad_request');
    expectError(await call('/auth/login', { method: 'POST', body: 'kein json', headers: { 'content-type': 'application/json' } }), 400, 'bad_request');
  });

  it('sperrt nach 5 Fehlversuchen mit 429 rate_limited (auch bei richtigem Passwort) – pro Benutzername', async () => {
    for (let i = 0; i < 5; i += 1) {
      expectError(await call('/auth/login', { method: 'POST', json: { ...DEMO, password: `falsch-${i}` } }), 401, 'invalid_credentials');
    }
    const blocked = await call('/auth/login', { method: 'POST', json: DEMO });
    expectError(blocked, 429, 'rate_limited');
    expect(Number(blocked.headers.get('retry-after'))).toBeGreaterThan(0);
    // anderer Nutzer ist nicht betroffen
    const other = await call('/auth/login', { method: 'POST', json: { ...DEMO, username: 'anna@firma.de', password: 'geheim' } });
    expect(other.status).toBe(200);
  });

  it('setzt den Fehlversuchszähler nach erfolgreicher Anmeldung zurück', async () => {
    for (let i = 0; i < 4; i += 1) await call('/auth/login', { method: 'POST', json: { ...DEMO, password: 'x' } });
    expect((await call('/auth/login', { method: 'POST', json: DEMO })).status).toBe(200);
    for (let i = 0; i < 4; i += 1) await call('/auth/login', { method: 'POST', json: { ...DEMO, password: 'x' } });
    expect((await call('/auth/login', { method: 'POST', json: DEMO })).status).toBe(200);
  });
});

// ── Authentifizierung ──

describe('Authentifizierung', () => {
  it.each([
    ['GET', '/me'],
    ['POST', '/agent'],
    ['GET', '/messages'],
    ['POST', '/messages'],
    ['POST', '/audio'],
    ['POST', '/transcribe'],
    ['GET', '/audio/abc'],
    ['GET', '/messages/1/speech'],
    ['POST', '/confirmations/abc'],
    ['POST', '/messages/1/report'],
    ['POST', '/auth/logout'],
  ])('%s %s ohne Token → 401 unauthorized', async (method, path) => {
    expectError(await call(path, { method }), 401, 'unauthorized');
  });

  it('lehnt ungültige Token ab', async () => {
    expectError(await call('/me', { token: 'quatsch' }), 401, 'unauthorized');
    expectError(await call('/me', { headers: { authorization: 'Basic abc' } }), 401, 'unauthorized');
  });

  it('beendet die Sitzung bei /auth/logout (204), danach 401', async () => {
    const token = await loginAs();
    const out = await call('/auth/logout', { method: 'POST', token });
    expect(out.status).toBe(204);
    expect(out.body).toBeUndefined();
    expectError(await call('/me', { token }), 401, 'unauthorized');
  });
});

// ── /me, /agent ──

describe('Chats je Agent', () => {
  it('trennt die Verläufe, liefert die letzte Nachricht je Agent und kennt nur echte Agenten', async () => {
    const token = await loginAs();
    const own = (await call('/messages?limit=200', { token })).body.messages.length;
    expect((await call('/messages?agent=it-support', { token })).body).toEqual({ messages: [], hasMore: false });
    const r = await call('/messages', { method: 'POST', token, json: { text: 'Drucker geht nicht', clientId: 'it-1', agent: 'it-support' } });
    expect(r.status).toBe(200);
    expect(r.body.replies[0].agent.slug).toBe('it-support');
    expect((await call('/messages?agent=it-support', { token })).body.messages.map((m: Json) => m.id)).toEqual([
      r.body.userMessage.id,
      r.body.replies[0].id,
    ]);
    expect((await call('/messages?limit=200', { token })).body.messages.length).toBe(own);
    const me = (await call('/me', { token })).body;
    expect(me.agents.find((a: Json) => a.slug === 'it-support').lastMessage).toMatchObject({ id: r.body.replies[0].id, role: 'assistant' });
    // Ohne Angabe: Chat des aktuellen Agenten
    await call('/agent', { method: 'POST', token, json: { slug: 'it-support' } });
    expect((await call('/messages', { token })).body.messages).toHaveLength(2);
    const unknown = await call('/messages?agent=gibt-es-nicht', { token });
    expect([unknown.status, unknown.body.code]).toEqual([404, 'not_found']);
    // Vorlesen und Melden finden die Antwort in jedem Chat
    expect((await call(`/messages/${r.body.replies[0].id}/report`, { method: 'POST', token, json: {} })).status).toBe(204);
  });
});

describe('GET /me und POST /agent', () => {
  it('liefert Nutzer, aktuellen Agenten, zwei Agenten und Features', async () => {
    const token = await loginAs();
    const r = await call('/me', { token });
    expect(r.status).toBe(200);
    expect(Object.keys(r.body).sort()).toEqual(['agents', 'currentAgent', 'features', 'user']);
    expect(r.body.user.email).toBe('demo@zorma.test');
    expect(r.body.agents.map((a: Json) => a.name)).toEqual(['Assistent', 'IT-Support']);
    for (const a of r.body.agents) {
      expect(Object.keys(a).sort()).toEqual(['description', 'lastMessage', 'name', 'personal', 'slug']);
      expect(typeof a.personal).toBe('boolean');
    }
    expect(r.body.currentAgent.slug).toBe('assistent');
    expect(Object.keys(r.body.currentAgent).sort()).toEqual(['description', 'name', 'slug']);
    expectFeatures(r.body.features);
  });

  it('wechselt den Agenten und setzt ihn mit slug null zurück', async () => {
    const token = await loginAs();
    const a = await call('/agent', { method: 'POST', token, json: { slug: 'it-support' } });
    expect(a.status).toBe(200);
    expect(a.body.currentAgent.slug).toBe('it-support');
    expect((await call('/me', { token })).body.currentAgent.name).toBe('IT-Support');
    const reply = await send(token, 'Hilfe mit dem Drucker');
    expect(reply.body.replies[0].agent).toEqual({ slug: 'it-support', name: 'IT-Support' });
    const b = await call('/agent', { method: 'POST', token, json: { slug: null } });
    expect(b.body.currentAgent.slug).toBe('assistent');
  });

  it('prüft das Feld slug', async () => {
    const token = await loginAs();
    expectError(await call('/agent', { method: 'POST', token, json: { slug: 'gibt-es-nicht' } }), 404, 'not_found');
    expectError(await call('/agent', { method: 'POST', token, json: {} }), 400, 'bad_request');
    expectError(await call('/agent', { method: 'POST', token, json: { slug: 5 } }), 400, 'bad_request');
  });
});

// ── Verlauf ──

describe('GET /messages', () => {
  it('liefert die letzten 50 aufsteigend, mit hasMore, und ältere Demo-Nachrichten (~60)', async () => {
    const token = await loginAs();
    const r = await call('/messages', { token });
    expect(r.status).toBe(200);
    expect(Object.keys(r.body).sort()).toEqual(['hasMore', 'messages']);
    expect(r.body.messages).toHaveLength(50);
    expect(r.body.hasMore).toBe(true);
    r.body.messages.forEach(expectMessage);
    const ids = r.body.messages.map((m: Json) => Number(m.id));
    expect([...ids].sort((a, b) => a - b)).toEqual(ids);
    const all = await call('/messages?limit=200', { token });
    expect(all.body.messages.length).toBeGreaterThanOrEqual(55);
    expect(all.body.hasMore).toBe(false);
  });

  it('paginiert mit before und limit lückenlos und ohne Duplikate (IDs wechseln von 2 auf 3 Stellen)', async () => {
    const token = await loginAs();
    const seen: string[] = [];
    let before: string | undefined;
    let pages = 0;
    for (;;) {
      const r = await call(`/messages?limit=20${before ? `&before=${before}` : ''}`, { token });
      expect(r.status).toBe(200);
      pages += 1;
      seen.unshift(...r.body.messages.map((m: Json) => m.id));
      before = r.body.messages[0]?.id;
      if (!r.body.hasMore) break;
      expect(r.body.messages).toHaveLength(20);
      expect(pages).toBeLessThan(20);
    }
    expect(new Set(seen).size).toBe(seen.length);
    const nums = seen.map(Number);
    expect([...nums].sort((a, b) => a - b)).toEqual(nums);
    for (let i = 1; i < nums.length; i += 1) expect(nums[i]).toBe(nums[i - 1] + 1);
    expect(seen.some((id) => id.length === 2)).toBe(false); // Seed startet bei 950 → 3 und 4 Stellen
    expect(seen.some((id) => id.length === 3)).toBe(true);
    expect(seen.some((id) => id.length === 4)).toBe(true);
  });

  it('liefert mit after nur neuere Nachrichten', async () => {
    const token = await loginAs();
    const first = await call('/messages?limit=1', { token });
    const lastId = first.body.messages[0].id;
    const none = await call(`/messages?after=${lastId}`, { token });
    expect(none.body).toEqual({ messages: [], hasMore: false });
    await send(token, 'Hallo');
    const some = await call(`/messages?after=${lastId}`, { token });
    expect(some.body.messages).toHaveLength(2);
    expect(some.body.messages.map((m: Json) => m.role)).toEqual(['user', 'assistant']);
    expect(some.body.hasMore).toBe(false);
    // hasMore in Blätterrichtung: mit after und kleinem limit gibt es noch neuere Nachrichten
    const page = await call(`/messages?after=${lastId}&limit=1`, { token });
    expect(page.body.messages.map((m: Json) => m.role)).toEqual(['user']);
    expect(page.body.hasMore).toBe(true);
  });

  it('trägt die clientId an der eigenen Nachricht (Zuordnung nach Abbruch)', async () => {
    const token = await loginAs();
    const clientId = newClientId();
    const r = await call('/messages', { method: 'POST', token, json: { text: 'Mit clientId', clientId } });
    expect(r.body.userMessage.clientId).toBe(clientId);
    expect(r.body.replies[0].clientId).toBeNull();
    const listed = await call(`/messages?limit=2`, { token });
    expect(listed.body.messages.map((m: Json) => m.clientId)).toEqual([clientId, null]);
  });

  it('begrenzt limit auf 200 und prüft Parameter', async () => {
    const token = await loginAs();
    expect((await call('/messages?limit=999', { token })).status).toBe(200);
    expectError(await call('/messages?limit=abc', { token }), 400, 'bad_request');
    expectError(await call('/messages?limit=0', { token }), 400, 'bad_request');
    expectError(await call('/messages?before=xyz', { token }), 400, 'bad_request');
  });

  it('trennt die Unterhaltungen der Nutzer', async () => {
    const t1 = await loginAs();
    const t2 = await loginAs({ username: 'anna@firma.de', password: 'geheim' });
    await send(t1, 'Nur für Demo');
    const mine = await call('/messages?limit=200', { token: t1 });
    const theirs = await call('/messages?limit=200', { token: t2 });
    expect(JSON.stringify(mine.body)).toContain('Nur für Demo');
    expect(JSON.stringify(theirs.body)).not.toContain('Nur für Demo');
  });
});

describe('POST /messages', () => {
  it('liefert clientId, userMessage und replies', async () => {
    const token = await loginAs();
    const clientId = newClientId();
    const r = await send(token, 'Wie geht es dir?', clientId);
    expect(r.status).toBe(200);
    expect(Object.keys(r.body).sort()).toEqual(['clientId', 'replies', 'userMessage']);
    expectSendResult(r.body, clientId);
    expect(r.body.userMessage.text).toBe('Wie geht es dir?');
    expect(r.body.replies[0].agent).toEqual({ slug: 'assistent', name: 'Assistent' });
    expect(Number(r.body.replies[0].id)).toBeGreaterThan(Number(r.body.userMessage.id));
    // erscheint im Verlauf
    const history = await call('/messages?limit=2', { token });
    expect(history.body.messages.map((m: Json) => m.id)).toEqual([r.body.userMessage.id, r.body.replies[0].id]);
  });

  it('ist über clientId idempotent (kein zweiter Lauf)', async () => {
    const token = await loginAs();
    const clientId = newClientId();
    const a = await send(token, 'Frage 1', clientId);
    const b = await send(token, 'Frage 1', clientId);
    expect(b.status).toBe(200);
    expect(b.body).toEqual(a.body);
    const all = await call('/messages?limit=200', { token });
    expect(all.body.messages.filter((m: Json) => m.text === 'Frage 1')).toHaveLength(1);
  });

  it('antwortet auf eine noch laufende clientId mit 409 in_progress', async () => {
    const slow = await spawnMock({ MOCK_DELAY_MS: '400' });
    try {
      const base = slow.baseUrl + PREFIX;
      const login = await (await fetch(`${base}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(DEMO) })).json();
      const post = () =>
        fetch(`${base}/messages`, {
          method: 'POST',
          headers: { 'content-type': 'application/json', authorization: `Bearer ${login.token}` },
          body: JSON.stringify({ text: 'langsam', clientId: 'dup' }),
        });
      const first = post();
      await new Promise((r) => setTimeout(r, 100));
      const second = await post();
      expect(second.status).toBe(409);
      expect((await second.json()).code).toBe('in_progress');
      expect((await first).status).toBe(200);
    } finally {
      await slow.stop();
    }
  });

  it('validiert text (1–20 000 Zeichen) und clientId', async () => {
    const token = await loginAs();
    expectError(await call('/messages', { method: 'POST', token, json: { text: '', clientId: 'x' } }), 400, 'bad_request');
    expectError(await call('/messages', { method: 'POST', token, json: { text: '   ', clientId: 'x' } }), 400, 'bad_request');
    expectError(await call('/messages', { method: 'POST', token, json: { text: 'a' } }), 400, 'bad_request');
    expectError(await call('/messages', { method: 'POST', token, json: { text: 'a'.repeat(20001), clientId: 'x' } }), 400, 'bad_request');
    expect((await call('/messages', { method: 'POST', token, json: { text: 'a'.repeat(20000), clientId: newClientId() } })).status).toBe(200);
  });

  it('antwortet auf „fehler“ mit 500 internal', async () => {
    const token = await loginAs();
    expectError(await send(token, 'Das ist ein Fehler'), 500, 'internal');
  });

  it('liefert Markdown, Listen, Code und Links in Antworten', async () => {
    const token = await loginAs();
    const texts: string[] = [];
    for (let i = 0; i < 6; i += 1) texts.push((await send(token, `Frage ${i}`)).body.replies[0].text);
    const joined = texts.join('\n');
    expect(joined).toMatch(/^- /m);
    expect(joined).toMatch(/^1\. /m);
    expect(joined).toContain('```');
    expect(joined).toMatch(/\[[^\]]+\]\(https:\/\/[^)]+\)/);
    expect(joined).toContain('**');
  });

  it('liefert bei „quelle“/„vpn“ Quellen', async () => {
    const token = await loginAs();
    for (const text of ['Wie komme ich ins VPN?', 'Nenn mir eine Quelle']) {
      const r = await send(token, text);
      expect(r.body.replies[0].sources.length).toBeGreaterThanOrEqual(1);
      expect(r.body.replies[0].sources[0]).toEqual({ title: 'VPN-Anleitung', uri: 'https://wiki.zorma.test/it/vpn', space: 'IT' });
      expect(r.body.replies[0].sources.some((s: Json) => s.uri === null)).toBe(true);
    }
  });

  it('beantwortet /agents ohne Agent; /agent wechselt im Agenten-Chat nicht', async () => {
    const token = await loginAs();
    const list = await send(token, '/agents');
    expect(list.body.replies[0].agent).toBeNull();
    expect(list.body.replies[0].text).toContain('IT-Support');
    const sw = await send(token, '/agent it-support');
    expect(sw.body.replies[0].agent).toBeNull();
    expect(sw.body.replies[0].text).toContain('eigenen Chat');
    expect((await call('/me', { token })).body.currentAgent.slug).toBe('assistent');
    // Anrede eines anderen Agenten beantwortet trotzdem der Agent dieses Chats
    const direct = await send(token, 'IT-Support, was gibt es Neues?');
    expect(direct.body.replies[0].agent.slug).toBe('assistent');
  });

});

// ── Bestätigungen ──

describe('POST /confirmations/:id', () => {
  async function askFor(token: string, text: string) {
    const r = await send(token, text);
    const conf = r.body.replies[0].confirmations[0];
    expect(conf).toBeDefined();
    return { reply: r.body.replies[0], conf };
  }

  it.each(['Bitte alles löschen', 'Starte den Server neu: Neustart'])('„%s“ löst eine Bestätigungsanfrage aus', async (text) => {
    const token = await loginAs();
    const { conf } = await askFor(token, text);
    expect(conf.approveLabel).toBe('Ausführen');
    expect(conf.denyLabel).toBe('Abbrechen');
    expect(Date.parse(conf.expiresAt)).toBeGreaterThan(Date.now());
  });

  it('führt bei approve aus: notice, settled approved, Antwort gespeichert; Anfrage verschwindet aus dem Verlauf', async () => {
    const token = await loginAs();
    const { reply, conf } = await askFor(token, 'lösche alles');
    const r = await call(`/confirmations/${conf.id}`, { method: 'POST', token, json: { decision: 'approve' } });
    expect(r.status).toBe(200);
    expect(Object.keys(r.body).sort()).toEqual(['notice', 'replies', 'settled']);
    expect(typeof r.body.notice).toBe('string');
    expect(r.body.settled).toBe('approved');
    expect(r.body.replies).toHaveLength(1);
    expectMessage(r.body.replies[0]);
    const history = await call(`/messages?limit=5`, { token });
    const stored = history.body.messages.find((m: Json) => m.id === reply.id);
    expect(stored.confirmations).toEqual([]);
    expect(history.body.messages.some((m: Json) => m.id === r.body.replies[0].id)).toBe(true);
  });

  it('bricht bei deny ab (settled denied)', async () => {
    const token = await loginAs();
    const { conf } = await askFor(token, 'neustart');
    const r = await call(`/confirmations/${conf.id}`, { method: 'POST', token, json: { decision: 'deny' } });
    expect(r.body.settled).toBe('denied');
    expect(r.body.replies).toHaveLength(1);
  });

  it('„Immer erlauben“: nur beim Neustart angeboten; always führt aus und fragt danach nicht mehr', async () => {
    const token = await loginAs();
    expect((await askFor(token, 'lösche alles')).conf.alwaysLabel).toBeUndefined();
    const { conf } = await askFor(token, 'neustart');
    expect(conf.alwaysLabel).toBe('Immer erlauben');
    const r = await call(`/confirmations/${conf.id}`, { method: 'POST', token, json: { decision: 'always' } });
    expect(r.body.settled).toBe('approved');
    expect(r.body.notice).toBe('Bestätigt – künftig ohne Rückfrage.');
    const next = await send(token, 'neustart');
    expect(next.body.replies[0].confirmations).toEqual([]);
    expect(next.body.replies[0].text).toContain('neu gestartet');
    // andere Personen werden weiter gefragt
    const other = await loginAs({ username: 'anna@firma.de', password: 'geheim' });
    expect((await askFor(other, 'neustart')).conf.alwaysLabel).toBe('Immer erlauben');
  });

  it('always ohne angebotenes „Immer erlauben“ wirkt wie approve', async () => {
    const token = await loginAs();
    const { conf } = await askFor(token, 'lösche alles');
    const r = await call(`/confirmations/${conf.id}`, { method: 'POST', token, json: { decision: 'always' } });
    expect(r.body).toMatchObject({ settled: 'approved', notice: 'Bestätigt.' });
    expect((await askFor(token, 'lösche alles')).conf).toBeDefined();
  });

  it('Text der Antwort = Zusammenfassung der Bestätigung (wie beim Server)', async () => {
    const token = await loginAs();
    const { reply, conf } = await askFor(token, 'lösche das Archiv');
    expect(reply.text).toBe(conf.text);
  });

  it('eine zweite Entscheidung ändert nichts und meldet das erste Ergebnis', async () => {
    const token = await loginAs();
    const { conf } = await askFor(token, 'neustart');
    await call(`/confirmations/${conf.id}`, { method: 'POST', token, json: { decision: 'approve' } });
    const again = await call(`/confirmations/${conf.id}`, { method: 'POST', token, json: { decision: 'deny' } });
    expect(again.status).toBe(200);
    expect(again.body).toEqual({ notice: 'Das wurde schon bestätigt.', settled: 'approved', replies: [] });
  });

  it('prüft ID und decision; unbekannte oder fremde Anfragen → 200 mit Hinweis, settled null', async () => {
    const token = await loginAs();
    expectError(await call('/confirmations/unbekannt', { method: 'POST', token, json: { decision: 'approve' } }), 404, 'not_found');
    const unknown = await call(`/confirmations/00000000-0000-4000-8000-000000000000`, { method: 'POST', token, json: { decision: 'approve' } });
    expect(unknown.status).toBe(200);
    expect(unknown.body).toEqual({ notice: 'Diese Anfrage gibt es nicht (mehr).', settled: null, replies: [] });
    const { conf } = await askFor(token, 'neustart');
    expectError(await call(`/confirmations/${conf.id}`, { method: 'POST', token, json: { decision: 'vielleicht' } }), 400, 'bad_request');
    // fremde Bestätigung
    const other = await loginAs({ username: 'anna@firma.de', password: 'geheim' });
    const foreign = await call(`/confirmations/${conf.id}`, { method: 'POST', token: other, json: { decision: 'approve' } });
    expect(foreign.body).toEqual({ notice: 'Diese Anfrage gibt es nicht (mehr).', settled: null, replies: [] });
  });
});

describe('POST /messages/:id/report', () => {
  it('meldet eigene Antworten (204), sonst 404; Grund optional', async () => {
    const token = await loginAs();
    const r = await send(token, 'Hallo');
    const reply = r.body.replies[0];
    const report = (id: string, json: Json, t = token) => call(`/messages/${id}/report`, { method: 'POST', token: t, json });
    expect((await report(reply.id, { reason: 'beleidigend' })).status).toBe(204);
    expect((await report(reply.id, {})).status).toBe(204);
    expectError(await report(r.body.userMessage.id, {}), 404, 'not_found');
    expectError(await report('abc', {}), 404, 'not_found');
    expectError(await report(reply.id, { reason: 'x'.repeat(1001) }), 400, 'bad_request');
    const other = await loginAs({ username: 'anna@firma.de', password: 'geheim' });
    expectError(await report(reply.id, {}, other), 404, 'not_found');
    const stored = await (await fetch(`${mock.url}/__mock/reports`)).json();
    expect(stored).toHaveLength(1);
    expect(stored[0]).toMatchObject({ messageId: reply.id, reason: '' });
  });
});

// ── Audio ──

describe('POST /audio', () => {
  it('nimmt eine Sprachnachricht (voice) an: Transkript, audio gesetzt, Antwort auf das Transkript', async () => {
    const token = await loginAs();
    const clientId = newClientId();
    const r = await call('/audio', { method: 'POST', token, body: audioForm({ kind: 'voice', clientId, durationMs: '4200' }) });
    expect(r.status).toBe(200);
    expectSendResult(r.body, clientId);
    expect(r.body.userMessage.text).toBe('Das ist eine Testaufnahme.');
    expect(r.body.userMessage.audio).toMatchObject({ durationMs: 4200, kind: 'voice', transcript: 'Das ist eine Testaufnahme.' });
    expect(r.body.userMessage.audio.id).toMatch(/^[0-9a-f-]{36}$/);
  });

  it('nimmt eine Aufnahme (recording) mit Notiz an: text = Notiz, transcript = Rohtranskript', async () => {
    const token = await loginAs();
    const clientId = newClientId();
    const r = await call('/audio', {
      method: 'POST',
      token,
      body: audioForm({ kind: 'recording', clientId, durationMs: '65000', note: 'Fass das bitte zusammen' }),
    });
    expect(r.status).toBe(200);
    expectSendResult(r.body, clientId);
    expect(r.body.userMessage.text).toBe('Fass das bitte zusammen');
    expect(r.body.userMessage.audio).toMatchObject({ kind: 'recording', durationMs: 65000, transcript: 'Das ist eine Testaufnahme.' });
    expect(r.body.replies[0].text).toContain('01:05');
  });

  it('ignoriert note bei voice und nutzt ohne Notiz das Transkript als Text', async () => {
    const token = await loginAs();
    const a = await call('/audio', { method: 'POST', token, body: audioForm({ kind: 'voice', clientId: newClientId(), durationMs: '1000', note: 'wird ignoriert' }) });
    expect(a.body.userMessage.text).toBe('Das ist eine Testaufnahme.');
    const b = await call('/audio', { method: 'POST', token, body: audioForm({ kind: 'recording', clientId: newClientId(), durationMs: '1000' }) });
    expect(b.body.userMessage.text).toBe('Das ist eine Testaufnahme.');
  });

  it('ist über clientId idempotent', async () => {
    const token = await loginAs();
    const fields = { kind: 'voice', clientId: newClientId(), durationMs: '1000' };
    const a = await call('/audio', { method: 'POST', token, body: audioForm(fields) });
    const b = await call('/audio', { method: 'POST', token, body: audioForm(fields) });
    expect(b.body).toEqual(a.body);
  });

  it('akzeptiert alle erlaubten Formate und lehnt andere mit 415 audio_unsupported ab', async () => {
    const token = await loginAs();
    for (const type of ['audio/mp4', 'audio/mpeg', 'audio/wav', 'audio/webm', 'audio/ogg', 'audio/webm;codecs=opus']) {
      const r = await call('/audio', { method: 'POST', token, body: audioForm({ kind: 'voice', clientId: newClientId(), durationMs: '10' }, { type }) });
      expect([type, r.status]).toEqual([type, 200]);
    }
    const bad = await call('/audio', { method: 'POST', token, body: audioForm({ kind: 'voice', clientId: newClientId(), durationMs: '10' }, { type: 'video/mp4' }) });
    expectError(bad, 415, 'audio_unsupported');
  });

  it('antwortet 413 audio_too_large bei zu großer Datei oder zu langer Aufnahme', async () => {
    const small = await spawnMock({ MOCK_MAX_AUDIO_BYTES: '1000', MOCK_MAX_AUDIO_SECONDS: '10' });
    try {
      const base = small.baseUrl + PREFIX;
      const login = await (await fetch(`${base}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(DEMO) })).json();
      const post = async (bytes: number, durationMs: string) => {
        const res = await fetch(`${base}/audio`, {
          method: 'POST',
          headers: { authorization: `Bearer ${login.token}` },
          body: audioForm({ kind: 'recording', clientId: newClientId(), durationMs }, { bytes }),
        });
        return { status: res.status, body: await res.json() };
      };
      expectError(await post(2000, '1000'), 413, 'audio_too_large');
      expectError(await post(500, '11000'), 413, 'audio_too_large');
      expect((await post(500, '10000')).status).toBe(200);
      const info = await (await fetch(`${base}/info`)).json();
      expect(info.features.maxAudioBytes).toBe(1000);
      expect(info.features.maxAudioSeconds).toBe(10);
    } finally {
      await small.stop();
    }
  });

  it('validiert kind, clientId, durationMs und file (400 bad_request)', async () => {
    const token = await loginAs();
    const post = (fields: Record<string, string>, opts?: { omitFile?: boolean }) =>
      call('/audio', { method: 'POST', token, body: audioForm(fields, opts) });
    const ok = { kind: 'voice', clientId: 'x', durationMs: '10' };
    expectError(await post({ ...ok, kind: 'musik' }), 400, 'bad_request');
    expectError(await post({ kind: 'voice', durationMs: '10' }), 400, 'bad_request');
    expectError(await post({ ...ok, durationMs: 'viel' }), 400, 'bad_request');
    expectError(await post({ ...ok, durationMs: '1.5' }), 400, 'bad_request');
    expectError(await post(ok, { omitFile: true }), 400, 'bad_request');
    expectError(await call('/audio', { method: 'POST', token, json: {} }), 400, 'bad_request');
  });
});

describe('POST /transcribe', () => {
  it('liefert { text } und speichert nichts im Verlauf', async () => {
    const token = await loginAs();
    const before = (await call('/messages?limit=200', { token })).body.messages.length;
    const r = await call('/transcribe', { method: 'POST', token, body: audioForm({}) });
    expect(r.status).toBe(200);
    expect(r.body).toEqual({ text: 'Das ist eine Testaufnahme.' });
    expect((await call('/messages?limit=200', { token })).body.messages.length).toBe(before);
  });

  it('prüft file und Format', async () => {
    const token = await loginAs();
    expectError(await call('/transcribe', { method: 'POST', token, body: audioForm({}, { omitFile: true }) }), 400, 'bad_request');
    expectError(await call('/transcribe', { method: 'POST', token, body: audioForm({}, { type: 'image/png' }) }), 415, 'audio_unsupported');
  });

  it('leeres Transkript: /transcribe → 200 { text: "" }, /audio → 422 empty_transcript', async () => {
    const token = await loginAs();
    const empty = await call('/transcribe', { method: 'POST', token, body: audioForm({ mockTranscript: '' }) });
    expect([empty.status, empty.body]).toEqual([200, { text: '' }]);
    expectError(
      await call('/audio', { method: 'POST', token, body: audioForm({ kind: 'voice', clientId: newClientId(), durationMs: '10', mockTranscript: '' }) }),
      422,
      'empty_transcript',
    );
    const custom = await call('/transcribe', { method: 'POST', token, body: audioForm({ mockTranscript: 'Anderer Text' }) });
    expect(custom.body.text).toBe('Anderer Text');
  });
});

describe('GET /audio/:id', () => {
  async function upload(token: string, bytes = 1000, type = 'audio/mp4') {
    const r = await call('/audio', { method: 'POST', token, body: audioForm({ kind: 'voice', clientId: newClientId(), durationMs: '10' }, { bytes, type }) });
    return r.body.userMessage.audio.id as string;
  }

  it('liefert die gespeicherte Datei mit content-type und Accept-Ranges', async () => {
    const token = await loginAs();
    const id = await upload(token);
    const res = await fetch(`${api}/audio/${id}`, { headers: { authorization: `Bearer ${token}` } });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('audio/mp4');
    expect(res.headers.get('accept-ranges')).toBe('bytes');
    const data = new Uint8Array(await res.arrayBuffer());
    expect(data.length).toBe(1000);
    expect(data.every((b) => b === 7)).toBe(true);
  });

  it('unterstützt Range-Anfragen (206, Content-Range, 416)', async () => {
    const token = await loginAs();
    const id = await upload(token);
    const get = (range: string) => fetch(`${api}/audio/${id}`, { headers: { authorization: `Bearer ${token}`, range } });
    const a = await get('bytes=10-19');
    expect(a.status).toBe(206);
    expect(a.headers.get('content-range')).toBe('bytes 10-19/1000');
    expect((await a.arrayBuffer()).byteLength).toBe(10);
    const b = await get('bytes=990-');
    expect(b.status).toBe(206);
    expect(b.headers.get('content-range')).toBe('bytes 990-999/1000');
    const c = await get('bytes=-5');
    expect(c.headers.get('content-range')).toBe('bytes 995-999/1000');
    const d = await get('bytes=5000-6000');
    expect(d.status).toBe(416);
  });

  it('gibt fremde oder unbekannte Aufnahmen nicht heraus (404 not_found)', async () => {
    const token = await loginAs();
    const id = await upload(token);
    expectError(await call('/audio/unbekannt', { token }), 404, 'not_found');
    const other = await loginAs({ username: 'anna@firma.de', password: 'geheim' });
    expectError(await call(`/audio/${id}`, { token: other }), 404, 'not_found');
  });
});

// ── Sprachausgabe ──

/** Prüft MPEG-Audio-Frames von Hand (kein ffprobe nötig): Sync, Version, Layer, Bitrate, Samplerate, Länge. */
function parseMp3(data: Uint8Array) {
  const bitrates = [0, 32, 40, 48, 56, 64, 80, 96, 112, 128, 160, 192, 224, 256, 320];
  const rates = [44100, 48000, 32000];
  let pos = 0;
  let frames = 0;
  let samples = 0;
  while (pos < data.length) {
    if (data[pos] !== 0xff || (data[pos + 1] & 0xe0) !== 0xe0) throw new Error(`Kein Frame-Sync bei Byte ${pos}`);
    const version = (data[pos + 1] >> 3) & 3; // 3 = MPEG-1
    const layer = (data[pos + 1] >> 1) & 3; // 1 = Layer III
    if (version !== 3 || layer !== 1) throw new Error(`Unerwartete Version/Layer bei ${pos}`);
    const bitrate = bitrates[data[pos + 2] >> 4] * 1000;
    const rate = rates[(data[pos + 2] >> 2) & 3];
    const padding = (data[pos + 2] >> 1) & 1;
    if (!bitrate || !rate) throw new Error(`Ungültige Bitrate/Samplerate bei ${pos}`);
    pos += Math.floor((144 * bitrate) / rate) + padding;
    frames += 1;
    samples += 1152;
    if (pos > data.length) throw new Error('Letzter Frame abgeschnitten');
  }
  return { frames, seconds: samples / 44100 };
}

describe('GET /messages/:id/speech', () => {
  it('liefert gültiges, kurzes MP3 mit Content-Length und Cache-Control', async () => {
    const token = await loginAs();
    const r = await send(token, 'Hallo');
    const id = r.body.replies[0].id;
    const res = await fetch(`${api}/messages/${id}/speech`, { headers: { authorization: `Bearer ${token}` } });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('audio/mpeg');
    expect(res.headers.get('cache-control')).toBe('private, max-age=86400');
    const data = new Uint8Array(await res.arrayBuffer());
    expect(Number(res.headers.get('content-length'))).toBe(data.length);
    const mp3 = parseMp3(data);
    expect(mp3.seconds).toBeGreaterThanOrEqual(0.9);
    expect(mp3.seconds).toBeLessThanOrEqual(6.1);
    expect(mp3.frames).toBeGreaterThan(30);
    // Stille: alle Nutzdaten (nach 4 Byte Header + 32 Byte Side-Info) sind 0
    expect(data[0]).toBe(0xff);
    expect(data[1]).toBe(0xfb);
    expect(data.subarray(4, 208).every((b) => b === 0)).toBe(true);
  });

  it('liefert bei wiederholtem Abruf dieselben Bytes und unterstützt Range', async () => {
    const token = await loginAs();
    const id = (await send(token, 'Hallo')).body.replies[0].id;
    const a = new Uint8Array(await (await fetch(`${api}/messages/${id}/speech`, { headers: { authorization: `Bearer ${token}` } })).arrayBuffer());
    const part = await fetch(`${api}/messages/${id}/speech`, { headers: { authorization: `Bearer ${token}`, range: 'bytes=0-99' } });
    expect(part.status).toBe(206);
    expect(new Uint8Array(await part.arrayBuffer())).toEqual(a.subarray(0, 100));
  });

  it('gibt nur Assistenten-Nachrichten heraus (404 für Nutzernachrichten und Unbekanntes)', async () => {
    const token = await loginAs();
    const r = await send(token, 'Hallo');
    expectError(await call(`/messages/${r.body.userMessage.id}/speech`, { token }), 404, 'not_found');
    expectError(await call('/messages/999999/speech', { token }), 404, 'not_found');
    expectError(await call('/messages/abc/speech', { token }), 404, 'not_found');
  });
});

// ── Schalter ──

describe('MOCK_SPEECH=0', () => {
  it('schaltet Sprachfunktionen ab: features false, 409 speech_not_configured', async () => {
    const off = await spawnMock({ MOCK_SPEECH: '0' });
    try {
      const base = off.baseUrl + PREFIX;
      const info = await (await fetch(`${base}/info`)).json();
      expect(info.features.speechToText).toBe(false);
      expect(info.features.textToSpeech).toBe(false);
      const login = await (await fetch(`${base}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(DEMO) })).json();
      const headers = { authorization: `Bearer ${login.token}` };
      const me = await (await fetch(`${base}/me`, { headers })).json();
      expect(me.features.speechToText).toBe(false);
      const msg = await (
        await fetch(`${base}/messages`, { method: 'POST', headers: { ...headers, 'content-type': 'application/json' }, body: JSON.stringify({ text: 'Hallo', clientId: 'a' }) })
      ).json();
      for (const [path, body] of [
        ['/audio', audioForm({ kind: 'voice', clientId: 'b', durationMs: '10' })],
        ['/transcribe', audioForm({})],
      ] as const) {
        const res = await fetch(base + path, { method: 'POST', headers, body });
        expect(res.status).toBe(409);
        expect((await res.json()).code).toBe('speech_not_configured');
      }
      const speech = await fetch(`${base}/messages/${msg.replies[0].id}/speech`, { headers });
      expect(speech.status).toBe(409);
      expect((await speech.json()).code).toBe('speech_not_configured');
    } finally {
      await off.stop();
    }
  });
});

describe('MOCK_APP_DISABLED=1', () => {
  it('meldet appEnabled false und antwortet 403 app_disabled', async () => {
    const off = await spawnMock({ MOCK_APP_DISABLED: '1' });
    try {
      const base = off.baseUrl + PREFIX;
      const info = await (await fetch(`${base}/info`)).json();
      expect(info.appEnabled).toBe(false);
      const login = await fetch(`${base}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(DEMO) });
      expect(login.status).toBe(403);
      expect((await login.json()).code).toBe('app_disabled');
      const me = await fetch(`${base}/me`, { headers: { authorization: 'Bearer x' } });
      expect(me.status).toBe(403);
      expect((await me.json()).code).toBe('app_disabled');
    } finally {
      await off.stop();
    }
  });
});

describe('Proaktive Nachrichten (MOCK_PUSH_SECONDS, /__mock/push, „erinner…“)', () => {
  it('legt über MOCK_PUSH_SECONDS regelmäßig neue Assistenten-Nachrichten an', async () => {
    const pushing = await spawnMock({ MOCK_PUSH_SECONDS: '1' });
    try {
      const base = pushing.baseUrl + PREFIX;
      const login = await (await fetch(`${base}/auth/login`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify(DEMO) })).json();
      const headers = { authorization: `Bearer ${login.token}` };
      const last = (await (await fetch(`${base}/messages?limit=1`, { headers })).json()).messages[0].id;
      await new Promise((r) => setTimeout(r, 2500));
      const page = await (await fetch(`${base}/messages?after=${last}`, { headers })).json();
      expect(page.messages.length).toBeGreaterThanOrEqual(2);
      page.messages.forEach((m: Json) => {
        expectMessage(m);
        expect(m.role).toBe('assistant');
      });
    } finally {
      await pushing.stop();
    }
  });

  it('POST /__mock/push fügt eine Nachricht für Polling ein', async () => {
    const token = await loginAs();
    const last = (await call('/messages?limit=1', { token })).body.messages[0].id;
    const res = await fetch(`${mock.baseUrl}/__mock/push`, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ text: 'Erinnerung: Meeting' }) });
    expect(res.status).toBe(200);
    const page = await call(`/messages?after=${last}`, { token });
    expect(page.body.messages).toHaveLength(1);
    expect(page.body.messages[0].text).toBe('Erinnerung: Meeting');
    expect(page.body.messages[0].role).toBe('assistant');
  });

  it('„erinner…“ erzeugt nach einigen Sekunden eine zusätzliche Nachricht', async () => {
    const token = await loginAs();
    const r = await send(token, 'Erinnere mich in einer Minute');
    const lastId = r.body.replies[0].id;
    await new Promise((resolve) => setTimeout(resolve, 5600));
    const page = await call(`/messages?after=${lastId}`, { token });
    expect(page.body.messages).toHaveLength(1);
    expect(page.body.messages[0].text).toContain('Erinnerung');
  });
});

describe('Fehlerformat', () => {
  it('liefert immer { error, code? } als JSON', async () => {
    const token = await loginAs();
    const samples = [
      await call('/me'),
      await call('/nichts', { token }),
      await call('/messages?limit=x', { token }),
      await call('/auth/login', { method: 'POST', json: {} }),
    ];
    for (const r of samples) {
      expect(r.status).toBeGreaterThanOrEqual(400);
      expect(typeof r.body.error).toBe('string');
      expect(r.body.error).toMatch(/[a-zäöüß]/i);
    }
  });
});

describe('MOCK_NAME (zweite Instanz für „Mehrere Server“)', () => {
  it('macht Instanzen unterscheidbar: Name an Nutzer und Agenten, im Health-Check', async () => {
    const second = await spawnMock({ MOCK_NAME: 'Privat' });
    try {
      const health = await (await fetch(`${second.baseUrl}/__mock/health`)).json();
      expect(health).toEqual({ ok: true, name: 'Privat' });
      const login = await fetch(`${second.baseUrl}${PREFIX}/auth/login`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        body: JSON.stringify(DEMO),
      });
      const { token, user } = await login.json();
      expect(user.displayName).toBe('Demo Nutzer (Privat)');
      const me = await (await fetch(`${second.baseUrl}${PREFIX}/me`, { headers: { authorization: `Bearer ${token}` } })).json();
      expect(me.agents.map((a: { name: string }) => a.name)).toEqual(['Assistent (Privat)', 'IT-Support (Privat)']);
    } finally {
      await second.stop();
    }
  });

  it('ohne MOCK_NAME bleibt alles wie bisher', async () => {
    const health = await (await fetch(`${mock.baseUrl}/__mock/health`)).json();
    expect(health).toEqual({ ok: true });
  });
});
