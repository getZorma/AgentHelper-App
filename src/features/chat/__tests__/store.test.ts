/// <reference types="jest" />
import type { Message, SendResult } from '@/api/types';

import { compareIds, type PendingItem, useChatStore } from '../store';

const msg = (id: string, role: Message['role'] = 'assistant', extra: Partial<Message> = {}): Message => ({
  id,
  role,
  text: `Text ${id}`,
  createdAt: '2026-01-01T10:00:00.000Z',
  agent: null,
  sources: [],
  audio: null,
  confirmations: [],
  ...extra,
});

const pending = (clientId: string, extra: Partial<PendingItem> = {}): PendingItem => ({
  clientId,
  kind: 'text',
  text: 'Hallo',
  status: 'sending',
  createdAt: '2026-01-01T10:00:00.000Z',
  ...extra,
});

const ids = () => useChatStore.getState().messages.map((m) => m.id);
const store = () => useChatStore.getState();

beforeEach(() => store().reset());

describe('compareIds', () => {
  it('vergleicht numerisch, nicht lexikografisch', () => {
    expect(compareIds('99', '100')).toBeLessThan(0);
    expect(compareIds('100', '99')).toBeGreaterThan(0);
    expect(compareIds('7', '7')).toBe(0);
    expect(compareIds('9007199254740993', '9007199254740992')).toBeGreaterThan(0); // > 2^53
  });

  it('sortiert eine Liste korrekt', () => {
    expect(['1000', '99', '100', '9', '10'].sort(compareIds)).toEqual(['9', '10', '99', '100', '1000']);
  });
});

describe('mergeMessages', () => {
  it('sortiert numerisch nach id (99 vor 100)', () => {
    store().mergeMessages([msg('100'), msg('99'), msg('1000'), msg('98')]);
    expect(ids()).toEqual(['98', '99', '100', '1000']);
  });

  it('entfernt Duplikate und überschreibt mit der neueren Fassung', () => {
    store().mergeMessages([msg('1'), msg('2')]);
    store().mergeMessages([msg('2', 'assistant', { text: 'neu' }), msg('3')]);
    expect(ids()).toEqual(['1', '2', '3']);
    expect(store().messages[1].text).toBe('neu');
  });

  it('fügt ältere Seiten vorn an und neuere hinten', () => {
    store().mergeMessages([msg('50'), msg('51')]);
    store().mergeMessages([msg('48'), msg('49')]);
    store().mergeMessages([msg('52')]);
    expect(ids()).toEqual(['48', '49', '50', '51', '52']);
  });

  it('ist bei leerer Eingabe ein No-op (gleiche Referenz)', () => {
    store().mergeMessages([msg('1')]);
    const before = store().messages;
    store().mergeMessages([]);
    expect(store().messages).toBe(before);
  });

  it('übernimmt Änderungen an Bestätigungen (Karte verschwindet nach Entscheidung)', () => {
    const conf = { id: 'c1', text: 't', approveLabel: 'Ja', denyLabel: 'Nein', expiresAt: '2026-01-01T11:00:00.000Z' };
    store().mergeMessages([msg('5', 'assistant', { confirmations: [conf] })]);
    store().mergeMessages([msg('5', 'assistant', { confirmations: [] })]);
    expect(store().messages[0].confirmations).toEqual([]);
  });
});

describe('pending', () => {
  const result = (clientId: string, userId: string, replyIds: string[]): SendResult => ({
    clientId,
    userMessage: msg(userId, 'user'),
    replies: replyIds.map((i) => msg(i)),
  });

  it('addPending ersetzt Einträge mit gleicher clientId', () => {
    store().addPending(pending('a', { text: 'eins' }));
    store().addPending(pending('b'));
    store().addPending(pending('a', { text: 'zwei' }));
    expect(store().pending.map((p) => [p.clientId, p.text])).toEqual([
      ['b', 'Hallo'],
      ['a', 'zwei'],
    ]);
  });

  it('resolvePending entfernt den Eintrag und fügt Nutzer- und Antwortnachrichten ein', () => {
    store().mergeMessages([msg('10')]);
    store().addPending(pending('a'));
    store().addPending(pending('b'));
    store().resolvePending('a', result('a', '11', ['12']));
    expect(store().pending.map((p) => p.clientId)).toEqual(['b']);
    expect(ids()).toEqual(['10', '11', '12']);
  });

  it('resolvePending merkt sich die lokale Audio-URI für Sprachnachrichten', () => {
    store().addPending(pending('v', { kind: 'voice', localAudioUri: 'file:///x.m4a', durationMs: 3000 }));
    const r = result('v', '20', ['21']);
    r.userMessage.audio = { id: 'aud', durationMs: 3000, kind: 'voice', transcript: 'Hallo' };
    store().resolvePending('v', r);
    expect(store().localAudio['20']).toBe('file:///x.m4a');
  });

  it('resolvePending ohne Audio legt keine lokale URI an', () => {
    store().addPending(pending('t', { localAudioUri: 'file:///x.m4a' }));
    store().resolvePending('t', result('t', '30', ['31']));
    expect(store().localAudio).toEqual({});
  });

  it('resolvePending ist idempotent bei bereits gepollten Nachrichten (keine Doppelten)', () => {
    store().addPending(pending('a'));
    store().mergeMessages([msg('11', 'user'), msg('12')]); // Polling war schneller
    store().resolvePending('a', result('a', '11', ['12']));
    expect(ids()).toEqual(['11', '12']);
  });

  it('failPending markiert nur den passenden Eintrag; retryPending setzt zurück', () => {
    store().addPending(pending('a'));
    store().addPending(pending('b'));
    store().failPending('a', 'Server nicht erreichbar');
    expect(store().pending.find((p) => p.clientId === 'a')).toMatchObject({ status: 'failed', error: 'Server nicht erreichbar' });
    expect(store().pending.find((p) => p.clientId === 'b')).toMatchObject({ status: 'sending' });
    store().retryPending('a');
    expect(store().pending.find((p) => p.clientId === 'a')).toMatchObject({ status: 'sending', error: undefined });
  });

  it('removePending entfernt den Eintrag', () => {
    store().addPending(pending('a'));
    store().removePending('a');
    store().removePending('gibt-es-nicht');
    expect(store().pending).toEqual([]);
  });
});

describe('Sonstiges', () => {
  it('addNotice hängt Hinweise hinter die letzte Nachricht', () => {
    store().addNotice('Vorher');
    store().mergeMessages([msg('5'), msg('6')]);
    store().addNotice('Agent gewechselt');
    expect(store().notices.map((n) => [n.text, n.afterId])).toEqual([
      ['Vorher', null],
      ['Agent gewechselt', '6'],
    ]);
    expect(new Set(store().notices.map((n) => n.id)).size).toBe(2);
  });

  it('markDecided / setAwaitingReplyAfter / setHasMore / setLoaded', () => {
    store().markDecided('c1', { settled: 'approved', notice: 'ok' });
    store().setAwaitingReplyAfter('7');
    store().setHasMore(false);
    store().setLoaded(true);
    expect(store()).toMatchObject({ decided: { c1: { settled: 'approved', notice: 'ok' } }, awaitingReplyAfter: '7', hasMore: false, loaded: true });
  });

  it('reset leert alles', () => {
    store().mergeMessages([msg('1')]);
    store().addPending(pending('a'));
    store().addNotice('x');
    store().markDecided('c', { settled: 'denied', notice: 'n' });
    store().setLoaded(true);
    store().reset();
    expect(store()).toMatchObject({ messages: [], pending: [], notices: [], decided: {}, localAudio: {}, hasMore: true, loaded: false, awaitingReplyAfter: null });
  });
});
