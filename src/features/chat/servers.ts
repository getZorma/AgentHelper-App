/**
 * Server-Menü: Anzeige der gespeicherten Server und „ungelesen“ auf den anderen Servern.
 * Für die nicht aktiven Server fragt die App sparsam `GET /me` ab (beim Öffnen des Menüs und alle paar Minuten,
 * wenn es mehr als einen Server gibt) – über deren eigenes Token (`getApiFor`), ohne das aktive Konto anzufassen.
 */
import { AppState } from 'react-native';
import { create } from 'zustand';

import { isDemoBaseUrl } from '@/api/demo/client';
import { usePreferences } from '@/state/preferences';
import { chatScope, getApiFor, useSession, type Account } from '@/state/session';

import { hasUnread } from './unread';

/** So oft schaut die App nach neuen Antworten auf den anderen Servern (nur mit mehreren Servern). */
export const OTHER_SERVERS_REFRESH_MS = 5 * 60_000;
/** Kürzer zurückliegende Abfragen werden beim Öffnen des Menüs nicht wiederholt. */
const MIN_RECHECK_MS = 15_000;

/** Host der Base-URL (ohne `https://`, mit Port und Pfad, falls vorhanden); im Demo-Modus „Demo“. */
export function serverHost(baseUrl: string, demoLabel = 'Demo'): string {
  if (isDemoBaseUrl(baseUrl)) return demoLabel;
  return baseUrl.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '').replace(/\/+$/, '');
}

/** Zweite Zeile eines Servers im Menü: Host und Person – den Host nur, wenn er nicht schon das Label ist. */
export function serverDetail(account: Pick<Account, 'label' | 'baseUrl' | 'user'>, demoLabel = 'Demo'): string {
  const host = serverHost(account.baseUrl, demoLabel);
  const who = account.user.displayName || account.user.email;
  const parts = host === account.label ? [who] : [host, who];
  return parts.filter(Boolean).join(' · ');
}

/** Konten, die sich ohne neue Anmeldung abfragen lassen (nicht aktiv, nicht abgelaufen). */
export function pollableAccounts(accounts: Account[], activeId: string | null): Account[] {
  return accounts.filter((a) => a.id !== activeId && !a.expired && !!a.token);
}

type ServerUnreadState = {
  /** Konto-ID → ungelesene Antwort vorhanden. Fehlt ein Eintrag, ist es unbekannt (wie „nichts Neues“). */
  unread: Record<string, boolean>;
  checkedAt: number;
};

export const useServerUnread = create<ServerUnreadState>()(() => ({ unread: {}, checkedAt: 0 }));

/** Laufende Abfrage samt dem aktiven Konto, für das ihre Ziele berechnet wurden. */
let inflight: { run: Promise<void>; activeId: string | null } | null = null;
/** Zählt die Abfragen; `applied` merkt je Konto die jüngste, deren Ergebnis übernommen wurde (kein Überschreiben durch ältere). */
let runSeq = 0;
const applied = new Map<string, number>();

/**
 * `GET /me` für alle anderen Server, parallel; Fehler werden ignoriert (offline, Server weg). Ein 401 markiert das
 * Konto in `session.ts` als abgelaufen (über den Client aus `getApiFor`) – das Menü zeigt dann „Neu anmelden“.
 * Eine laufende Abfrage wird nur weiterverwendet, wenn dasselbe Konto aktiv ist; nach einem Wechsel hätte sie das
 * falsche Ziel (das neue aktive Konto statt des vorigen). Ergebnisse für das inzwischen aktive Konto werden verworfen.
 */
export function checkOtherServers(o: { force?: boolean } = {}): Promise<void> {
  const { accounts, activeId } = useSession.getState();
  if (inflight && inflight.activeId === activeId) return inflight.run;
  const targets = pollableAccounts(accounts, activeId);
  if (!targets.length) return Promise.resolve();
  if (!o.force && Date.now() - useServerUnread.getState().checkedAt < MIN_RECHECK_MS) return Promise.resolve();

  const seq = ++runSeq;
  const run = (async () => {
    const results = await Promise.all(
      targets.map(async (a): Promise<[string, boolean] | null> => {
        const api = getApiFor(a.id);
        if (!api) return null;
        try {
          const me = await api.me();
          return [a.id, hasUnread(me, chatScope(a.baseUrl, a.user.id), usePreferences.getState().lastSeen)];
        } catch {
          return null;
        }
      }),
    );
    const current = useSession.getState();
    const next = { ...useServerUnread.getState().unread };
    for (const r of results) {
      if (!r) continue;
      // Inzwischen aktiv (man liest dort gerade) oder entfernt, oder eine jüngere Abfrage war schneller.
      if (r[0] === current.activeId || !current.accounts.some((a) => a.id === r[0])) continue;
      if ((applied.get(r[0]) ?? 0) > seq) continue;
      applied.set(r[0], seq);
      next[r[0]] = r[1];
    }
    useServerUnread.setState({ unread: next, checkedAt: Date.now() });
  })();
  const entry = { run, activeId };
  inflight = entry;
  void run.finally(() => {
    if (inflight === entry) inflight = null;
  });
  return run;
}

/** Nur im Vordergrund nachsehen – im Hintergrund wäre das verschwendeter Akku und Datenverkehr. */
export function appIsActive(): boolean {
  return AppState.currentState === 'active' || AppState.currentState == null;
}

/** Hat irgendein anderer (gültiger) Server eine ungelesene Antwort? */
export function useOtherServerUnread(): boolean {
  const unread = useServerUnread((st) => st.unread);
  const accounts = useSession((st) => st.accounts);
  const activeId = useSession((st) => st.activeId);
  return accounts.some((a) => a.id !== activeId && !a.expired && unread[a.id] === true);
}

/**
 * Den Stand eines Servers vergessen – beim Wechsel dorthin (man liest ja gerade). Sonst stünde nach dem Zurückwechseln
 * kurz wieder der alte Punkt daran, bis die nächste Abfrage kommt.
 */
export function forgetServerUnread(accountId: string | null): void {
  if (!accountId) return;
  const { [accountId]: _gone, ...rest } = useServerUnread.getState().unread;
  useServerUnread.setState({ unread: rest });
}
