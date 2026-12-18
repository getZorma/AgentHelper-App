/**
 * Vollständiger Reset des Audio-Zustands bei Konto-/Serverwechsel und Abmeldung (`clearAudioCache()`, wird von
 * `session.ts` aufgerufen): Wiedergabe und Vorlesen-Reihe stoppen, Speicher-Caches (Web-Blobs, laufende Downloads)
 * leeren und alle Audiodateien löschen. Der Generationszähler lässt Downloads, die danach noch fertig werden,
 * ihr Ergebnis verwerfen.
 *
 * Absichtlich ohne Import von `session.ts`, damit `session.ts` nur dieses kleine Modul braucht.
 */
import { deleteAllAudioFiles } from './files';
import { stop as stopPlayback } from './playback';

let generation = 0;
const hooks = new Set<() => void>();

/** Zähler, der bei jedem Reset steigt – wer vor einem `await` den Stand merkt, erkennt danach einen Reset. */
export function audioGeneration(): number {
  return generation;
}

/** Baustein meldet sich an, um beim Reset seine Zwischenspeicher zu leeren. */
export function onAudioReset(fn: () => void): () => void {
  hooks.add(fn);
  return () => hooks.delete(fn);
}

export function clearAudioCache(): void {
  generation++;
  try {
    stopPlayback();
  } catch {
    // egal
  }
  for (const fn of hooks) {
    try {
      fn();
    } catch {
      // ein Baustein darf den Reset nicht verhindern
    }
  }
  deleteAllAudioFiles();
}
