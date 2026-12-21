import type { Message } from '@/api/types';
import { usePreferences } from '@/state/preferences';

import { buildRows, dayKey, dayLabel, formatDuration, formatTime } from '../rows';
import type { ChatNotice, PendingItem } from '../store';

const msg = (id: string, role: Message['role'], createdAt: string, agentName: string | null = null): Message => ({
  id,
  role,
  text: id,
  createdAt,
  clientId: null,
  agent: agentName ? { slug: agentName.toLowerCase(), name: agentName } : null,
  sources: [],
  audio: null,
  confirmations: [],
});

const base = { pending: [] as PendingItem[], notices: [] as ChatNotice[], typing: false, typingAgentName: null };
const noon = (d: string) => `${d}T12:00:00`; // lokale Zeit, damit Tageswechsel nicht von der Zeitzone abhängen

describe('buildRows', () => {
  it('fügt Datumszeilen bei Tageswechsel ein', () => {
    const rows = buildRows({
      ...base,
      messages: [msg('1', 'user', noon('2026-03-01')), msg('2', 'assistant', noon('2026-03-01')), msg('3', 'user', noon('2026-03-02'))],
    });
    expect(rows.map((r) => r.type)).toEqual(['date', 'message', 'message', 'date', 'message']);
  });

  it('markiert aufeinanderfolgende Nachrichten derselben Rolle als continued', () => {
    const rows = buildRows({
      ...base,
      messages: [msg('1', 'user', noon('2026-03-01')), msg('2', 'user', noon('2026-03-01')), msg('3', 'assistant', noon('2026-03-01'))],
    });
    const m = rows.filter((r) => r.type === 'message') as Extract<(typeof rows)[number], { type: 'message' }>[];
    expect(m.map((r) => r.continued)).toEqual([false, true, false]);
  });

  it('zeigt den Agentennamen nur bei Wechsel', () => {
    const rows = buildRows({
      ...base,
      messages: [
        msg('1', 'assistant', noon('2026-03-01'), 'Assistent'),
        msg('2', 'assistant', noon('2026-03-01'), 'Assistent'),
        msg('3', 'assistant', noon('2026-03-01'), 'IT-Support'),
        msg('4', 'assistant', noon('2026-03-01'), null),
      ],
    });
    const labels = rows.filter((r) => r.type === 'message').map((r: any) => r.agentLabel);
    expect(labels).toEqual(['Assistent', null, 'IT-Support', null]);
  });

  it('hängt ausstehende Sendungen und die Tippanzeige hinten an', () => {
    const p: PendingItem = { clientId: 'c', kind: 'text', text: 'x', status: 'sending', createdAt: new Date().toISOString() };
    const rows = buildRows({ ...base, messages: [], pending: [p], typing: true, typingAgentName: 'Assistent' });
    expect(rows.map((r) => r.type)).toEqual(['date', 'pending', 'typing']);
    expect(rows.at(-1)).toMatchObject({ type: 'typing', agentName: 'Assistent' });
  });

  it('platziert Hinweise hinter ihrer Nachricht, ohne gültigen Anker vorn', () => {
    const notices: ChatNotice[] = [
      { id: 'n1', text: 'hinter 1', afterId: '1', createdAt: noon('2026-03-01') },
      { id: 'n2', text: 'verwaist', afterId: 'gibt-es-nicht', createdAt: noon('2026-03-01') },
    ];
    const rows = buildRows({ ...base, notices, messages: [msg('1', 'user', noon('2026-03-01')), msg('2', 'assistant', noon('2026-03-01'))] });
    expect(rows.map((r) => (r.type === 'notice' ? `notice:${r.text}` : r.type === 'message' ? `m${r.message.id}` : r.type))).toEqual([
      'date',
      'notice:verwaist',
      'm1',
      'notice:hinter 1',
      'm2',
    ]);
  });

  it('liefert für leeren Verlauf keine Zeilen', () => {
    expect(buildRows({ ...base, messages: [] })).toEqual([]);
  });
});

describe('Datums- und Zeitformate', () => {
  it('formatDuration', () => {
    expect(formatDuration(0)).toBe('0:00');
    expect(formatDuration(5300)).toBe('0:05');
    expect(formatDuration(65_000)).toBe('1:05');
    expect(formatDuration(3_725_000)).toBe('1:02:05');
    expect(formatDuration(-5)).toBe('0:00');
  });

  it('formatTime und dayKey nutzen lokale Zeit', () => {
    const d = new Date(2026, 2, 5, 9, 7);
    expect(formatTime(d.toISOString())).toBe('09:07');
    expect(dayKey(d.toISOString())).toBe('2026-03-05');
  });

  it('dayLabel: heute, gestern, Wochentag, Datum', () => {
    usePreferences.getState().set({ language: 'de' });
    const now = new Date(2026, 5, 15, 12, 0); // Montag, 15. Juni 2026
    const at = (y: number, m: number, d: number) => new Date(y, m, d, 9, 0).toISOString();
    expect(dayLabel(at(2026, 5, 15), now)).toBe('Heute');
    expect(dayLabel(at(2026, 5, 14), now)).toBe('Gestern');
    expect(dayLabel(at(2026, 5, 12), now)).toBe('Freitag');
    expect(dayLabel(at(2026, 4, 2), now)).toBe('Samstag, 2. Mai');
    expect(dayLabel(at(2025, 11, 24), now)).toBe('24. Dezember 2025');
  });

  it('dayLabel auf Englisch', () => {
    usePreferences.getState().set({ language: 'en' });
    const now = new Date(2026, 5, 15, 12, 0);
    const at = (y: number, m: number, d: number) => new Date(y, m, d, 9, 0).toISOString();
    expect(dayLabel(at(2026, 5, 15), now)).toBe('Today');
    expect(dayLabel(at(2026, 5, 14), now)).toBe('Yesterday');
    expect(dayLabel(at(2026, 5, 12), now)).toBe('Friday');
    expect(dayLabel(at(2026, 4, 2), now)).toBe('Saturday, May 2');
    expect(dayLabel(at(2025, 11, 24), now)).toBe('December 24, 2025');
    usePreferences.getState().set({ language: 'system' });
  });
});
