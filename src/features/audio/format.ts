/** Hilfsfunktionen ohne Abhängigkeiten zu nativen Modulen (testbar). */

/** `mm:ss` bzw. `h:mm:ss` aus Millisekunden. */
export function formatDuration(ms: number): string {
  const total = Math.max(0, Math.floor((Number.isFinite(ms) ? ms : 0) / 1000));
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${ss}` : `${String(m).padStart(2, '0')}:${ss}`;
}

type Lang = 'de' | 'en';

const UNITS: Record<Lang, { minute: string; minutes: string; second: string; seconds: string }> = {
  de: { minute: 'Minute', minutes: 'Minuten', second: 'Sekunde', seconds: 'Sekunden' },
  en: { minute: 'minute', minutes: 'minutes', second: 'second', seconds: 'seconds' },
};

/** Lesbare Länge für Hinweise: „60 Minuten“, „90 Sekunden“, „1 Minute“ (bzw. englisch). */
export function formatLimit(seconds: number, lang: Lang = 'de'): string {
  const u = UNITS[lang];
  if (seconds >= 120 && seconds % 60 === 0) return `${seconds / 60} ${u.minutes}`;
  if (seconds === 60) return `1 ${u.minute}`;
  return `${Math.round(seconds)} ${u.seconds}`;
}

/** Ansage für Screenreader: „1 Minute 5 Sekunden“ (bzw. englisch). */
export function spokenDuration(ms: number, lang: Lang = 'de'): string {
  const u = UNITS[lang];
  const total = Math.max(0, Math.round(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  const parts: string[] = [];
  if (m) parts.push(m === 1 ? `1 ${u.minute}` : `${m} ${u.minutes}`);
  if (s || !m) parts.push(s === 1 ? `1 ${u.second}` : `${s} ${u.seconds}`);
  return parts.join(' ');
}

/**
 * Pegel (dBFS, −160 … 0, wie ihn expo-audio auf allen Plattformen liefert) auf 0 … 1 abbilden.
 * Sprache liegt meist zwischen −50 und −10 dBFS; darunter gilt als Stille.
 */
export function meteringToLevel(db: number | undefined): number {
  if (db === undefined || !Number.isFinite(db)) return 0;
  const floor = -55;
  const ceil = -8;
  if (db <= floor) return 0;
  if (db >= ceil) return 1;
  const x = (db - floor) / (ceil - floor);
  // Leicht gestaucht, damit leises Sprechen sichtbar ausschlägt.
  return Math.pow(x, 0.75);
}

/**
 * Wirksame Höchstdauer in Millisekunden: Serverlimit (`maxAudioSeconds`) und – über die Bitrate abgeschätzt –
 * `maxAudioBytes` mit 5 % Reserve für Container-Overhead.
 */
export function effectiveLimitMs(features: { maxAudioSeconds: number; maxAudioBytes: number }, bitRate: number): number {
  const bySeconds = features.maxAudioSeconds > 0 ? features.maxAudioSeconds * 1000 : Number.POSITIVE_INFINITY;
  const byBytes =
    features.maxAudioBytes > 0 && bitRate > 0
      ? ((features.maxAudioBytes * 0.95 * 8) / bitRate) * 1000
      : Number.POSITIVE_INFINITY;
  const limit = Math.min(bySeconds, byBytes);
  return Number.isFinite(limit) ? Math.max(1000, Math.floor(limit)) : 60 * 60 * 1000;
}

/** Kurze Pegel-Historie für die Wellenanzeige (älteste zuerst). */
export function pushLevel(levels: readonly number[], level: number, max: number): number[] {
  const next = levels.length >= max ? levels.slice(levels.length - max + 1) : levels.slice();
  next.push(level);
  return next;
}
