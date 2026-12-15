import { AudioQuality, IOSOutputFormat, type RecordingOptions } from 'expo-audio';
import { Platform } from 'react-native';

import type { UploadFile } from '@/api/client';

/**
 * Sprachaufnahme: AAC in MP4 (`.m4a`, `audio/mp4`), mono, 48 kbit/s.
 * 60 Minuten ≈ 21,6 MB – passt unter das Standardlimit des Servers (25 MiB).
 */
export const SPEECH_BIT_RATE = 48_000;

/** Web: was der Browser kann – bevorzugt MP4/AAC (wie nativ), sonst WebM/Opus. Der Server nimmt beides. */
function pickWebMimeType(): string {
  const MR = (globalThis as { MediaRecorder?: { isTypeSupported?(t: string): boolean } }).MediaRecorder;
  const candidates = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm', 'audio/ogg;codecs=opus'];
  for (const c of candidates) {
    try {
      if (MR?.isTypeSupported?.(c)) return c;
    } catch {
      // weiter
    }
  }
  return 'audio/webm';
}

let webMime: string | null = null;
function webMimeType(): string {
  webMime ??= pickWebMimeType();
  return webMime;
}

export function speechRecordingOptions(): RecordingOptions {
  return {
    extension: '.m4a',
    sampleRate: 44_100,
    numberOfChannels: 1,
    bitRate: SPEECH_BIT_RATE,
    isMeteringEnabled: true,
    directory: 'cache',
    android: {
      outputFormat: 'mpeg4',
      audioEncoder: 'aac',
    },
    ios: {
      outputFormat: IOSOutputFormat.MPEG4AAC,
      audioQuality: AudioQuality.HIGH,
    },
    web: {
      mimeType: Platform.OS === 'web' ? webMimeType() : 'audio/webm',
      bitsPerSecond: SPEECH_BIT_RATE,
    },
  };
}

/** MIME-Typ der Aufnahme, wie er beim Upload angegeben wird (ohne Codec-Parameter). */
export function recordingMimeType(): string {
  if (Platform.OS !== 'web') return 'audio/mp4';
  return webMimeType().split(';')[0];
}

function extensionFor(mime: string): string {
  switch (mime) {
    case 'audio/mp4':
      return 'm4a';
    case 'audio/ogg':
      return 'ogg';
    case 'audio/mpeg':
      return 'mp3';
    case 'audio/wav':
      return 'wav';
    default:
      return 'webm';
  }
}

/** Datei-Beschreibung für `api.sendAudio` / `api.transcribe`. */
export function toUploadFile(uri: string, kind: 'voice' | 'recording' | 'dictation'): UploadFile {
  const mimeType = recordingMimeType();
  const stamp = new Date().toISOString().replace(/[:.]/g, '-');
  return { uri, mimeType, name: `${kind}-${stamp}.${extensionFor(mimeType)}` };
}
