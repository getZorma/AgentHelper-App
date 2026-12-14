/**
 * Integrationstest: echter API-Client gegen den echten Mock-Server (eigener Prozess, freier Port).
 */
/// <reference types="jest" />
import { type MockProcess, spawnMock } from '../../../tools/__tests__/helpers/spawn-mock';
import { ApiError, checkServer, createApiClient, fetchServerInfo, login } from '../client';

jest.setTimeout(30_000);

let mock: MockProcess;
beforeAll(async () => {
  mock = await spawnMock({ MOCK_USERS: 'anna@firma.de:geheim:Anna Muster' });
});
afterAll(async () => {
  await mock.stop();
});
beforeEach(async () => {
  await fetch(`${mock.baseUrl}/__mock/reset`, { method: 'POST' });
});

const creds = { username: 'demo@zorma.test', password: 'demo-passwort', deviceName: 'Jest', platform: 'ios' as const };

async function signedIn(onUnauthorized?: () => void) {
  const res = await login(mock.baseUrl, creds);
  return createApiClient({ baseUrl: mock.baseUrl, token: res.token, onUnauthorized });
}

describe('API-Client gegen den Mock-Server', () => {
  it('liest /info und prüft den Server', async () => {
    expect((await fetchServerInfo(mock.baseUrl + '/api/app/v1/')).product).toBe('AgentHelper');
    expect(await checkServer(mock.baseUrl)).toMatchObject({ ok: true });
    expect(await checkServer('http://localhost:1')).toMatchObject({ ok: false, reason: 'unreachable' });
  });

  it('meldet an, lädt /me, wechselt den Agenten und meldet ab', async () => {
    const res = await login(mock.baseUrl, creds);
    expect(res.user.email).toBe('demo@zorma.test');
    const api = createApiClient({ baseUrl: mock.baseUrl, token: res.token });
    const me = await api.me();
    expect(me.agents.map((a) => a.slug)).toEqual(['assistent', 'it-support']);
    expect((await api.setAgent('it-support')).currentAgent?.slug).toBe('it-support');
    expect((await api.setAgent(null)).currentAgent?.slug).toBe('assistent');
    await api.logout();
    await expect(api.me()).rejects.toMatchObject({ status: 401, code: 'unauthorized' });
  });

  it('bildet falsche Zugangsdaten und Rate-Limit auf ApiError ab', async () => {
    for (let i = 0; i < 5; i += 1) {
      await expect(login(mock.baseUrl, { ...creds, password: 'falsch' })).rejects.toMatchObject({ status: 401, code: 'invalid_credentials' });
    }
    const err = await login(mock.baseUrl, creds).catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect([err.status, err.code]).toEqual([429, 'rate_limited']);
    expect(err.message.length).toBeGreaterThan(5);
  });

  it('ruft bei ungültigem Token onUnauthorized auf', async () => {
    const onUnauthorized = jest.fn();
    const api = createApiClient({ baseUrl: mock.baseUrl, token: 'ungueltig', onUnauthorized });
    await expect(api.listMessages()).rejects.toMatchObject({ status: 401, code: 'unauthorized' });
    expect(onUnauthorized).toHaveBeenCalledTimes(1);
  });

  it('paginiert den Verlauf (before) und pollt neue Nachrichten (after)', async () => {
    const api = await signedIn();
    const first = await api.listMessages({ limit: 30 });
    expect(first.messages).toHaveLength(30);
    expect(first.hasMore).toBe(true);
    const older = await api.listMessages({ before: first.messages[0].id, limit: 100 });
    expect(older.hasMore).toBe(false);
    expect(Number(older.messages.at(-1)!.id)).toBe(Number(first.messages[0].id) - 1);

    const last = first.messages.at(-1)!.id;
    const sent = await api.sendMessage({ text: 'Hallo', clientId: 'int-1' });
    expect(sent.clientId).toBe('int-1');
    const news = await api.listMessages({ after: last });
    expect(news.messages.map((m) => m.id)).toEqual([sent.userMessage.id, ...sent.replies.map((m) => m.id)]);
  });

  it('beantwortet Bestätigungen', async () => {
    const api = await signedIn();
    const sent = await api.sendMessage({ text: 'Bitte neustart', clientId: 'int-2' });
    const conf = sent.replies[0].confirmations[0];
    expect(conf).toBeDefined();
    const result = await api.decideConfirmation(conf.id, 'approve');
    expect(result.settled).toBe('approved');
    expect(result.replies).toHaveLength(1);
  });

  it('liefert Audio/Sprachausgabe über die URLs mit authHeaders()', async () => {
    const api = await signedIn();
    const sent = await api.sendMessage({ text: 'Hallo', clientId: 'int-3' });
    const res = await fetch(api.speechUrl(sent.replies[0].id), { headers: api.authHeaders() });
    expect(res.status).toBe(200);
    expect(res.headers.get('content-type')).toBe('audio/mpeg');
    expect((await res.arrayBuffer()).byteLength).toBeGreaterThan(1000);
    expect((await fetch(api.speechUrl(sent.replies[0].id))).status).toBe(401);
  });

  it('lädt Audio hoch (Multipart): Sprachnachricht, Aufnahme mit Notiz, Diktat, Wiedergabe', async () => {
    const api = await signedIn();
    const bytes = Buffer.alloc(1500, 3).toString('base64');
    const file = { uri: `data:audio/mp4;base64,${bytes}`, mimeType: 'audio/mp4', name: 'aufnahme.m4a' };

    const voice = await api.sendAudio({ file, kind: 'voice', clientId: 'a-1', durationMs: 3200 });
    expect(voice.userMessage.audio).toMatchObject({ kind: 'voice', durationMs: 3200, transcript: 'Das ist eine Testaufnahme.' });

    const rec = await api.sendAudio({ file, kind: 'recording', clientId: 'a-2', durationMs: 61_000, note: ' Fass zusammen ' });
    expect(rec.userMessage.text).toBe('Fass zusammen');
    expect(rec.userMessage.audio?.kind).toBe('recording');

    expect(await api.transcribe(file)).toEqual({ text: 'Das ist eine Testaufnahme.' });

    const res = await fetch(api.audioUrl(rec.userMessage.audio!.id), { headers: { ...api.authHeaders(), range: 'bytes=0-9' } });
    expect(res.status).toBe(206);
    expect((await res.arrayBuffer()).byteLength).toBe(10);
  });

  it('bildet Audiofehler ab (nicht unterstütztes Format → audio_unsupported)', async () => {
    const api = await signedIn();
    const file = { uri: `data:video/mp4;base64,${Buffer.alloc(100).toString('base64')}`, mimeType: 'video/mp4', name: 'x.mp4' };
    await expect(api.transcribe(file)).rejects.toMatchObject({ status: 415, code: 'audio_unsupported' });
  });

  it('wirft bei fehlerhafter Serverantwort einen ApiError mit code internal', async () => {
    const api = await signedIn();
    await expect(api.sendMessage({ text: 'ein Fehler bitte', clientId: 'int-4' })).rejects.toMatchObject({ status: 500, code: 'internal' });
  });
});
