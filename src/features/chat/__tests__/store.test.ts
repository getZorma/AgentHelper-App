import type { Message, SendResult } from '@/api/types';

import { chatOfPending, compareIds, getChat, type PendingItem, useChatStore } from '../store';

const msg = (id: string, role: Message['role'] = 'assistant', extra: Partial<Message> = {}): Message => ({
  id,
  role,
  text: `Text ${id}`,
  createdAt: '2026-01-01T10:00:00.000Z',
  clientId: null,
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

const A = 'assistent';
const ids = (chat = A) => getChat(chat).messages.map((m) => m.id);
const chat = (key = A) => getChat(key);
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
    store().mergeMessages(A, [msg('100'), msg('99'), msg('1000'), msg('98')]);
    expect(ids()).toEqual(['98', '99', '100', '1000']);
  });

  it('entfernt Duplikate und überschreibt mit der neueren Fassung', () => {
    store().mergeMessages(A, [msg('1'), msg('2')]);
    store().mergeMessages(A, [msg('2', 'assistant', { text: 'neu' }), msg('3')]);
    expect(ids()).toEqual(['1', '2', '3']);
    expect(chat().messages[1].text).toBe('neu');
  });

  it('fügt ältere Seiten vorn an und neuere hinten', () => {
    store().mergeMessages(A, [msg('50'), msg('51')]);
    store().mergeMessages(A, [msg('48'), msg('49')]);
    store().mergeMessages(A, [msg('52')]);
    expect(ids()).toEqual(['48', '49', '50', '51', '52']);
  });

  it('ist bei leerer Eingabe ein No-op (gleiche Referenz)', () => {
    store().mergeMessages(A, [msg('1')]);
    const before = chat().messages;
    store().mergeMessages(A, []);
    expect(chat().messages).toBe(before);
  });

  it('übernimmt Änderungen an Bestätigungen (Karte verschwindet nach Entscheidung)', () => {
    const conf = { id: 'c1', text: 't', approveLabel: 'Ja', denyLabel: 'Nein', expiresAt: '2026-01-01T11:00:00.000Z' };
    store().mergeMessages(A, [msg('5', 'assistant', { confirmations: [conf] })]);
    store().mergeMessages(A, [msg('5', 'assistant', { confirmations: [] })]);
    expect(chat().messages[0].confirmations).toEqual([]);
  });
});

describe('pending', () => {
  const result = (clientId: string, userId: string, replyIds: string[]): SendResult => ({
    clientId,
    userMessage: msg(userId, 'user'),
    replies: replyIds.map((i) => msg(i)),
  });

  it('addPending ersetzt Einträge mit gleicher clientId', () => {
    store().addPending(A, pending('a', { text: 'eins' }));
    store().addPending(A, pending('b'));
    store().addPending(A, pending('a', { text: 'zwei' }));
    expect(chat().pending.map((p) => [p.clientId, p.text])).toEqual([
      ['b', 'Hallo'],
      ['a', 'zwei'],
    ]);
  });

  it('resolvePending entfernt den Eintrag und fügt Nutzer- und Antwortnachrichten ein', () => {
    store().mergeMessages(A, [msg('10')]);
    store().addPending(A, pending('a'));
    store().addPending(A, pending('b'));
    store().resolvePending('a', result('a', '11', ['12']));
    expect(chat().pending.map((p) => p.clientId)).toEqual(['b']);
    expect(ids()).toEqual(['10', '11', '12']);
  });

  it('resolvePending merkt sich die lokale Audio-URI für Sprachnachrichten', () => {
    store().addPending(A, pending('v', { kind: 'voice', localAudioUri: 'file:///x.m4a', durationMs: 3000 }));
    const r = result('v', '20', ['21']);
    r.userMessage.audio = { id: 'aud', durationMs: 3000, kind: 'voice', transcript: 'Hallo' };
    store().resolvePending('v', r);
    expect(store().localAudio['20']).toBe('file:///x.m4a');
  });

  it('resolvePending ohne Audio legt keine lokale URI an', () => {
    store().addPending(A, pending('t', { localAudioUri: 'file:///x.m4a' }));
    store().resolvePending('t', result('t', '30', ['31']));
    expect(store().localAudio).toEqual({});
  });

  it('resolvePending ist idempotent bei bereits gepollten Nachrichten (keine Doppelten)', () => {
    store().addPending(A, pending('a'));
    store().mergeMessages(A, [msg('11', 'user'), msg('12')]); // Polling war schneller
    store().resolvePending('a', result('a', '11', ['12']));
    expect(ids()).toEqual(['11', '12']);
  });

  it('failPending markiert nur den passenden Eintrag; retryPending setzt zurück', () => {
    store().addPending(A, pending('a'));
    store().addPending(A, pending('b'));
    store().failPending('a', 'Server nicht erreichbar');
    expect(chat().pending.find((p) => p.clientId === 'a')).toMatchObject({ status: 'failed', error: 'Server nicht erreichbar' });
    expect(chat().pending.find((p) => p.clientId === 'b')).toMatchObject({ status: 'sending' });
    store().retryPending('a');
    expect(chat().pending.find((p) => p.clientId === 'a')).toMatchObject({ status: 'sending', error: undefined });
  });

  it('removePending entfernt den Eintrag', () => {
    store().addPending(A, pending('a'));
    store().removePending('a');
    store().removePending('gibt-es-nicht');
    expect(chat().pending).toEqual([]);
  });
});

describe('Sonstiges', () => {
  it('addNotice hängt Hinweise hinter die letzte Nachricht', () => {
    store().addNotice(A, 'Vorher');
    store().mergeMessages(A, [msg('5'), msg('6')]);
    store().addNotice(A, 'Agent gewechselt');
    expect(chat().notices.map((n) => [n.text, n.afterId])).toEqual([
      ['Vorher', null],
      ['Agent gewechselt', '6'],
    ]);
    expect(new Set(chat().notices.map((n) => n.id)).size).toBe(2);
  });

  it('markDecided / setAwaitingReplyAfter / setHasMore / setLoaded', () => {
    store().markDecided('c1', { settled: 'approved', notice: 'ok' });
    store().setAwaitingReplyAfter(A, '7');
    store().setHasMore(A, false);
    store().setLoaded(A, true);
    expect(store().decided).toEqual({ c1: { settled: 'approved', notice: 'ok' } });
    expect(chat()).toMatchObject({ awaitingReplyAfter: '7', hasMore: false, loaded: true });
  });

  it('reset leert alles', () => {
    store().mergeMessages(A, [msg('1')]);
    store().addPending(A, pending('a'));
    store().addNotice(A, 'x');
    store().markDecided('c', { settled: 'denied', notice: 'n' });
    store().setLoaded(A, true);
    store().reset();
    expect(store()).toMatchObject({ active: null, chats: {}, decided: {}, localAudio: {} });
    expect(chat()).toMatchObject({ messages: [], pending: [], notices: [], hasMore: true, loaded: false, awaitingReplyAfter: null });
  });
});

describe('Chats je Agent', () => {
  const B = 'buchhaltung';
  const result = (clientId: string, userId: string, replyIds: string[]): SendResult => ({
    clientId,
    userMessage: msg(userId, 'user'),
    replies: replyIds.map((i) => msg(i)),
  });

  it('hält Verläufe getrennt', () => {
    store().mergeMessages(A, [msg('1'), msg('2')]);
    store().mergeMessages(B, [msg('3')]);
    expect(ids(A)).toEqual(['1', '2']);
    expect(ids(B)).toEqual(['3']);
    expect(getChat('gibt-es-nicht').messages).toEqual([]);
  });

  it('löst eine wartende Nachricht in ihrem Chat auf, auch wenn inzwischen ein anderer offen ist', () => {
    store().setActive(A);
    store().addPending(A, pending('a'));
    store().setActive(B);
    expect(chatOfPending('a')).toBe(A);
    store().resolvePending('a', result('a', '10', ['11']));
    expect(ids(A)).toEqual(['10', '11']);
    expect(ids(B)).toEqual([]);
    expect(chat(A).pending).toEqual([]);
  });

  it('failPending / retryPending / removePending finden den Chat über die clientId', () => {
    store().addPending(B, pending('b'));
    store().failPending('b', 'weg');
    expect(chat(B).pending[0]).toMatchObject({ status: 'failed', error: 'weg' });
    store().retryPending('b');
    expect(chat(B).pending[0]).toMatchObject({ status: 'sending' });
    store().removePending('b');
    expect(chat(B).pending).toEqual([]);
    store().failPending('unbekannt', 'x');
    expect(Object.keys(store().chats)).toEqual([B]);
  });

  it('leere Merges legen keinen Chat an', () => {
    store().mergeMessages(B, []);
    expect(store().chats).toEqual({});
  });
});
