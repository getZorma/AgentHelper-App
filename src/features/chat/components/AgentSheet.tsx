import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ApiError } from '@/api/client';
import type { AgentSummary } from '@/api/types';
import { Button, Icon, IconButton } from '@/components/ui';
import { useMe, useMeStore } from '@/state/me';
import { usePreferences } from '@/state/preferences';
import { useChatScope } from '@/state/session';
import { useTheme } from '@/theme';

import { getChat, useChatStore, type ChatKey } from '../store';
import { useChatStrings, type ChatStrings } from '../strings';
import { showToast } from '../toast';
import { isUnread } from '../unread';

/** Vorschau der letzten Nachricht eines Chats: lokal bekannt (offener Chat) oder laut Server. */
function preview(agent: AgentSummary, s: ChatStrings): string | null {
  const local = getChat(agent.slug).messages.at(-1);
  const last = local ?? agent.lastMessage;
  if (!last) return agent.lastMessage === null ? s.agentNoMessages : null;
  const text = last.text.replace(/\s+/g, ' ').trim();
  return last.role === 'user' ? s.agentLastMine(text) : text;
}

/**
 * Auswahl des Agenten als Blatt von unten. Jeder Agent hat seinen eigenen Chat: Antippen öffnet ihn sofort; der Server
 * merkt sich die Wahl (`POST /agent`), damit die App beim nächsten Start dort weitermacht.
 */
export function AgentSheet({ visible, chat, onClose }: { visible: boolean; chat: ChatKey; onClose(): void }) {
  const s = useChatStrings();
  const { colors, font, radius } = useTheme();
  const insets = useSafeAreaInsets();
  const { me, setAgent } = useMe();
  const lastSeen = usePreferences((p) => p.lastSeen);
  const scope = useChatScope() ?? '';
  const [busy, setBusy] = useState<string | null>(null);

  const choose = (slug: string) => {
    if (busy) return;
    onClose();
    if (slug === chat) return;
    if (Platform.OS !== 'web') Haptics.selectionAsync().catch(() => {});
    useChatStore.getState().setActive(slug);
    // Nur merken – schlägt das fehl, bleibt der Chat trotzdem offen
    setAgent(slug).catch(() => {});
  };

  /** „Zurück zur Voreinstellung“: Der Server nennt den Standard-Agenten, dessen Chat öffnet sich. */
  const chooseDefault = async () => {
    if (busy) return;
    setBusy('__default__');
    try {
      await setAgent(null);
      if (Platform.OS !== 'web') Haptics.selectionAsync().catch(() => {});
      const slug = useMeStore.getState().me?.currentAgent?.slug;
      if (slug) useChatStore.getState().setActive(slug);
      onClose();
    } catch (e) {
      showToast(e instanceof ApiError && e.kind === 'http' ? e.message : s.agentSwitchFailed);
    } finally {
      setBusy(null);
    }
  };

  const agents: AgentSummary[] = me?.agents ?? [];

  return (
    <Modal visible={visible} transparent animationType="fade" onRequestClose={onClose} statusBarTranslucent>
      <Pressable style={[styles.backdrop, { backgroundColor: colors.overlay }]} onPress={onClose} accessibilityLabel={s.close} />
      <View
        style={[
          styles.sheet,
          {
            backgroundColor: colors.surface,
            borderTopLeftRadius: radius.xl,
            borderTopRightRadius: radius.xl,
            paddingBottom: Math.max(insets.bottom, 16),
          },
        ]}
        accessibilityViewIsModal
      >
        <View style={[styles.grabber, { backgroundColor: colors.borderStrong }]} />
        <View style={styles.titleRow}>
          <Text style={[font.heading, { color: colors.text, flex: 1 }]} accessibilityRole="header">
            {s.agentSheetTitle}
          </Text>
          <IconButton icon="close" size="sm" accessibilityLabel={s.close} onPress={onClose} />
        </View>
        <Text style={[font.caption, { color: colors.textMuted, marginBottom: 8 }]}>{s.agentSheetHint}</Text>
        <ScrollView style={styles.list} contentContainerStyle={{ gap: 6 }}>
          {agents.map((a) => {
            const current = a.slug === chat;
            const unread = !current && isUnread(a, scope, lastSeen);
            const last = preview(a, s);
            return (
              <Pressable
                key={a.slug}
                testID={`agent-option-${a.slug}`}
                onPress={() => choose(a.slug)}
                accessibilityRole="button"
                accessibilityState={{ selected: current }}
                accessibilityHint={unread ? s.agentUnread : undefined}
                style={({ pressed }) => [
                  styles.option,
                  {
                    borderRadius: radius.md,
                    backgroundColor: current ? colors.primarySoft : pressed ? colors.surfaceMuted : 'transparent',
                  },
                ]}
              >
                <View style={[styles.avatar, { backgroundColor: current ? colors.primary : colors.surfaceMuted }]}>
                  <Icon name="agent" size={18} color={current ? colors.onPrimary : 'primaryText'} />
                </View>
                <View style={{ flex: 1, gap: 2 }}>
                  <View style={styles.nameRow}>
                    <Text style={[font.bodyStrong, { color: colors.text, flexShrink: 1 }]}>{a.name}</Text>
                    {a.personal ? (
                      <Text
                        style={[
                          font.caption,
                          styles.badge,
                          { color: colors.primaryText, borderColor: colors.primaryText, borderRadius: radius.full },
                        ]}
                      >
                        {s.agentPersonal}
                      </Text>
                    ) : null}
                  </View>
                  {a.description ? (
                    <Text style={[font.caption, { color: colors.textMuted }]} numberOfLines={2}>
                      {a.description}
                    </Text>
                  ) : null}
                  {last ? (
                    <Text
                      testID={`agent-preview-${a.slug}`}
                      style={[unread ? font.bodyStrong : font.caption, { color: unread ? colors.text : colors.textMuted }]}
                      numberOfLines={1}
                    >
                      {last}
                    </Text>
                  ) : null}
                </View>
                {current ? (
                  <Icon name="check" size={20} color="primaryText" />
                ) : unread ? (
                  <View
                    testID={`agent-unread-${a.slug}`}
                    accessibilityLabel={s.agentUnread}
                    style={[styles.dot, { backgroundColor: colors.primary }]}
                  />
                ) : null}
              </Pressable>
            );
          })}
        </ScrollView>
        <Button
          title={s.agentDefaultHint}
          variant="ghost"
          size="sm"
          icon="retry"
          loading={busy === '__default__'}
          onPress={chooseDefault}
          style={styles.defaultButton}
          testID="agent-option-default"
        />
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: StyleSheet.absoluteFill,
  sheet: {
    position: 'absolute',
    left: 0,
    right: 0,
    bottom: 0,
    maxHeight: '80%',
    paddingHorizontal: 16,
    paddingTop: 8,
    alignSelf: 'center',
    width: '100%',
    maxWidth: 640,
  },
  grabber: { alignSelf: 'center', width: 36, height: 5, borderRadius: 3, marginBottom: 8 },
  titleRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
  list: { flexGrow: 0 },
  option: { flexDirection: 'row', alignItems: 'center', gap: 12, padding: 12, minHeight: 56 },
  avatar: { width: 36, height: 36, borderRadius: 18, alignItems: 'center', justifyContent: 'center' },
  nameRow: { flexDirection: 'row', alignItems: 'center', gap: 6 },
  badge: { borderWidth: 1, paddingHorizontal: 6, overflow: 'hidden' },
  dot: { width: 10, height: 10, borderRadius: 5 },
  defaultButton: { alignSelf: 'center', marginTop: 8 },
});
