/**
 * „Ungelesen“ je Agenten-Chat: Der Server liefert in `GET /me` die letzte Nachricht jedes Chats, die App merkt sich
 * pro Chat, bis wohin gelesen wurde (`preferences.lastSeen`). Neu ist, was danach vom Assistenten kam – etwa eine
 * Erinnerung, während ein anderer Chat offen ist.
 *
 * Gemerkt wird je Konto: `scope` ist überall `chatScope(baseUrl, userId)` aus `state/session.ts` (Server + Person),
 * denn dieselbe User-ID gibt es auf verschiedenen Servern.
 */
import type { AgentSummary, Me } from '@/api/types';
import { usePreferences } from '@/state/preferences';

import { compareIds } from './store';

export const seenKey = (scope: string, slug: string) => `${scope}:${slug}`;

/**
 * Schlüssel der App-Versionen mit nur einem Konto: `<user-id>:<slug>`, ohne Server. Jeder neue Schlüssel beginnt mit
 * der Base-URL und enthält darum `://`.
 */
const isLegacyKey = (key: string) => !key.includes('://');

/** Chat bis zu dieser Nachricht als gelesen merken (nur vorwärts). */
export function markSeen(scope: string, slug: string, messageId: string | null | undefined): void {
  if (!scope || !slug || !messageId) return;
  const prefs = usePreferences.getState();
  const key = seenKey(scope, slug);
  const seen = prefs.lastSeen[key];
  if (seen && compareIds(seen, messageId) >= 0) return;
  // Neu einsortieren, damit beim Kappen die ältesten Einträge herausfallen
  const { [key]: _old, ...rest } = prefs.lastSeen;
  prefs.set({ lastSeen: { ...rest, [key]: messageId } });
}

/**
 * Chats, die dieses Gerät noch nie gesehen hat, gelten als gelesen (sonst wäre nach dem Update alles „neu“);
 * was danach dazukommt, ist neu.
 * Aufrufen, sobald das Profil eines Kontos geladen ist.
 *
 * Alte Schlüssel ohne Server übernimmt das erste Konto, dessen Profil nach dem Update geladen wird (das war bis dahin
 * das einzige); der Rest wird verworfen.
 */
export function adoptUnseenChats(me: Me, scope: string): void {
  if (!scope) return;
  const { lastSeen, set } = usePreferences.getState();
  const hasLegacy = Object.keys(lastSeen).some(isLegacyKey);
  const kept = hasLegacy ? Object.fromEntries(Object.entries(lastSeen).filter(([key]) => !isLegacyKey(key))) : lastSeen;
  const fresh: Record<string, string> = {};
  for (const a of me.agents) {
    const key = seenKey(scope, a.slug);
    if (kept[key]) continue;
    const legacy = hasLegacy ? lastSeen[`${me.user.id}:${a.slug}`] : undefined;
    // Leerer Chat (`null`): ab Anfang merken – sonst wäre die erste Nachricht darin (etwa eine Erinnerung) nie „neu“.
    // Fehlt das Feld ganz (älterer Server), nichts merken.
    if (legacy) fresh[key] = legacy;
    else if (a.lastMessage) fresh[key] = a.lastMessage.id;
    else if (a.lastMessage === null) fresh[key] = '0';
  }
  if (hasLegacy || Object.keys(fresh).length) set({ lastSeen: { ...kept, ...fresh } });
}

/** Hat der Assistent in diesem Chat etwas geschrieben, das noch nicht gelesen ist? */
export function isUnread(agent: AgentSummary, scope: string, lastSeen: Record<string, string>): boolean {
  const last = agent.lastMessage;
  if (!last || last.role !== 'assistant') return false;
  const seen = lastSeen[seenKey(scope, agent.slug)];
  return !!seen && compareIds(last.id, seen) > 0;
}

/**
 * Wartet in irgendeinem Chat dieses Profils eine ungelesene Antwort? Fürs Server-Menü: `me` und `scope` eines
 * beliebigen (auch nicht aktiven) Kontos. `except`: der gerade offene Chat.
 */
export function hasUnread(me: Me, scope: string, lastSeen: Record<string, string>, except?: string): boolean {
  return me.agents.some((a) => a.slug !== except && isUnread(a, scope, lastSeen));
}
