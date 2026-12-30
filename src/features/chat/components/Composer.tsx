import { useRouter } from 'expo-router';
import { useRef, useState } from 'react';
import { Platform, StyleSheet, TextInput, View, type TextInputInstance, type TextInputKeyPressEvent } from 'react-native';

import { IconButton } from '@/components/ui';
import { ComposerMic, useSavedRecordingCount } from '@/features/audio';
import { useAudioStrings } from '@/features/audio/strings';
import { usePreferences } from '@/state/preferences';
import { useChatScope } from '@/state/session';
import { useTheme } from '@/theme';

import { useChatStrings } from '../strings';

const LINE_HEIGHT = 22;
const MAX_LINES = 6;
const MAX_LENGTH = 20_000;

type Props = {
  onSend(text: string): void;
  /** Kein Agent freigeschaltet o. Ä. */
  disabled?: boolean;
  /** Abstand unten (Safe Area), wenn die Tastatur zu ist. */
  bottomInset: number;
  /** Zugriff auf das Eingabefeld von außen (Fokus). */
  inputRef?: React.RefObject<TextInputInstance | null>;
};

/** Eingabezeile: lange Aufnahme, Textfeld (wächst bis ~6 Zeilen), Mikrofon bzw. Senden. */
export function Composer({ onSend, disabled, bottomInset, inputRef }: Props) {
  const s = useChatStrings();
  const audio = useAudioStrings();
  // Noch nicht gesendete Aufnahmen (z. B. nach einem gescheiterten Hochladen): Punkt am Aufnahme-Knopf
  const saved = useSavedRecordingCount(useChatScope());
  const { colors, radius, font } = useTheme();
  const router = useRouter();
  const sendOnEnter = usePreferences((p) => p.sendOnEnter);
  const [text, setText] = useState('');
  // Web: <textarea> wächst nicht von selbst – Höhe aus der Inhaltsgröße (nativ wächst das Feld selbst).
  const [webHeight, setWebHeight] = useState<number | null>(null);
  const ownRef = useRef<TextInputInstance>(null);
  const ref = inputRef ?? ownRef;

  const canSend = !disabled && text.trim().length > 0;

  const submit = () => {
    if (!canSend) return;
    onSend(text);
    setText('');
    setWebHeight(null);
  };

  const onTranscript = (t: string) => {
    const piece = t.trim();
    if (!piece) return;
    setText((cur) => (cur.trim() ? `${cur.replace(/\s+$/, '')} ${piece}` : piece));
    ref.current?.focus();
  };

  // Web: Enter sendet (Umschalt+Enter = neue Zeile), sofern eingestellt.
  const onKeyPress = (e: TextInputKeyPressEvent) => {
    if (Platform.OS !== 'web' || !sendOnEnter) return;
    const ev = e.nativeEvent as TextInputKeyPressEvent['nativeEvent'] & { shiftKey?: boolean; isComposing?: boolean };
    if (ev.key === 'Enter' && !ev.shiftKey && !ev.isComposing) {
      e.preventDefault();
      submit();
    }
  };

  return (
    <View
      style={[
        styles.bar,
        { backgroundColor: colors.background, borderTopColor: colors.border, paddingBottom: bottomInset + 8 },
      ]}
    >
      <View style={styles.sideButton}>
        <IconButton
          testID="chat-record"
          icon="waveform"
          size="sm"
          accessibilityLabel={saved ? `${s.record} – ${audio.savedCount(saved)}` : s.record}
          disabled={disabled}
          onPress={() => router.push('/record')}
        />
        {saved ? (
          <View
            testID="chat-record-saved"
            pointerEvents="none"
            style={[styles.savedDot, { backgroundColor: colors.primary, borderColor: colors.background }]}
          />
        ) : null}
      </View>
      <View
        style={[
          styles.field,
          { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radius.xl },
        ]}
      >
        <TextInput
          ref={ref}
          testID="chat-input"
          value={text}
          onChangeText={setText}
          placeholder={s.inputPlaceholder}
          placeholderTextColor={colors.textSubtle}
          multiline
          maxLength={MAX_LENGTH}
          editable={!disabled}
          accessibilityLabel={s.inputPlaceholder}
          submitBehavior={sendOnEnter && Platform.OS !== 'web' ? 'submit' : 'newline'}
          returnKeyType={sendOnEnter && Platform.OS !== 'web' ? 'send' : 'default'}
          onSubmitEditing={sendOnEnter && Platform.OS !== 'web' ? submit : undefined}
          onKeyPress={onKeyPress}
          onContentSizeChange={
            Platform.OS === 'web' ? (e) => setWebHeight(e.nativeEvent.contentSize.height) : undefined
          }
          {...(Platform.OS === 'web' ? { rows: 1 } : null)}
          textAlignVertical="center"
          style={[
            font.body,
            styles.input,
            {
              color: colors.text,
              lineHeight: LINE_HEIGHT,
              maxHeight: LINE_HEIGHT * MAX_LINES + 20,
            },
            Platform.OS === 'web' && webHeight ? { height: Math.min(Math.max(44, webHeight), LINE_HEIGHT * MAX_LINES + 20) } : null,
            Platform.OS === 'web' ? ({ outlineStyle: 'none' } as object) : null,
          ]}
        />
      </View>
      {canSend ? (
        <IconButton
          testID="chat-send"
          icon="send"
          variant="filled"
          size="sm"
          accessibilityLabel={s.send}
          onPress={submit}
          style={styles.sideButton}
        />
      ) : (
        <View style={styles.sideButton}>
          <ComposerMic onTranscript={onTranscript} disabled={disabled} />
        </View>
      )}
    </View>
  );
}

const styles = StyleSheet.create({
  bar: {
    flexDirection: 'row',
    alignItems: 'flex-end',
    gap: 6,
    paddingHorizontal: 8,
    paddingTop: 8,
    borderTopWidth: StyleSheet.hairlineWidth,
  },
  sideButton: { marginBottom: 2 },
  savedDot: { position: 'absolute', top: 4, right: 4, width: 12, height: 12, borderRadius: 6, borderWidth: 2 },
  field: { flex: 1, borderWidth: StyleSheet.hairlineWidth, minHeight: 44, justifyContent: 'center' },
  input: { paddingHorizontal: 14, paddingTop: 10, paddingBottom: 10, minHeight: 44 },
});
