import { ApiError, type ApiClient } from '@/api/client';
import type { SendResult } from '@/api/types';
import { getChat, useChatStore } from '@/features/chat/store';

import { clearAudioCache } from '../reset';
import { forgetSavedRecordings, saveRecording, savedRecording, savedUri, useSavedStore } from '../saved';
import { sendSavedRecording } from '../send';

let mockApi: ApiClient | null = null;
jest.mock('@/state/session', () => ({
  useSession: { getState: () => ({ activeId: 'acc-a' }) },
  getApi: () => mockApi,
}));

// --- Dateisystem im Speicher ---
const mockFiles = new Set<string>();
jest.mock('expo-file-system', () => {
  const join = (parts: unknown[]) => parts.map((p) => (typeof p === 'string' ? p : (p as { uri: string }).uri)).join('/');
  class File {
    uri: string;
    constructor(...parts: unknown[]) {
      this.uri = join(parts);
    }
    get exists() {
      return mockFiles.has(this.uri);
    }
    get name() {
      return this.uri.slice(this.uri.lastIndexOf('/') + 1);
    }
    get extension() {
      const i = this.name.lastIndexOf('.');
      return i < 0 ? '' : this.name.slice(i);
    }
    moveSync(to: File) {
      mockFiles.delete(this.uri);
      mockFiles.add(to.uri);
      this.uri = to.uri;
    }
    delete() {
      mockFiles.delete(this.uri);
    }
  }
  class Directory {
    uri: string;
    constructor(...parts: unknown[]) {
      this.uri = join(parts);
    }
    get exists() {
      return true;
    }
    create() {}
    delete() {
      for (const k of [...mockFiles]) if (k.startsWith(this.uri)) mockFiles.delete(k);
    }
  }
  return { File, Directory, Paths: { cache: 'file:///cache', document: 'file:///documents' } };
});

const REC = 'file:///cache/agenthelper-audio/rec/rec-1.m4a';
const SCOPE = 'https://a.example#1';

const sendResult = (clientId: string): SendResult =>
  ({
    clientId,
    userMessage: { id: '10', role: 'user', text: '', clientId, createdAt: '2026-01-01T00:00:00Z', audio: { id: '5', kind: 'recording', durationMs: 60_000 } },
    replies: [],
  }) as unknown as SendResult;

const save = (clientId = 'c1', scope = SCOPE) => {
  mockFiles.add(REC);
  return saveRecording({ clientId, scope, uri: REC, durationMs: 60_000, note: ' Bitte zusammenfassen ' });
};

beforeEach(() => {
  mockFiles.clear();
  mockApi = null;
  useSavedStore.setState({ items: [] });
  useChatStore.getState().reset();
  useChatStore.getState().setActive('max');
});

describe('gespeicherte Aufnahmen', () => {
  it('verschiebt die Datei aus dem Cache und merkt sich nur den Dateinamen', () => {
    const item = save();
    expect(item).toMatchObject({ clientId: 'c1', scope: SCOPE, file: 'c1.m4a', durationMs: 60_000, note: 'Bitte zusammenfassen' });
    expect(mockFiles.has(REC)).toBe(false);
    expect(savedUri(item!)).toBe('file:///documents/agenthelper-recordings/c1.m4a');
    expect(mockFiles.has(savedUri(item!))).toBe(true);
  });

  it('übersteht den Reset beim Kontowechsel (liegt nicht im Cache)', () => {
    const item = save()!;
    clearAudioCache();
    expect(mockFiles.has(savedUri(item))).toBe(true);
    expect(savedRecording('c1')).toBeDefined();
  });

  it('speichert nichts, wenn die Datei fehlt', () => {
    expect(saveRecording({ clientId: 'c1', scope: SCOPE, uri: REC, durationMs: 1000 })).toBeNull();
    expect(useSavedStore.getState().items).toEqual([]);
  });

  it('löscht beim Abmelden nur die Aufnahmen dieses Kontos', () => {
    const mine = save('c1')!;
    const other = save('c2', 'https://b.example#1')!;
    forgetSavedRecordings(SCOPE);
    expect(useSavedStore.getState().items.map((x) => x.clientId)).toEqual(['c2']);
    expect(mockFiles.has(savedUri(mine))).toBe(false);
    expect(mockFiles.has(savedUri(other))).toBe(true);
  });

  it('bleibt gespeichert, wenn das Hochladen scheitert – mit derselben clientId beim nächsten Versuch', async () => {
    const item = save()!;
    const sendAudio = jest.fn(async () => {
      throw new ApiError('Server nicht erreichbar', 422);
    });
    mockApi = { sendAudio } as unknown as ApiClient;

    const first = await sendSavedRecording('c1')!.done;
    expect(first).toEqual({ ok: false, error: 'Server nicht erreichbar' });
    expect(savedRecording('c1')).toBeDefined();
    expect(mockFiles.has(savedUri(item))).toBe(true);
    expect(getChat('max').pending[0]).toMatchObject({ clientId: 'c1', status: 'failed', text: 'Bitte zusammenfassen' });

    sendAudio.mockImplementationOnce((async () => sendResult('c1')) as never);
    const second = await sendSavedRecording('c1')!.done;
    expect(second.ok).toBe(true);
    expect(sendAudio).toHaveBeenLastCalledWith(expect.objectContaining({ clientId: 'c1', kind: 'recording', note: 'Bitte zusammenfassen', agent: 'max' }));
    // Angekommen: Kopie und Datei weg, Nachricht im Chat
    expect(savedRecording('c1')).toBeUndefined();
    expect(mockFiles.has(savedUri(item))).toBe(false);
    expect(getChat('max').pending).toEqual([]);
    expect(getChat('max').messages.map((m) => m.id)).toEqual(['10']);
  });

  it('gibt null zurück, wenn es die Aufnahme nicht gibt', () => {
    expect(sendSavedRecording('unbekannt')).toBeNull();
  });
});
