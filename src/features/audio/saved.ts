/**
 * Gespeicherte Aufnahmen („Noch nicht gesendet“): Lange Aufnahmen liegen ab dem Senden – oder über „Später senden“ –
 * dauerhaft auf dem Gerät, bis der Server sie hat. So geht nichts verloren, wenn das Hochladen scheitert, die Sitzung
 * abläuft oder die App währenddessen beendet wird.
 *
 * - Datei: `<documents>/agenthelper-recordings/<clientId>.<ext>` – nicht im Cache (den darf das System leeren, und
 *   `clearAudioCache()` löscht ihn bei jedem Kontowechsel). Gemerkt wird nur der Dateiname: Der absolute Pfad des
 *   App-Verzeichnisses ändert sich auf iOS mit Updates.
 * - Liste: AsyncStorage (`agenthelper.savedRecordings`), je Eintrag das Konto (`scope` = `chatScope(baseUrl, userId)`).
 *   Die `clientId` bleibt über alle Versuche gleich – der Server antwortet darauf idempotent, nichts kommt doppelt an.
 * - Weg sind sie nach erfolgreichem Senden, nach „Verwerfen“ und beim Abmelden des Kontos (`forgetSavedRecordings`).
 *
 * Im Web gibt es kein Dateisystem (Aufnahmen sind `blob:`-URLs) – dort wird nichts gespeichert.
 *
 * Absichtlich ohne Import von `session.ts` und `send.ts`: Beide nutzen dieses Modul.
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { Directory, File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';
import { useShallow } from 'zustand/react/shallow';

export type SavedRecording = {
  /** Zugleich die `clientId` beim Senden. */
  clientId: string;
  /** Konto, zu dem die Aufnahme gehört (`chatScope(baseUrl, userId)`). */
  scope: string;
  /** Dateiname in `agenthelper-recordings/`. */
  file: string;
  durationMs: number;
  /** Notiz „Was soll damit passieren?“ (`''` = keine). */
  note: string;
  createdAt: string;
};

type SavedState = { items: SavedRecording[] };

const DIR = 'agenthelper-recordings';
const isWeb = Platform.OS === 'web';

function sanitize(input: unknown): SavedRecording[] {
  const list = (input as { items?: unknown } | null)?.items;
  if (!Array.isArray(list)) return [];
  const seen = new Set<string>();
  const out: SavedRecording[] = [];
  for (const raw of list) {
    const v = (raw && typeof raw === 'object' ? raw : {}) as Partial<SavedRecording>;
    if (typeof v.clientId !== 'string' || !v.clientId || seen.has(v.clientId)) continue;
    if (typeof v.scope !== 'string' || typeof v.file !== 'string' || !/^[\w.-]+$/.test(v.file)) continue;
    seen.add(v.clientId);
    out.push({
      clientId: v.clientId,
      scope: v.scope,
      file: v.file,
      durationMs: typeof v.durationMs === 'number' && v.durationMs > 0 ? v.durationMs : 0,
      note: typeof v.note === 'string' ? v.note : '',
      createdAt: typeof v.createdAt === 'string' ? v.createdAt : new Date(0).toISOString(),
    });
  }
  return out;
}

export const useSavedStore = create<SavedState>()(
  persist((): SavedState => ({ items: [] }), {
    name: 'agenthelper.savedRecordings',
    version: 1,
    storage: createJSONStorage(() => AsyncStorage),
    // Was vor dem Laden schon gespeichert wurde, bleibt (sonst überschriebe der alte Stand eine neue Aufnahme).
    merge: (persisted, current) => ({ items: sanitize({ items: [...sanitize(persisted), ...current.items] }) }),
  }),
);

function dir(): Directory {
  const d = new Directory(Paths.document, DIR);
  if (!d.exists) d.create({ intermediates: true, idempotent: true });
  return d;
}

/** Lokale URI der gespeicherten Aufnahme (zum Abspielen und Hochladen). */
export function savedUri(item: SavedRecording): string {
  return new File(dir(), item.file).uri;
}

export const savedRecording = (clientId: string): SavedRecording | undefined =>
  useSavedStore.getState().items.find((x) => x.clientId === clientId);

/**
 * Fertige Aufnahme dauerhaft ablegen (die Datei wird verschoben). `null`, wenn das nicht geht (Web, Datei fehlt,
 * kein Platz) – die Aufnahme bleibt dann, wo sie ist.
 */
export function saveRecording(input: { clientId: string; scope: string; uri: string; durationMs: number; note?: string }): SavedRecording | null {
  if (isWeb || !input.uri || !input.scope) return null;
  try {
    const src = new File(input.uri);
    if (!src.exists) return null;
    const ext = /^\.\w{1,5}$/.test(src.extension) ? src.extension : '.m4a';
    const target = new File(dir(), `${input.clientId.replace(/[^\w-]/g, '_')}${ext}`);
    if (target.exists) target.delete();
    src.moveSync(target);
    const item: SavedRecording = {
      clientId: input.clientId,
      scope: input.scope,
      file: target.name,
      durationMs: Math.round(input.durationMs),
      note: input.note?.trim() ?? '',
      createdAt: new Date().toISOString(),
    };
    useSavedStore.setState((s) => ({ items: [...s.items.filter((x) => x.clientId !== item.clientId), item] }));
    return item;
  } catch {
    return null;
  }
}

function deleteFiles(items: SavedRecording[]): void {
  if (isWeb) return;
  for (const item of items) {
    try {
      const f = new File(dir(), item.file);
      if (f.exists) f.delete();
    } catch {
      // nächste Datei
    }
  }
}

function drop(match: (x: SavedRecording) => boolean): void {
  const gone = useSavedStore.getState().items.filter(match);
  if (!gone.length) return;
  useSavedStore.setState((s) => ({ items: s.items.filter((x) => !match(x)) }));
  deleteFiles(gone);
}

/** Gespeicherte Aufnahme samt Datei löschen (gesendet oder verworfen). Unbekannte `clientId`: nichts. Wirft nicht. */
export function removeSavedRecording(clientId: string): void {
  drop((x) => x.clientId === clientId);
}

/** Alle gespeicherten Aufnahmen eines Kontos löschen (Abmelden, neue Demo). */
export function forgetSavedRecordings(scope: string): void {
  drop((x) => x.scope === scope);
}

/** Gespeicherte Aufnahmen des Kontos, neueste zuerst. */
export function useSavedRecordings(scope: string | null): SavedRecording[] {
  return useSavedStore(useShallow((s) => (scope ? s.items.filter((x) => x.scope === scope).reverse() : [])));
}

export function useSavedRecordingCount(scope: string | null): number {
  return useSavedStore((s) => (scope ? s.items.filter((x) => x.scope === scope).length : 0));
}
