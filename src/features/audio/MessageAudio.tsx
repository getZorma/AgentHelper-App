/**
 * Wiedergabe einer eigenen Aufnahme (Sprachnachricht oder lange Aufnahme) in der Chat-Blase:
 * Play/Pause, Fortschritt (antippen zum Springen), Dauer.
 *
 * Quelle: die lokale Datei, solange sie da ist; sonst `GET /audio/:id` – nativ direkt mit Auth-Header als
 * Player-Quelle (Streaming mit Range), im Web vorher als Blob geladen (das `<audio>`-Element kann keine Header).
 */
import { type AudioSource } from 'expo-audio';
import { useState } from 'react';
import { ActivityIndicator, Platform, Pressable, StyleSheet, View, type LayoutChangeEvent } from 'react-native';

import type { ApiClient } from '@/api/client';
import type { AudioRef } from '@/api/types';
import { Icon, Text } from '@/components/ui';
import { useLanguage } from '@/i18n/language';
import { useApi } from '@/state/session';
import { useTheme } from '@/theme';

import { fileSize } from './files';
import { formatDuration, spokenDuration } from './format';
import { pause, play, resume, seek, usePlayback } from './playback';
import { audioGeneration, onAudioReset } from './reset';
import { audioScope } from './scope';
import { audioStrings, useAudioStrings } from './strings';

export type MessageAudioProps = { audio: AudioRef; localUri?: string };

// Schlüssel: `<scope>:<audioId>` – Audio-IDs kommen auf jedem Server vor.
const webBlobs = new Map<string, string>();

// Reset (Kontowechsel/Abmelden): Blobs freigeben.
onAudioReset(() => {
  for (const url of webBlobs.values()) {
    try {
      URL.revokeObjectURL(url);
    } catch {
      // egal
    }
  }
  webBlobs.clear();
});

async function remoteSource(api: ApiClient, audioId: string, scope: string): Promise<AudioSource> {
  const url = api.audioUrl(audioId);
  if (Platform.OS !== 'web') return { uri: url, headers: api.authHeaders() };
  const cacheKey = `${scope}:${audioId}`;
  const cached = webBlobs.get(cacheKey);
  if (cached) return { uri: cached };
  const gen = audioGeneration();
  const res = await fetch(url, { headers: api.authHeaders() });
  if (!res.ok) throw new Error(audioStrings().audioLoadFailed);
  const blob = await res.blob();
  if (gen !== audioGeneration()) throw new Error(audioStrings().audioLoadFailed); // Konto inzwischen gewechselt
  const blobUrl = URL.createObjectURL(blob);
  webBlobs.set(cacheKey, blobUrl);
  return { uri: blobUrl };
}

function localAvailable(uri: string | undefined): uri is string {
  if (!uri) return false;
  if (Platform.OS === 'web') return uri.startsWith('blob:');
  return (fileSize(uri) ?? 0) > 0;
}

export function MessageAudio({ audio, localUri }: MessageAudioProps) {
  const s = useAudioStrings();
  const lang = useLanguage();
  const { colors, radius } = useTheme();
  const api = useApi();
  const scope = audioScope();
  const key = `audio:${scope}:${audio.id}`;
  const st = usePlayback(key);
  const [trackWidth, setTrackWidth] = useState(0);

  const totalSec = st.duration > 0 ? st.duration : audio.durationMs / 1000;
  const progress = totalSec > 0 ? Math.min(1, st.position / totalSec) : 0;
  const active = st.phase === 'playing' || st.phase === 'paused' || st.phase === 'loading';
  const shownMs = active ? st.position * 1000 : audio.durationMs;
  const fg = colors.onBubbleUser;
  const label = audio.kind === 'voice' ? s.voiceMessage : s.recording;

  const onToggle = () => {
    if (st.phase === 'playing') return pause();
    if (st.phase === 'paused') return resume();
    if (st.phase === 'loading') return;
    void play({
      key,
      durationHint: audio.durationMs / 1000,
      playbackError: s.audioLoadFailed,
      source: async () => (localAvailable(localUri) ? { uri: localUri } : remoteSource(api, audio.id, scope)),
    });
  };

  const onSeek = (x: number) => {
    if (!active || trackWidth <= 0 || totalSec <= 0) return;
    seek(Math.max(0, Math.min(1, x / trackWidth)) * totalSec);
  };

  return (
    <View style={styles.row}>
      <Pressable
        onPress={onToggle}
        accessibilityRole="button"
        accessibilityLabel={`${st.phase === 'playing' ? s.pause : s.play}: ${label}, ${spokenDuration(audio.durationMs, lang)}`}
        accessibilityState={{ busy: st.phase === 'loading' }}
        hitSlop={8}
        style={({ pressed }) => [
          styles.button,
          { backgroundColor: fg, borderRadius: radius.full, opacity: pressed ? 0.8 : 1 },
        ]}
      >
        {st.phase === 'loading' ? (
          <ActivityIndicator size="small" color={colors.bubbleUser} />
        ) : (
          <Icon name={st.phase === 'playing' ? 'pause' : 'play'} size={18} color={colors.bubbleUser} />
        )}
      </Pressable>
      <View style={styles.body}>
        <Pressable
          onPress={(e) => onSeek(e.nativeEvent.locationX)}
          disabled={!active}
          accessible={false}
          onLayout={(e: LayoutChangeEvent) => setTrackWidth(e.nativeEvent.layout.width)}
          style={styles.trackHit}
        >
          <View style={[styles.track, { backgroundColor: fg, opacity: 0.35, borderRadius: 2 }]} />
          <View
            style={[
              styles.track,
              styles.fill,
              { backgroundColor: fg, width: `${Math.round(progress * 1000) / 10}%`, borderRadius: 2 },
            ]}
          />
        </Pressable>
        <View style={styles.meta}>
          <Text variant="caption" style={{ color: fg, fontVariant: ['tabular-nums'] }} accessible={false}>
            {formatDuration(shownMs)}
          </Text>
          {st.phase === 'error' ? (
            <Text variant="caption" style={{ color: fg }} accessibilityLiveRegion="polite" numberOfLines={1}>
              {st.error ?? s.audioLoadFailed}
            </Text>
          ) : (
            <Text variant="caption" style={{ color: fg, opacity: 0.8 }} accessible={false} numberOfLines={1}>
              {label}
            </Text>
          )}
        </View>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: 'row', alignItems: 'center', gap: 10, minWidth: 200 },
  button: { width: 36, height: 36, alignItems: 'center', justifyContent: 'center' },
  body: { flex: 1, gap: 2 },
  trackHit: { height: 20, justifyContent: 'center' },
  track: { height: 4, width: '100%' },
  fill: { position: 'absolute', left: 0 },
  meta: { flexDirection: 'row', justifyContent: 'space-between', gap: 8 },
});
