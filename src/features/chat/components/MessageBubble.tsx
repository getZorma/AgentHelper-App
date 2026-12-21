import { useLayoutState } from '@shopify/flash-list';
import { memo } from 'react';
import { Pressable, StyleSheet, Text, View } from 'react-native';

import type { Message, SourceRef } from '@/api/types';
import { MessageAudio, SpeakButton } from '@/features/audio';
import { Icon } from '@/components/ui';
import { useTheme } from '@/theme';

import { Markdown, openLink } from '../markdown';
import { formatTime } from '../rows';
import { useChatStore } from '../store';
import { useChatStrings } from '../strings';
import { ConfirmationCard } from './ConfirmationCard';
import { copyMessage } from './MessageActions';

/**
 * Wartet eine Antwort auf Bestätigung, ist ihr Text genau die Zusammenfassung der Karte (Vertrag) – dann nur die
 * Karte zeigen, nicht denselben Text zweimal.
 */
export function bodyText(message: Message): string {
  const text = message.text.trim();
  if (message.role === 'assistant' && message.confirmations.some((c) => c.text.trim() === text)) return '';
  return text;
}

function SourceChips({ sources }: { sources: SourceRef[] }) {
  const s = useChatStrings();
  const { colors, font, radius } = useTheme();
  return (
    <View style={styles.sources} accessibilityLabel={s.sources}>
      {sources.map((src, i) => {
        const label = src.space ? `${src.title} · ${src.space}` : src.title;
        const uri = src.uri;
        const content = (
          <>
            <Icon name={uri ? 'link' : 'source'} size={14} color="primaryText" />
            <Text numberOfLines={1} style={[font.caption, styles.chipText, { color: colors.primaryText }]}>
              {label}
            </Text>
          </>
        );
        const chipStyle = [styles.chip, { backgroundColor: colors.primarySoft, borderRadius: radius.full }];
        return uri ? (
          <Pressable
            key={`${i}-${src.title}`}
            accessibilityRole="link"
            accessibilityLabel={label}
            onPress={() => openLink(uri)}
            style={({ pressed }) => [chipStyle, pressed && { opacity: 0.7 }]}
          >
            {content}
          </Pressable>
        ) : (
          <View key={`${i}-${src.title}`} style={chipStyle}>
            {content}
          </View>
        );
      })}
    </View>
  );
}

function UserAudioBody({ message }: { message: Message }) {
  const s = useChatStrings();
  const { colors, font } = useTheme();
  const localUri = useChatStore((st) => st.localAudio[message.id]);
  // Auf- und Zuklappen ändert die Höhe der Zeile in der Liste
  const [open, setOpen] = useLayoutState(false);
  const audio = message.audio!;
  const transcript = audio.transcript?.trim() ?? '';
  // Bei Aufnahmen mit Notiz steht die Notiz in `text`, das Rohtranskript in `audio.transcript`.
  const note = message.text.trim() && message.text.trim() !== transcript ? message.text : null;
  return (
    <View style={styles.audioBody}>
      <MessageAudio audio={audio} localUri={localUri} />
      {note ? <Markdown text={note} tone="user" /> : null}
      {transcript ? (
        <>
          <Pressable
            onPress={() => setOpen((o) => !o)}
            accessibilityRole="button"
            accessibilityState={{ expanded: open }}
            hitSlop={6}
            style={styles.transcriptToggle}
          >
            <Text style={[font.caption, { color: colors.onBubbleUser, fontWeight: '600' }]}>
              {open ? s.transcriptHide : s.transcriptShow}
            </Text>
            <Icon name={open ? 'chevron-up' : 'chevron-down'} size={14} color={colors.onBubbleUser} />
          </Pressable>
          {open ? (
            <Text selectable style={[font.body, { color: colors.onBubbleUser, opacity: 0.92 }]}>
              {transcript}
            </Text>
          ) : null}
        </>
      ) : null}
    </View>
  );
}

function openActions(message: Message, onActions?: (m: Message) => void) {
  if (onActions) onActions(message);
  else void copyMessage(message);
}

type Props = {
  message: Message;
  agentLabel: string | null;
  continued: boolean;
  /** Langes Drücken: Aktionen (Kopieren, Antwort melden). Ohne Angabe kopiert langes Drücken den Text. */
  onActions?(message: Message): void;
};

/** Eine Nachricht im Verlauf – Nutzer rechts, Assistent links. Langes Drücken öffnet die Aktionen. */
export const MessageBubble = memo(function MessageBubble({ message, agentLabel, continued, onActions }: Props) {
  const s = useChatStrings();
  const { colors, font, radius } = useTheme();
  const isUser = message.role === 'user';
  const text = bodyText(message);

  return (
    <View
      testID={`message-${message.id}`}
      style={[styles.row, isUser ? styles.rowUser : styles.rowAssistant, { paddingTop: continued ? 3 : 10 }]}
    >
      {agentLabel ? (
        <View style={styles.agentLabel}>
          <Icon name="agent" size={13} color="primaryText" />
          <Text style={[font.caption, { color: colors.primaryText, fontWeight: '600' }]}>{agentLabel}</Text>
        </View>
      ) : null}
      <Pressable
        onLongPress={() => openActions(message, onActions)}
        delayLongPress={350}
        accessibilityHint={s.messageActionsHint}
        accessibilityActions={[{ name: 'longpress', label: s.messageActions }]}
        onAccessibilityAction={(e) => {
          if (e.nativeEvent.actionName === 'longpress') openActions(message, onActions);
        }}
        style={[
          styles.bubble,
          isUser
            ? {
                backgroundColor: colors.bubbleUser,
                borderRadius: radius.xl,
                borderBottomRightRadius: 6,
                maxWidth: '86%',
              }
            : {
                backgroundColor: colors.bubbleAssistant,
                borderColor: colors.border,
                borderWidth: StyleSheet.hairlineWidth,
                borderRadius: radius.xl,
                borderBottomLeftRadius: 6,
                maxWidth: '94%',
              },
        ]}
      >
        {isUser && message.audio ? (
          <UserAudioBody message={message} />
        ) : text ? (
          <Markdown text={message.text} tone={isUser ? 'user' : 'assistant'} />
        ) : null}

        {!isUser && message.sources.length ? <SourceChips sources={message.sources} /> : null}

        {!isUser && message.confirmations.length ? (
          <View style={styles.confirmations}>
            {message.confirmations.map((c) => (
              <ConfirmationCard key={c.id} confirmation={c} />
            ))}
          </View>
        ) : null}
      </Pressable>

      <View style={[styles.meta, isUser && styles.metaUser]}>
        <Text style={[font.caption, { color: colors.textSubtle }]}>{formatTime(message.createdAt)}</Text>
        {!isUser && message.text.trim() ? <SpeakButton messageId={message.id} /> : null}
      </View>
    </View>
  );
});

const styles = StyleSheet.create({
  row: { paddingHorizontal: 12 },
  rowUser: { alignItems: 'flex-end' },
  rowAssistant: { alignItems: 'flex-start' },
  agentLabel: { flexDirection: 'row', alignItems: 'center', gap: 4, marginBottom: 4, marginLeft: 6 },
  bubble: { paddingHorizontal: 14, paddingVertical: 10, gap: 10 },
  meta: { flexDirection: 'row', alignItems: 'center', gap: 6, marginTop: 3, paddingHorizontal: 6, minHeight: 20 },
  metaUser: { justifyContent: 'flex-end' },
  sources: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    paddingHorizontal: 10,
    paddingVertical: 5,
    maxWidth: '100%',
  },
  chipText: { flexShrink: 1, fontWeight: '500' },
  confirmations: { gap: 8 },
  audioBody: { gap: 8, minWidth: 220 },
  transcriptToggle: { flexDirection: 'row', alignItems: 'center', gap: 4, alignSelf: 'flex-start' },
});
