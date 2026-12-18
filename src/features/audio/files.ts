/**
 * Temporäre Audiodateien: eigene Aufnahmen und vorgelesene Antworten (TTS) liegen im Cache-Verzeichnis,
 * das das System bei Platzmangel leeren darf. Im Web gibt es kein Dateisystem – dort sind es `blob:`-URLs.
 *
 * - Aufnahmen: `<cache>/agenthelper-audio/rec/` – nach dem Senden bleibt die Datei bis zum nächsten App-Start
 *   (der Chat spielt sie lokal ab, solange sie da ist), Diktate und Verworfenes werden sofort gelöscht.
 * - TTS: `<cache>/agenthelper-audio/tts/<messageId>.mp3` – wiederverwendet, nach 24 h aufgeräumt
 *   (der Server cached ebenfalls 24 h).
 */
import { Directory, File, Paths } from 'expo-file-system';
import { Platform } from 'react-native';

const isWeb = Platform.OS === 'web';
const ROOT = 'agenthelper-audio';
const DAY_MS = 24 * 60 * 60 * 1000;

function dir(sub: 'rec' | 'tts'): Directory {
  const d = new Directory(Paths.cache, ROOT, sub);
  if (!d.exists) d.create({ intermediates: true, idempotent: true });
  return d;
}

/**
 * Fertige Aufnahme in unser Verzeichnis verschieben (eindeutiger Name). Gibt die neue URI zurück –
 * oder die alte, wenn das nicht geht (Web, Fehler).
 */
export function adoptRecording(uri: string): string {
  if (isWeb || !uri) return uri;
  try {
    const src = new File(uri);
    if (!src.exists) return uri;
    const target = new File(dir('rec'), `rec-${Date.now()}-${Math.random().toString(36).slice(2, 8)}${src.extension || '.m4a'}`);
    src.moveSync(target);
    return target.uri;
  } catch {
    return uri;
  }
}

/** Größe einer lokalen Datei in Bytes (`null`, wenn unbekannt, z. B. im Web). */
export function fileSize(uri: string): number | null {
  if (isWeb || !uri || uri.startsWith('blob:')) return null;
  try {
    const f = new File(uri);
    return f.exists ? f.size : null;
  } catch {
    return null;
  }
}

/** Lokale Audiodatei löschen (Web: Blob-URL freigeben). Wirft nicht. */
export function deleteLocalAudio(uri: string | null | undefined): void {
  if (!uri) return;
  if (uri.startsWith('blob:')) {
    try {
      URL.revokeObjectURL(uri);
    } catch {
      // egal
    }
    return;
  }
  if (isWeb) return;
  try {
    const f = new File(uri);
    if (f.exists) f.delete();
  } catch {
    // egal
  }
}

/**
 * Datei für die TTS-Ausgabe einer Nachricht (nativ). Nachrichten-IDs sind Zahlen und kommen auf jedem Server vor –
 * deshalb gehört der Konto-Scope in den Dateinamen.
 */
export function ttsFile(messageId: string, scope = ''): File {
  const safe = (v: string) => v.replace(/[^\w-]/g, '_');
  return new File(dir('tts'), `${scope ? `${safe(scope)}__` : ''}${safe(messageId)}.mp3`);
}

function sweep(d: Directory, olderThanMs: number, keep: Set<string>): void {
  if (!d.exists) return;
  const now = Date.now();
  for (const entry of d.list()) {
    if (!(entry instanceof File)) continue;
    if (keep.has(entry.uri)) continue;
    try {
      const info = entry.info();
      const ms = info.modificationTime ?? info.creationTime ?? 0;
      if (!ms || now - ms > olderThanMs) entry.delete();
    } catch {
      // nächste Datei
    }
  }
}

let swept = false;

/**
 * Einmal pro App-Start aufräumen: alte Aufnahmen (auch Reste abgebrochener Aufnahmen von expo-audio) und
 * TTS-Dateien älter als 24 h. `keep`: URIs, die noch gebraucht werden (offene Nachrichten im Chat).
 */
export function cleanupAudioCacheOnce(keep: Iterable<string> = []): void {
  if (swept || isWeb) return;
  swept = true;
  const keepSet = new Set(keep);
  try {
    // Aus früheren App-Starts – der Chat-Zustand liegt nur im Speicher, nichts davon wird mehr gebraucht.
    sweep(dir('rec'), 60 * 60 * 1000, keepSet);
    sweep(dir('tts'), DAY_MS, keepSet);
    // Standardordner von expo-audio (iOS `ExpoAudio`, Android `Audio`) – Reste nach Absturz/Abbruch.
    for (const name of ['ExpoAudio', 'Audio']) sweep(new Directory(Paths.cache, name), DAY_MS, keepSet);
  } catch {
    // Aufräumen ist nur Komfort.
  }
}

/** Alle Audiodateien dieser App löschen (Aufnahmen und Vorlesen). Wirft nicht. Zum Reset siehe `clearAudioCache()`. */
export function deleteAllAudioFiles(): void {
  if (isWeb) return;
  try {
    const root = new Directory(Paths.cache, ROOT);
    if (root.exists) root.delete();
  } catch {
    // egal
  }
}
