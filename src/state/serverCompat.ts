/**
 * Passt der Server des aktiven Kontos zur App? Geprüft über `GET /info` beim Start, bei jedem Kontowechsel und bei
 * jeder Rückkehr in die App. Ist er zu alt (oder die App zu alt für ihn), sperrt `ServerOutdatedGate` die App, bis das behoben ist.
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

/** Die laufende Prüfung – je Server eine, damit ein Kontowechsel nicht auf die Antwort des vorigen Servers wartet. */
let inflight: { baseUrl: string; run: Promise<void> } | null = null;

/** Server des aktiven Kontos prüfen. Wirft nie. */
export function checkServerCompat(): Promise<void> {
  const { status, baseUrl } = useSession.getState();
  if (status !== 'signedIn' || !baseUrl || isDemoBaseUrl(baseUrl)) return Promise.resolve();
  if (inflight?.baseUrl === baseUrl) return inflight.run;
  useServerCompat.setState({ checking: true });
  const run = (async () => {
    try {
      const info = await fetchServerInfo(baseUrl);
      // Inzwischen ab- oder umgemeldet? Dann gehört das Ergebnis nicht mehr hierher.
      const now = useSession.getState();
      if (now.status !== 'signedIn' || now.baseUrl !== baseUrl) return;
      const kind = serverIncompatibility(info);
      useServerCompat.setState({ problem: kind ? { kind, serverVersion: info.serverVersion ?? '' } : null });
    } catch {
      // Nicht erreichbar o. Ä.: nichts ändern.
    }
  })();
  const entry = { baseUrl, run };
  inflight = entry;
  void run.finally(() => {
    // Läuft schon die Prüfung für ein anderes Konto, bleibt deren „prüft gerade“ stehen.
    if (inflight !== entry) return;
    inflight = null;
    useServerCompat.setState({ checking: false });
  });
  return run;
}

// Anderes Konto, anderer Server: altes Ergebnis verwerfen und gleich neu prüfen. (`ServerOutdatedGate` prüft nur bei
// der Anmeldung und bei der Rückkehr in die App – ein Wechsel zwischen zwei Konten ändert den Status nicht.)
useSession.subscribe((state, prev) => {
  if (state.baseUrl === prev.baseUrl && state.status === prev.status) return;
  useServerCompat.setState({ problem: null });
  if (state.status === 'signedIn') void checkServerCompat();
});
