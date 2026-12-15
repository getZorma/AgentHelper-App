/**
 * Zentrale Steuerung der Audio-Sitzung (iOS AVAudioSession / Android Audio-Fokus).
 *
 * - `playback`: Wiedergabe über den Lautsprecher (bzw. Kopfhörer), auch im Lautlos-Modus, andere Apps pausieren
 *   (`doNotMix` – nur so meldet Android einen Fokusverlust z. B. bei Anrufen), läuft bei gesperrtem Bildschirm weiter.
 * - `record`: Aufnahme; mit `background` läuft sie bei gesperrtem Bildschirm / im Hintergrund weiter
 *   (iOS: UIBackgroundModes `audio`, Android: Vordergrunddienst mit Mikrofon – beides über das Config-Plugin).
 *
 * Aufrufe werden nacheinander ausgeführt, damit sich schnelle Wechsel (Aufnahme → Vorlesen) nicht überholen.
 * Außerdem darf immer nur eine Aufnahme gleichzeitig laufen: `claimRecording` beendet eine laufende fremde.
 */
import { setAudioModeAsync, type AudioMode } from 'expo-audio';

type ModeName = 'playback' | 'record' | 'recordBackground';

const MODES: Record<ModeName, Partial<AudioMode>> = {
  playback: {
    playsInSilentMode: true,
    allowsRecording: false,
    allowsBackgroundRecording: false,
    interruptionMode: 'doNotMix',
    shouldPlayInBackground: true,
    shouldRouteThroughEarpiece: false,
  },
  record: {
    playsInSilentMode: true,
    allowsRecording: true,
    allowsBackgroundRecording: false,
    interruptionMode: 'doNotMix',
    shouldPlayInBackground: false,
    shouldRouteThroughEarpiece: false,
  },
  recordBackground: {
    playsInSilentMode: true,
    allowsRecording: true,
    allowsBackgroundRecording: true,
    interruptionMode: 'doNotMix',
    shouldPlayInBackground: true,
    shouldRouteThroughEarpiece: false,
  },
};

let current: ModeName | null = null;
let chain: Promise<void> = Promise.resolve();

/** Audio-Modus setzen (serialisiert, doppelte Aufrufe kosten nichts). Wirft nicht. */
export function setMode(mode: ModeName): Promise<void> {
  const run = chain.then(async () => {
    if (current === mode) return;
    try {
      await setAudioModeAsync(MODES[mode]);
      current = mode;
    } catch (e) {
      current = null;
      if (__DEV__) console.warn('[audio] setAudioModeAsync fehlgeschlagen', e);
    }
  });
  chain = run;
  return run;
}

// --- Aufnahme-Besitz ------------------------------------------------------------------------------------------------

type Owner = { id: number; abort: () => void };
let owner: Owner | null = null;
let nextOwnerId = 1;

/** Liegt gerade eine Aufnahme an (Diktat, Sprachnachricht, lange Aufnahme)? */
export function isRecordingActive(): boolean {
  return owner !== null;
}

/**
 * Aufnahme-Besitz übernehmen. Eine andere laufende Aufnahme wird über ihr `abort` verworfen.
 * Gibt eine Funktion zum Freigeben zurück.
 */
export function claimRecording(abort: () => void): () => void {
  if (owner) {
    const prev = owner;
    owner = null;
    try {
      prev.abort();
    } catch {
      // egal
    }
  }
  const me: Owner = { id: nextOwnerId++, abort };
  owner = me;
  return () => {
    if (owner?.id === me.id) owner = null;
  };
}

const recordingListeners = new Set<(active: boolean) => void>();

/** Für den Wiedergabe-Manager: Benachrichtigung, wenn eine Aufnahme beginnt/endet. */
export function onRecordingChange(fn: (active: boolean) => void): () => void {
  recordingListeners.add(fn);
  return () => recordingListeners.delete(fn);
}

export function notifyRecording(active: boolean): void {
  for (const fn of recordingListeners) fn(active);
}
