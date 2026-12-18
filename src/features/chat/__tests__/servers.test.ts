import type { AgentSummary, Me } from '@/api/types';
import { DEFAULT_PREFERENCES, usePreferences } from '@/state/preferences';
import { useSession, type Account } from '@/state/session';

import { checkOtherServers, forgetServerUnread, pollableAccounts, serverDetail, serverHost, useServerUnread } from '../servers';
import { seenKey } from '../unread';

// Nur die Teile der Sitzung, die das Server-Menü braucht – ohne SecureStore und Netz.
const mockApis: Record<string, { me: jest.Mock } | undefined> = {};
jest.mock('@/state/session', () => {
  const { create } = jest.requireActual('zustand');
  return {
    useSession: create(() => ({ accounts: [], activeId: null })),
    chatScope: (baseUrl: string, userId: string) => `${baseUrl}#${userId}`,
    getApiFor: (id: string) => mockApis[id] ?? null,
  };
});

const user = (id: string, displayName = 'Anna') => ({ id, displayName, email: `${id}@firma.de` });
const account = (id: string, o: Partial<Account> = {}): Account => ({
  id,
  label: id,
  baseUrl: `https://${id}.example.de`,
  user: user('u1'),
  token: `tok-${id}`,
  lastUsedAt: '2026-12-01T10:00:00.000Z',
  ...o,
});
const agent = (slug: string, last: { id: string; role: 'user' | 'assistant' } | null): AgentSummary => ({
  slug,
  name: slug,
  description: '',
  lastMessage: last ? { ...last, text: 'x', createdAt: '2026-12-01T10:00:00.000Z' } : null,
});
const me = (agents: AgentSummary[]): Me => ({
  user: user('u1'),
  currentAgent: agents[0] ?? null,
  agents,
  features: { speechToText: true, textToSpeech: true, maxAudioSeconds: 60, maxAudioBytes: 1 },
});

beforeEach(() => {
  usePreferences.setState({ ...DEFAULT_PREFERENCES, lastSeen: {} });
  useServerUnread.setState({ unread: {}, checkedAt: 0 });
  for (const k of Object.keys(mockApis)) delete mockApis[k];
});

describe('Anzeige', () => {
  it('Host ohne Schema, Demo als „Demo“', () => {
    expect(serverHost('https://agents.firma.de')).toBe('agents.firma.de');
    expect(serverHost('http://10.0.2.2:8787/')).toBe('10.0.2.2:8787');
    expect(serverHost('demo://agenthelper')).toBe('Demo');
  });

  it('Detailzeile ohne doppelten Host', () => {
    expect(serverDetail(account('a', { label: 'Arbeit', baseUrl: 'https://agents.firma.de' }))).toBe('agents.firma.de · Anna');
    expect(serverDetail(account('a', { label: 'agents.firma.de', baseUrl: 'https://agents.firma.de' }))).toBe('Anna');
    expect(serverDetail(account('d', { label: 'Demo', baseUrl: 'demo://agenthelper' }))).toBe('Anna');
  });
});

describe('ungelesen auf anderen Servern', () => {
  it('fragt nur andere, gültige Server ab', () => {
    const accounts = [account('a'), account('b'), account('c', { expired: true, token: null })];
    expect(pollableAccounts(accounts, 'a').map((a) => a.id)).toEqual(['b']);
  });

  it('merkt sich das Ergebnis je Server, Fehler bleiben unbekannt', async () => {
    useSession.setState({ accounts: [account('a'), account('b'), account('c')], activeId: 'a' });
    usePreferences.setState({ lastSeen: { [seenKey('https://b.example.de#u1', 'x')]: '5' } });
    mockApis.b = { me: jest.fn(async () => me([agent('x', { id: '6', role: 'assistant' })])) };
    mockApis.c = { me: jest.fn(async () => Promise.reject(new Error('offline'))) };
    mockApis.a = { me: jest.fn() };

    await checkOtherServers();
    expect(mockApis.a.me).not.toHaveBeenCalled();
    expect(useServerUnread.getState().unread).toEqual({ b: true });

    // kurz danach nicht noch einmal – außer erzwungen
    await checkOtherServers();
    expect(mockApis.b.me).toHaveBeenCalledTimes(1);
    await checkOtherServers({ force: true });
    expect(mockApis.b.me).toHaveBeenCalledTimes(2);

    forgetServerUnread('b');
    expect(useServerUnread.getState().unread).toEqual({});
  });

  it('nach einem Kontowechsel: neue Abfrage für die anderen Server, das neue aktive Konto bekommt keinen Punkt', async () => {
    useSession.setState({ accounts: [account('a'), account('b')], activeId: 'a' });
    usePreferences.setState({ lastSeen: { [seenKey('https://a.example.de#u1', 'x')]: '5', [seenKey('https://b.example.de#u1', 'x')]: '5' } });
    const unreadMe = () => me([agent('x', { id: '9', role: 'assistant' })]);
    let release!: () => void;
    const gate = new Promise<void>((r) => (release = r));
    mockApis.b = { me: jest.fn(async () => (await gate, unreadMe())) };
    mockApis.a = { me: jest.fn(async () => unreadMe()) };

    const first = checkOtherServers({ force: true }); // Ziel: b, hängt
    useSession.setState({ activeId: 'b' }); // Wechsel zu b
    forgetServerUnread('b');
    const second = checkOtherServers({ force: true }); // Ziel: a – nicht die alte Abfrage
    expect(second).not.toBe(first);
    await second;
    expect(mockApis.a.me).toHaveBeenCalledTimes(1);
    expect(useServerUnread.getState().unread).toEqual({ a: true });

    release();
    await first;
    // b ist inzwischen aktiv: sein Ergebnis wird verworfen
    expect(useServerUnread.getState().unread).toEqual({ a: true });
  });

  it('dieselbe Abfrage wird nur bei gleichem aktivem Konto geteilt', async () => {
    useSession.setState({ accounts: [account('a'), account('b')], activeId: 'a' });
    mockApis.b = { me: jest.fn(async () => me([])) };
    const first = checkOtherServers({ force: true });
    expect(checkOtherServers({ force: true })).toBe(first);
    await first;
    expect(mockApis.b.me).toHaveBeenCalledTimes(1);
  });
});
