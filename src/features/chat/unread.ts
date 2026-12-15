/**
 * „Ungelesen“ je Agenten-Chat: Der Server liefert in `GET /me` die letzte Nachricht jedes Chats, die App merkt sich
 * pro Chat, bis wohin gelesen wurde (`preferences.lastSeen`). Neu ist, was danach vom Assistenten kam – etwa eine
 * Erinnerung, während ein anderer Chat offen ist.
 */
import type { AgentSummary, Me } from '@/api/types';
import { usePreferences } from '@/state/preferences';

import { compareIds } from './store';

export const seenKey = (userId: string, slug: string) => `${userId}:${slug}`;

/** Chat bis zu dieser Nachricht als gelesen merken (nur vorwärts). */
export function markSeen(userId: string, slug: string, messageId: string | null | undefined): void {
  if (!slug || !messageId) return;
  const prefs = usePreferences.getState();
  const key = seenKey(userId, slug);
  const seen = prefs.lastSeen[key];
  if (seen && compareIds(seen, messageId) >= 0) return;
  // Neu einsortieren, damit beim Kappen die ältesten Einträge herausfallen
  const { [key]: _old, ...rest } = prefs.lastSeen;
  prefs.set({ lastSeen: { ...rest, [key]: messageId } });
}

/**
 * Chats, die dieses Gerät noch nie gesehen hat, gelten als gelesen (sonst wäre nach dem Update alles „neu“);
 * was danach dazukommt, ist neu.
 * Aufrufen, sobald das Profil geladen ist.
 */
export function adoptUnseenChats(me: Me): void {
  const { lastSeen, set } = usePreferences.getState();
  const fresh: Record<string, string> = {};
  for (const a of me.agents) {
    const key = seenKey(me.user.id, a.slug);
    if (lastSeen[key]) continue;
    // Leerer Chat (`null`): ab Anfang merken – sonst wäre die erste Nachricht darin (etwa eine Erinnerung) nie „neu“.
    // Fehlt das Feld ganz (älterer Server), nichts merken.
    if (a.lastMessage) fresh[key] = a.lastMessage.id;
    else if (a.lastMessage === null) fresh[key] = '0';
  }
  if (Object.keys(fresh).length) set({ lastSeen: { ...lastSeen, ...fresh } });
}

/** Hat der Assistent in diesem Chat etwas geschrieben, das noch nicht gelesen ist? */
export function isUnread(agent: AgentSummary, userId: string, lastSeen: Record<string, string>): boolean {
  const last = agent.lastMessage;
  if (!last || last.role !== 'assistant') return false;
  const seen = lastSeen[seenKey(userId, agent.slug)];
  return !!seen && compareIds(last.id, seen) > 0;
}
