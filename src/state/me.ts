/**
 * Profil der angemeldeten Person im aktiven Konto: Nutzer, aktueller Agent, wählbare Agenten, Server-Funktionen
 * (`GET /me`). Für die anderen Konten (Server-Menü) gibt es `getApiFor(id).me()` – das landet nicht hier.
 */
import { useCallback } from 'react';
import { create } from 'zustand';

import { ApiError } from '@/api/client';
import type { Me } from '@/api/types';
import { strings } from '@/i18n';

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
      // Zwischenzeitlich abgemeldet oder das Konto gewechselt? Dann gehört die Antwort nicht mehr hierher.
      if (getApi() !== api) return;
      useMeStore.setState({ me, loading: false, error: null });
    } catch (e) {
      if (getApi() !== api) return;
      useMeStore.setState({ loading: false, error: e instanceof ApiError ? e.message : strings().api.profileFailed });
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

/** Profil verwerfen – ruft `state/session.ts` bei jeder Abmeldung und jedem Kontowechsel auf (das Profil gehört zum aktiven Konto). */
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
