/**
 * Passt der Server der angemeldeten Sitzung zur App? Geprüft über `GET /info` beim Start und bei jeder Rückkehr in
 * die App. Ist er zu alt (oder die App zu alt für ihn), sperrt `ServerOutdatedGate` die App, bis das behoben ist.
 * Ohne Verbindung bleibt das letzte Ergebnis stehen – offline wird nichts gesperrt.
 */
import { create } from 'zustand';

import { fetchServerInfo, serverIncompatibility } from '@/api/client';
import { isDemoBaseUrl } from '@/api/demo/client';

import { useSession } from './session';

export type ServerProblem = { kind: 'serverTooOld' | 'appTooOld'; serverVersion: string };

type ServerCompatState = {
  problem: ServerProblem | null;
  checking: boolean;
};

export const useServerCompat = create<ServerCompatState>()(() => ({ problem: null, checking: false }));

let inflight: Promise<void> | null = null;

/** Server der aktuellen Sitzung prüfen. Wirft nie. */
export function checkServerCompat(): Promise<void> {
  const { status, baseUrl } = useSession.getState();
  if (status !== 'signedIn' || !baseUrl || isDemoBaseUrl(baseUrl)) return Promise.resolve();
  if (inflight) return inflight;
  useServerCompat.setState({ checking: true });
  const run = (async () => {
    try {
      const info = await fetchServerInfo(baseUrl);
      if (useSession.getState().baseUrl !== baseUrl) return;
      const kind = serverIncompatibility(info);
      useServerCompat.setState({ problem: kind ? { kind, serverVersion: info.serverVersion ?? '' } : null });
    } catch {
      // Nicht erreichbar o. Ä.: nichts ändern.
    } finally {
      useServerCompat.setState({ checking: false });
    }
  })();
  inflight = run;
  void run.finally(() => {
    inflight = null;
  });
  return run;
}

// Andere Sitzung, anderer Server: altes Ergebnis verwerfen.
useSession.subscribe((state, prev) => {
  if (state.baseUrl !== prev.baseUrl || state.status !== prev.status) useServerCompat.setState({ problem: null });
});
