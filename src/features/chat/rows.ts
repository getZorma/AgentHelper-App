/** Macht aus Nachrichten, ausstehenden Sendungen und Hinweisen die Zeilen der Chat-Liste. */
import type { Message } from '@/api/types';

import type { ChatNotice, PendingItem } from './store';
import { chatStrings as s } from './strings';

export type Row =
  | { type: 'date'; key: string; label: string }
  | {
      type: 'message';
      key: string;
      message: Message;
      /** Name des Agenten über der Antwort, wenn er sich gegenüber der vorigen Antwort ändert. */
      agentLabel: string | null;
      /** Gleiche Rolle wie die Zeile darüber → engerer Abstand. */
      continued: boolean;
    }
  | { type: 'pending'; key: string; item: PendingItem; continued: boolean }
  | { type: 'notice'; key: string; text: string }
  | { type: 'typing'; key: 'typing'; agentName: string | null };

function pad(n: number) {
  return n < 10 ? `0${n}` : String(n);
}

export function dayKey(iso: string): string {
  const d = new Date(iso);
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
}

export function formatTime(iso: string): string {
  const d = new Date(iso);
  return `${pad(d.getHours())}:${pad(d.getMinutes())}`;
}

const WEEKDAYS = ['Sonntag', 'Montag', 'Dienstag', 'Mittwoch', 'Donnerstag', 'Freitag', 'Samstag'];
const MONTHS = [
  'Januar',
  'Februar',
  'März',
  'April',
  'Mai',
  'Juni',
  'Juli',
  'August',
  'September',
  'Oktober',
  'November',
  'Dezember',
];

export function dayLabel(iso: string, now = new Date()): string {
  const d = new Date(iso);
  const startOf = (x: Date) => new Date(x.getFullYear(), x.getMonth(), x.getDate()).getTime();
  const diffDays = Math.round((startOf(now) - startOf(d)) / 86_400_000);
  if (diffDays === 0) return s.today;
  if (diffDays === 1) return s.yesterday;
  if (diffDays > 1 && diffDays < 7) return WEEKDAYS[d.getDay()];
  const base = `${d.getDate()}. ${MONTHS[d.getMonth()]}`;
  return d.getFullYear() === now.getFullYear() ? `${WEEKDAYS[d.getDay()]}, ${base}` : `${base} ${d.getFullYear()}`;
}

export function formatDuration(ms: number): string {
  const total = Math.max(0, Math.round(ms / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const sec = total % 60;
  return h ? `${h}:${pad(m)}:${pad(sec)}` : `${m}:${pad(sec)}`;
}

export function buildRows(o: {
  messages: Message[];
  pending: PendingItem[];
  notices: ChatNotice[];
  typing: boolean;
  typingAgentName: string | null;
}): Row[] {
  const rows: Row[] = [];
  let lastDay: string | null = null;
  let lastRole: string | null = null;
  let lastAgent: string | null = null;

  const pushDate = (iso: string) => {
    const k = dayKey(iso);
    if (k !== lastDay) {
      rows.push({ type: 'date', key: `date-${k}`, label: dayLabel(iso) });
      lastDay = k;
      lastRole = null;
    }
  };

  // Hinweise hängen hinter einer Nachricht (afterId); ohne Anker (Verlauf war leer) stehen sie vorn.
  const ids = new Set(o.messages.map((m) => m.id));
  const noticesAfter = new Map<string | null, ChatNotice[]>();
  for (const n of o.notices) {
    const anchor = n.afterId !== null && ids.has(n.afterId) ? n.afterId : null;
    noticesAfter.set(anchor, [...(noticesAfter.get(anchor) ?? []), n]);
  }
  const pushNotices = (afterId: string | null) => {
    for (const n of noticesAfter.get(afterId) ?? []) {
      pushDate(n.createdAt);
      rows.push({ type: 'notice', key: n.id, text: n.text });
      lastRole = 'notice';
    }
  };

  pushNotices(null);
  for (const m of o.messages) {
    pushDate(m.createdAt);
    let agentLabel: string | null = null;
    if (m.role === 'assistant' && m.agent) {
      if (m.agent.name !== lastAgent) agentLabel = m.agent.name;
      lastAgent = m.agent.name;
    }
    rows.push({ type: 'message', key: m.id, message: m, agentLabel, continued: lastRole === m.role && !agentLabel });
    lastRole = m.role;
    pushNotices(m.id);
  }

  // Wartende Einträge, deren Nachricht schon im Verlauf steht (z. B. ein Poll war schneller), nicht doppelt zeigen
  const delivered = new Set(o.messages.flatMap((m) => (m.clientId ? [m.clientId] : [])));
  const pending = [...o.pending].filter((p) => !delivered.has(p.clientId)).sort((a, b) => a.createdAt.localeCompare(b.createdAt));
  for (const p of pending) {
    pushDate(p.createdAt);
    rows.push({ type: 'pending', key: `pending-${p.clientId}`, item: p, continued: lastRole === 'user' });
    lastRole = 'user';
  }

  if (o.typing) rows.push({ type: 'typing', key: 'typing', agentName: o.typingAgentName });
  return rows;
}
