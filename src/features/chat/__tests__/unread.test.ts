import type { AgentSummary, Me } from '@/api/types';
import { DEFAULT_PREFERENCES, usePreferences } from '@/state/preferences';

import { adoptUnseenChats, hasUnread, isUnread, markSeen, seenKey } from '../unread';

/** `chatScope(baseUrl, userId)` zweier Konten – dieselbe User-ID auf verschiedenen Servern. */
const S = 'https://arbeit.de#u1';
const S2 = 'https://privat.de#u1';

const agent = (slug: string, last?: { id: string; role: 'user' | 'assistant' } | null): AgentSummary => ({
  slug,
  name: slug,
  description: '',
  lastMessage: last ? { ...last, text: 'x', createdAt: '2026-01-01T10:00:00.000Z' } : last,
});
const me = (agents: AgentSummary[]): Me => ({
  user: { id: 'u1', displayName: 'Anna', email: 'a@b.de' },
  currentAgent: agents[0] ?? null,
  agents,
  features: { speechToText: true, textToSpeech: true, maxAudioSeconds: 60, maxAudioBytes: 1 },
});
const seen = () => usePreferences.getState().lastSeen;

beforeEach(() => usePreferences.setState({ ...DEFAULT_PREFERENCES, lastSeen: {} }));

describe('ungelesen je Chat', () => {
  it('Chats, die das Gerät noch nicht kennt, gelten als gelesen', () => {
    const a = agent('a', { id: '9', role: 'assistant' });
    adoptUnseenChats(me([a, agent('b', null), agent('c')]), S);
    // b ist leer (null) → ab Anfang gemerkt; c ohne Feld (älterer Server) → nichts
    expect(seen()).toEqual({ [seenKey(S, 'a')]: '9', [seenKey(S, 'b')]: '0' });
    expect(isUnread(a, S, seen())).toBe(false);
  });

  it('erste Nachricht in einem bisher leeren Chat ist ungelesen', () => {
    adoptUnseenChats(me([agent('b', null)]), S);
    const b = agent('b', { id: '5', role: 'assistant' });
    adoptUnseenChats(me([b]), S);
    expect(isUnread(b, S, seen())).toBe(true);
  });

  it('neue Antwort nach dem Gelesenen ist ungelesen, eigene Nachricht nicht', () => {
    markSeen(S, 'a', '9');
    expect(isUnread(agent('a', { id: '100', role: 'assistant' }), S, seen())).toBe(true);
    expect(isUnread(agent('a', { id: '100', role: 'user' }), S, seen())).toBe(false);
    expect(isUnread(agent('a', { id: '9', role: 'assistant' }), S, seen())).toBe(false);
    // andere Person auf demselben Gerät
    expect(isUnread(agent('a', { id: '100', role: 'assistant' }), 'https://arbeit.de#u2', seen())).toBe(false);
  });

  it('markSeen geht nur vorwärts (numerisch)', () => {
    markSeen(S, 'a', '100');
    markSeen(S, 'a', '99');
    expect(seen()[seenKey(S, 'a')]).toBe('100');
    markSeen(S, '', '5');
    markSeen(S, 'b', null);
    markSeen('', 'b', '5');
    expect(Object.keys(seen())).toEqual([seenKey(S, 'a')]);
  });
});

describe('mehrere Konten', () => {
  it('der Schlüssel enthält Server und Person', () => {
    expect(seenKey(S, 'assistent')).toBe('https://arbeit.de#u1:assistent');
  });

  it('gleiche User-ID und gleicher Agent auf zwei Servern kommen sich nicht in die Quere', () => {
    markSeen(S, 'a', '50');
    markSeen(S2, 'a', '7');
    const reply = agent('a', { id: '20', role: 'assistant' });
    expect(isUnread(reply, S, seen())).toBe(false);
    expect(isUnread(reply, S2, seen())).toBe(true);
    adoptUnseenChats(me([agent('a', { id: '99', role: 'assistant' }), agent('neu', { id: '3', role: 'assistant' })]), S2);
    expect(seen()).toEqual({ [seenKey(S, 'a')]: '50', [seenKey(S2, 'a')]: '7', [seenKey(S2, 'neu')]: '3' });
  });

  it('hasUnread: irgendein Chat eines Kontos hat eine ungelesene Antwort (fürs Server-Menü)', () => {
    markSeen(S, 'a', '10');
    markSeen(S, 'b', '10');
    const profile = me([agent('a', { id: '10', role: 'assistant' }), agent('b', { id: '11', role: 'assistant' }), agent('c', { id: '99', role: 'assistant' })]);
    expect(hasUnread(profile, S, seen())).toBe(true);
    // ohne den offenen Chat
    expect(hasUnread(profile, S, seen(), 'b')).toBe(false);
    // ein Konto, dessen Chats dieses Gerät noch nie gesehen hat, meldet nichts
    expect(hasUnread(profile, S2, seen())).toBe(false);
    expect(hasUnread(me([]), S, seen())).toBe(false);
  });
});

describe('alte Schlüssel ohne Server (`<user-id>:<slug>`)', () => {
  it('übernimmt das erste Konto, dessen Profil geladen wird – was nicht dazugehört, fällt weg', () => {
    usePreferences.setState({ lastSeen: { 'u1:a': '9', 'u1:weg': '4', 'u7:a': '2', [seenKey(S2, 'a')]: '5' } });
    const a = agent('a', { id: '12', role: 'assistant' });
    adoptUnseenChats(me([a, agent('b', { id: '3', role: 'assistant' })]), S);
    expect(seen()).toEqual({ [seenKey(S2, 'a')]: '5', [seenKey(S, 'a')]: '9', [seenKey(S, 'b')]: '3' });
    // Die Antwort von vor dem Update ist weiter ungelesen
    expect(isUnread(a, S, seen())).toBe(true);
  });

  it('ein schon vorhandener neuer Eintrag gewinnt; ein zweites Konto bekommt die alten nicht mehr', () => {
    usePreferences.setState({ lastSeen: { 'u1:a': '9', [seenKey(S, 'a')]: '20' } });
    adoptUnseenChats(me([agent('a', { id: '30', role: 'assistant' })]), S);
    expect(seen()).toEqual({ [seenKey(S, 'a')]: '20' });
    adoptUnseenChats(me([agent('a', { id: '30', role: 'assistant' })]), S2);
    expect(seen()[seenKey(S2, 'a')]).toBe('30');
  });

  it('zählen nie als gelesen-Stand eines neuen Schlüssels', () => {
    usePreferences.setState({ lastSeen: { 'u1:a': '9' } });
    expect(isUnread(agent('a', { id: '12', role: 'assistant' }), S, seen())).toBe(false);
  });
});
