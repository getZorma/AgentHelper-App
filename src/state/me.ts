/** Profil der angemeldeten Person: Nutzer, aktueller Agent, wählbare Agenten, Server-Funktionen (`GET /me`). */
import { useCallback } from 'react';
import { create } from 'zustand';

import { ApiError } from '@/api/client';
import type { Me, Message } from '@/api/types';

import { getApi } from './session';

type MeState = {
  me: Me | null;
  loading: boolean;
  /** Anzeigbarer Fehlertext des letzten Ladeversuchs. */
  error: string | null;
};

export const useMeStore = create<MeState>()(() => ({ me: null, loading: false, error: null }));

let inflight: Promise<void> | null = null;

/** `GET /me` laden. Parallele Aufrufe teilen sich eine Anfrage. Wirft nicht – Fehler stehen in `error`. */
export function refreshMe(): Promise<void> {
  const api = getApi();
  if (!api) return Promise.resolve();
  if (inflight) return inflight;

  useMeStore.setState({ loading: true });
  const run = (async () => {
    try {
      const me = await api.me();
      // Zwischenzeitlich ab- oder umgemeldet? Dann gehört die Antwort nicht mehr hierher.
      if (getApi() !== api) return;
      useMeStore.setState({ me, loading: false, error: null });
    } catch (e) {
      if (getApi() !== api) return;
      useMeStore.setState({ loading: false, error: e instanceof ApiError ? e.message : 'Profil konnte nicht geladen werden.' });
    }
  })();
  inflight = run;
  void run.finally(() => {
    if (inflight === run) inflight = null;
  });
  return run;
}

/** Agent wechseln (`null` = zurück zum Standard). Wirft `ApiError`, wenn der Server ablehnt. */
export async function setCurrentAgent(slug: string | null): Promise<void> {
  const api = getApi();
  if (!api) return;
  const me = await api.setAgent(slug);
  if (getApi() !== api) return;
  useMeStore.setState({ me, error: null });
}

/**
 * Nach Antworten des Servers: Hat sich der aktive Agent geändert (Befehl `/agent …`, „IT-Support, …“, Antwort von
 * einem anderen Agenten), das Profil neu laden, damit die Kopfzeile stimmt. Antworten ohne Agent sind Befehle oder
 * Hinweise – auch dann lieber nachsehen.
 */
export function syncAgentFrom(replies: Message[]): void {
  const current = useMeStore.getState().me?.currentAgent?.slug ?? null;
  if (replies.some((m) => m.role === 'assistant' && (m.agent === null || m.agent.slug !== current))) void refreshMe();
}

/** Profil verwerfen – ruft `state/session.ts` bei jeder Ab- oder Ummeldung auf (das Profil gehört zur Sitzung). */
export function resetMe(): void {
  inflight = null;
  useMeStore.setState({ me: null, loading: false, error: null });
}

export function useMe(): {
  me: Me | null;
  refresh(): Promise<void>;
  setAgent(slug: string | null): Promise<void>;
  loading: boolean;
  error: string | null;
} {
  const me = useMeStore((s) => s.me);
  const loading = useMeStore((s) => s.loading);
  const error = useMeStore((s) => s.error);
  const refresh = useCallback(() => refreshMe(), []);
  const setAgent = useCallback((slug: string | null) => setCurrentAgent(slug), []);
  return { me, refresh, setAgent, loading, error };
}
