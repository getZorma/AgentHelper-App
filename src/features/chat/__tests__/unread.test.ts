import type { AgentSummary, Me } from '@/api/types';
import { DEFAULT_PREFERENCES, usePreferences } from '@/state/preferences';

import { adoptUnseenChats, isUnread, markSeen, seenKey } from '../unread';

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
    adoptUnseenChats(me([a, agent('b', null), agent('c')]));
    // b ist leer (null) → ab Anfang gemerkt; c ohne Feld (älterer Server) → nichts
    expect(seen()).toEqual({ [seenKey('u1', 'a')]: '9', [seenKey('u1', 'b')]: '0' });
    expect(isUnread(a, 'u1', seen())).toBe(false);
  });

  it('erste Nachricht in einem bisher leeren Chat ist ungelesen', () => {
    adoptUnseenChats(me([agent('b', null)]));
    const b = agent('b', { id: '5', role: 'assistant' });
    adoptUnseenChats(me([b]));
    expect(isUnread(b, 'u1', seen())).toBe(true);
  });

  it('neue Antwort nach dem Gelesenen ist ungelesen, eigene Nachricht nicht', () => {
    markSeen('u1', 'a', '9');
    expect(isUnread(agent('a', { id: '100', role: 'assistant' }), 'u1', seen())).toBe(true);
    expect(isUnread(agent('a', { id: '100', role: 'user' }), 'u1', seen())).toBe(false);
    expect(isUnread(agent('a', { id: '9', role: 'assistant' }), 'u1', seen())).toBe(false);
    // andere Person auf demselben Gerät
    expect(isUnread(agent('a', { id: '100', role: 'assistant' }), 'u2', seen())).toBe(false);
  });

  it('markSeen geht nur vorwärts (numerisch)', () => {
    markSeen('u1', 'a', '100');
    markSeen('u1', 'a', '99');
    expect(seen()[seenKey('u1', 'a')]).toBe('100');
    markSeen('u1', '', '5');
    markSeen('u1', 'b', null);
    expect(Object.keys(seen())).toEqual([seenKey('u1', 'a')]);
  });
});
