/** Antwort vorlesen/stoppen (`GET /messages/:id/speech`). Ausgeblendet, wenn der Server keine Sprachausgabe hat. */
import { useEffect } from 'react';
import { AccessibilityInfo } from 'react-native';

import { IconButton } from '@/components/ui';
import { useMeStore } from '@/state/me';
import { useApi } from '@/state/session';

import { usePlayback } from './playback';
import { speechKey, toggleSpeak } from './speech';
import { audioStrings, useAudioStrings } from './strings';

export type SpeakButtonProps = { messageId: string };

export function SpeakButton({ messageId }: SpeakButtonProps) {
  const s = useAudioStrings();
  const api = useApi();
  const tts = useMeStore((st) => st.me?.features.textToSpeech ?? true);
  const st = usePlayback(speechKey(messageId));

  useEffect(() => {
    if (st.phase === 'error') AccessibilityInfo.announceForAccessibility(st.error ?? audioStrings().speakFailed);
  }, [st.phase, st.error]);

  if (!tts) return null;

  const busy = st.phase === 'loading';
  const running = st.phase === 'playing' || st.phase === 'paused' || busy;
  const label =
    st.phase === 'error' ? `${s.speak} – ${st.error ?? s.speakFailed}` : running ? s.speakStop : s.speak;

  return (
    <IconButton
      testID={`message-speak-${messageId}`}
      icon={st.phase === 'error' ? 'warning' : running && !busy ? 'stop' : 'speaker'}
      size="sm"
      variant={running ? 'tinted' : 'plain'}
      color={st.phase === 'error' ? 'danger' : running ? undefined : 'textMuted'}
      loading={busy}
      accessibilityLabel={busy ? s.speakLoading : label}
      accessibilityState={{ busy, selected: running }}
      onPress={() => toggleSpeak(messageId, api)}
    />
  );
}
