import * as Haptics from 'expo-haptics';
import { useState } from 'react';
import { ActivityIndicator, Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { ApiError } from '@/api/client';
import type { AgentSummary } from '@/api/types';
import { Button, Icon, IconButton } from '@/components/ui';
import { useMe, useMeStore } from '@/state/me';
import { useTheme } from '@/theme';

import { useChatStore } from '../store';
import { chatStrings as s } from '../strings';
import { showToast } from '../toast';

/** Auswahl des Agenten als Blatt von unten. Wechsel wird als Hinweis im Verlauf vermerkt. */
export function AgentSheet({ visible, onClose }: { visible: boolean; onClose(): void }) {
  const { colors, font, radius } = useTheme();
  const insets = useSafeAreaInsets();
  const { me, setAgent } = useMe();
  const [busy, setBusy] = useState<string | null>(null);

  const choose = async (slug: string | null) => {
    if (busy) return;
    if (slug !== null && slug === me?.currentAgent?.slug) {
      onClose();
      return;
    }
    setBusy(slug ?? '__default__');
    try {
      await setAgent(slug);
      if (Platform.OS !== 'web') Haptics.selectionAsync().catch(() => {});
      const name = useMeStore.getState().me?.currentAgent?.name;
      if (name) useChatStore.getState().addNotice(s.agentSwitched(name));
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
        <ScrollView style={styles.list} contentContainerStyle={{ gap: 6 }}>
          {agents.map((a) => {
            const current = a.slug === me?.currentAgent?.slug;
            return (
              <Pressable
                key={a.slug}
                testID={`agent-option-${a.slug}`}
                onPress={() => choose(a.slug)}
                accessibilityRole="button"
                accessibilityState={{ selected: current, busy: busy === a.slug }}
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
                    <Text style={[font.caption, { color: colors.textMuted }]} numberOfLines={3}>
                      {a.description}
                    </Text>
                  ) : null}
                </View>
                {busy === a.slug ? (
                  <ActivityIndicator color={colors.primaryText} />
                ) : current ? (
                  <Icon name="check" size={20} color="primaryText" />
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
          onPress={() => choose(null)}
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
  defaultButton: { alignSelf: 'center', marginTop: 8 },
});
