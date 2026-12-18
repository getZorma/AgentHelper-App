import { Platform } from 'react-native';

import type { ApiClient } from '@/api/client';

import { clearAudioCache } from '../reset';
import { currentKey, usePlaybackStore } from '../playback';
import { loadSpeech, maybeAutoPlay, speakMessage, speechKey, toggleSpeak } from '../speech';

// --- Sitzung: nur das aktive Konto ---
const mockSession = { activeId: 'acc-a' as string | null };
jest.mock('@/state/session', () => ({
  useSession: { getState: () => mockSession },
  getApi: () => mockApi,
}));
let mockApi: ApiClient | null = null;

// --- Dateisystem im Speicher ---
const mockFiles = new Map<string, Uint8Array>();
const mockWrite = { gate: null as Promise<void> | null };
jest.mock('expo-file-system', () => {
  class File {
    uri: string;
    constructor(...parts: unknown[]) {
      this.uri = parts.map((p) => (typeof p === 'string' ? p : (p as { uri: string }).uri)).join('/');
    }
    get exists() {
      return mockFiles.has(this.uri);
    }
    get size() {
      return mockFiles.get(this.uri)?.byteLength ?? 0;
    }
    async write(bytes: Uint8Array) {
      if (mockWrite.gate) await mockWrite.gate;
      mockFiles.set(this.uri, bytes);
    }
    delete() {
      mockFiles.delete(this.uri);
    }
  }
  class Directory {
    uri: string;
    constructor(...parts: unknown[]) {
      this.uri = parts.map((p) => (typeof p === 'string' ? p : (p as { uri: string }).uri)).join('/');
    }
    get exists() {
      return true;
    }
    create() {}
    delete() {
      for (const k of [...mockFiles.keys()]) if (k.startsWith(this.uri)) mockFiles.delete(k);
    }
  }
  return { File, Directory, Paths: { cache: 'file:///cache' } };
});

// --- Netz ---
type Pending = { resolve: (r: unknown) => void; url: string };
const mockRequests: Pending[] = [];
jest.mock('expo/fetch', () => ({
  fetch: jest.fn((url: string) => new Promise((resolve) => mockRequests.push({ url, resolve }))),
}));
const okResponse = (n: number) => ({ ok: true, status: 200, arrayBuffer: async () => new Uint8Array([n, n, n]).buffer });

const client = (base: string): ApiClient =>
  ({
    baseUrl: base,
    authHeaders: () => ({ authorization: 'Bearer x' }),
    speechUrl: (id: string) => `${base}/messages/${id}/speech`,
    audioUrl: (id: string) => `${base}/audio/${id}`,
    me: jest.fn(async () => ({})),
  }) as unknown as ApiClient;

const tick = () => new Promise((r) => setTimeout(r, 0));

beforeEach(() => {
  mockSession.activeId = 'acc-a';
  mockApi = client('https://a.example');
  mockFiles.clear();
  mockRequests.length = 0;
  mockWrite.gate = null;
  clearAudioCache();
});

describe('Vorlesen-Cache je Konto', () => {
  it('Wiedergabeschlüssel enthält das Konto', () => {
    expect(speechKey('42')).toBe('speech:acc-a:42');
    mockSession.activeId = 'acc-b';
    expect(speechKey('42')).toBe('speech:acc-b:42');
  });

  it('gleiche Nachrichten-ID auf anderem Konto lädt neu statt den Cache des anderen zu nutzen', async () => {
    const a = loadSpeech(client('https://a.example'), '42');
    await tick();
    mockRequests[0].resolve(okResponse(1));
    const uriA = await a;

    mockSession.activeId = 'acc-b';
    const b = loadSpeech(client('https://b.example'), '42');
    await tick();
    expect(mockRequests).toHaveLength(2);
    expect(mockRequests[1].url).toBe('https://b.example/messages/42/speech');
    mockRequests[1].resolve(okResponse(2));
    const uriB = await b;
    expect(uriB).not.toBe(uriA);
    expect(mockFiles.get(uriA)?.[0]).toBe(1);
    expect(mockFiles.get(uriB)?.[0]).toBe(2);
  });

  it('parallele Aufrufe im selben Konto teilen sich den Download, im anderen nicht', async () => {
    const p1 = loadSpeech(mockApi!, '7');
    const p2 = loadSpeech(mockApi!, '7');
    mockSession.activeId = 'acc-b';
    const p3 = loadSpeech(client('https://b.example'), '7');
    await tick();
    expect(mockRequests).toHaveLength(2);
    mockRequests[0].resolve(okResponse(1));
    mockRequests[1].resolve(okResponse(2));
    expect(await p1).toBe(await p2);
    expect(await p3).not.toBe(await p1);
  });

  it('ein Download, der nach dem Reset fertig wird, schreibt nichts mehr', async () => {
    const p = loadSpeech(mockApi!, '42');
    const failed = p.catch((e: Error) => e);
    await tick();
    clearAudioCache();
    mockRequests[0].resolve(okResponse(1));
    const err = (await failed) as Error & { kind?: string };
    expect(err.kind).toBe('aborted');
    expect(mockFiles.size).toBe(0);
  });

  it('Reset mitten im Schreiben entfernt die Datei wieder', async () => {
    let release!: () => void;
    mockWrite.gate = new Promise<void>((r) => (release = r));
    const failed = loadSpeech(mockApi!, '42').catch((e: Error) => e);
    await tick();
    mockRequests[0].resolve(okResponse(1));
    await tick();
    clearAudioCache();
    release();
    expect(((await failed) as Error & { kind?: string }).kind).toBe('aborted');
    expect(mockFiles.size).toBe(0);
  });

  it('nach dem Reset wird für dieselbe ID neu geladen (kein hängender Inflight-Eintrag)', async () => {
    void loadSpeech(mockApi!, '42').catch(() => {});
    await tick();
    clearAudioCache();
    void loadSpeech(mockApi!, '42').catch(() => {});
    await tick();
    expect(mockRequests).toHaveLength(2);
  });
});

describe('Wiedergabe und Autoplay beim Reset', () => {
  it('clearAudioCache stoppt eine laufende Wiedergabe', async () => {
    const outcome = speakMessage('42', mockApi);
    await tick();
    expect(currentKey()).toBe('speech:acc-a:42');
    expect(usePlaybackStore.getState().phase).toBe('loading');
    clearAudioCache();
    expect(currentKey()).toBeNull();
    expect(usePlaybackStore.getState().phase).toBe('idle');
    expect(await outcome).toBe('stopped');
  });

  it('Schlüssel von Konto A zeigt auf Konto B keinen Zustand', async () => {
    void speakMessage('42', mockApi);
    await tick();
    mockSession.activeId = 'acc-b';
    expect(usePlaybackStore.getState().key).not.toBe(speechKey('42'));
    toggleSpeak('42', client('https://b.example'));
    await tick();
    expect(currentKey()).toBe('speech:acc-b:42');
  });

  it('Autoplay-Reihe bricht beim Reset ab und lädt nicht mit dem alten Client nach', async () => {
    const { AppState } = jest.requireActual('react-native');
    (AppState as { currentState: unknown }).currentState = 'active';
    const { usePreferences } = jest.requireActual('@/state/preferences');
    usePreferences.setState({ autoPlayReplies: 'always' });
    const msg = (id: string) => ({ id, role: 'assistant', text: 'Hallo', createdAt: '' }) as never;

    maybeAutoPlay([msg('1'), msg('2')], { triggeredByVoice: false });
    await tick();
    expect(mockRequests.map((r) => r.url)).toEqual(['https://a.example/messages/1/speech']);
    clearAudioCache();
    mockRequests[0].resolve(okResponse(1));
    await tick();
    await tick();
    expect(mockRequests).toHaveLength(1); // Nachricht 2 wurde nie angefragt
    expect(currentKey()).toBeNull();
  });
});

describe('Web', () => {
  const realOS = Platform.OS;
  const created: string[] = [];
  const revoked: string[] = [];
  const realFetch = globalThis.fetch;
  beforeEach(() => {
    (Platform as { OS: string }).OS = 'web';
    created.length = 0;
    revoked.length = 0;
    let n = 0;
    (globalThis.URL as unknown as { createObjectURL: () => string }).createObjectURL = () => {
      const u = `blob:test/${++n}`;
      created.push(u);
      return u;
    };
    (globalThis.URL as unknown as { revokeObjectURL: (u: string) => void }).revokeObjectURL = (u) => {
      revoked.push(u);
    };
    globalThis.fetch = jest.fn(async () => ({ ok: true, status: 200, blob: async () => ({}) })) as never;
  });
  afterEach(() => {
    (Platform as { OS: string }).OS = realOS;
    globalThis.fetch = realFetch;
  });

  it('Server B bekommt nicht das Audio von Server A; Reset gibt Blobs frei', async () => {
    const a = await loadSpeech(mockApi!, '42');
    expect(await loadSpeech(mockApi!, '42')).toBe(a); // Cache im selben Konto
    expect(globalThis.fetch).toHaveBeenCalledTimes(1);

    mockSession.activeId = 'acc-b';
    clearAudioCache();
    expect(revoked).toEqual([a]);
    const b = await loadSpeech(client('https://b.example'), '42');
    expect(b).not.toBe(a);
    expect(globalThis.fetch).toHaveBeenCalledTimes(2);
  });

  it('Download, der nach dem Reset fertig wird, legt keinen Blob mehr an', async () => {
    let finish!: () => void;
    globalThis.fetch = jest.fn(
      () => new Promise((r) => (finish = () => r({ ok: true, status: 200, blob: async () => ({}) }))),
    ) as never;
    const failed = loadSpeech(mockApi!, '42').catch((e: Error) => e);
    await tick();
    clearAudioCache();
    finish();
    expect(((await failed) as Error & { kind?: string }).kind).toBe('aborted');
    expect(created).toHaveLength(0);
  });
});
