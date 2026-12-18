/**
 * Konto-Scope für Audio: Nachrichten- und Audio-IDs sind Zahlen und kommen auf jedem Server (und bei jeder Person)
 * vor. Cache- und Wiedergabeschlüssel enthalten deshalb das aktive Konto (`activeId`; je Server + Person eindeutig).
 * Gelesen wird die Sitzung erst beim Aufruf – `session.ts` importiert dieses Verzeichnis, nicht umgekehrt beim Laden.
 */
import { useSession } from '@/state/session';

export function audioScope(): string {
  return useSession.getState().activeId ?? '';
}
