import { useCallback } from 'react';
import { Modal, ScrollView, StyleSheet, View } from 'react-native';

import { hostOf } from '@/api/client';
import { isDemoBaseUrl } from '@/api/demo/client';
import { Button, Icon, openExternal, Text } from '@/components/ui';
import { PRIVACY_URL } from '@/config';
import { usePreferences, usePreferencesHydrated } from '@/state/preferences';
import { useSession } from '@/state/session';
import { useTheme } from '@/theme';

import { useChatStrings } from '../strings';

/**
 * Muss der Hinweis „Deine Daten und die KI“ für diesen Server noch gezeigt werden? Einmal pro Server nach dem
 * Anmelden (App Store 5.1.2(i): offenlegen, dass Nachrichten und Aufnahmen an einen Server mit KI gehen).
 */
export function useAiNoticeNeeded(): { needed: boolean; accept(): void } {
  const hydrated = usePreferencesHydrated();
  const baseUrl = useSession((st) => st.baseUrl);
  const accepted = usePreferences((st) => st.aiNoticeAccepted);
  const accept = useCallback(() => {
    const url = useSession.getState().baseUrl;
    if (!url) return;
    const { aiNoticeAccepted, set } = usePreferences.getState();
    if (!aiNoticeAccepted.includes(url)) set({ aiNoticeAccepted: [...aiNoticeAccepted, url] });
  }, []);
  return { needed: hydrated && !!baseUrl && !accepted.includes(baseUrl), accept };
}

/**
 * Hinweis „Deine Daten und die KI“. Nach dem ersten Anmelden mit „Verstanden“ (`mode="accept"`), in den
 * Einstellungen jederzeit wieder einsehbar (`mode="view"`).
 */
export function AiNotice({ visible, onAccept, mode = 'accept' }: { visible: boolean; onAccept(): void; mode?: 'accept' | 'view' }) {
  const s = useChatStrings();
  const { colors, radius, spacing } = useTheme();
  const baseUrl = useSession((st) => st.baseUrl);
  const host = baseUrl ? hostOf(baseUrl) : '';

  return (
    <Modal
      visible={visible}
      transparent
      animationType="fade"
      statusBarTranslucent
      // Beim ersten Mal nur über „Verstanden“ schließen, damit der Hinweis gelesen wird.
      onRequestClose={mode === 'view' ? onAccept : () => {}}
    >
      <View style={[styles.backdrop, { backgroundColor: colors.overlay, padding: spacing.lg }]}>
        <View
          testID="ai-notice"
          accessibilityViewIsModal
          style={[styles.card, { backgroundColor: colors.surface, borderColor: colors.border, borderRadius: radius.xl }]}
        >
          <ScrollView contentContainerStyle={{ padding: spacing.xl, gap: spacing.md }}>
            <View style={[styles.badge, { backgroundColor: colors.primarySoft }]}>
              <Icon name="agent" size={26} color="primaryText" />
            </View>
            <Text variant="title" accessibilityRole="header">
              {s.aiNoticeTitle}
            </Text>
            <Text>{isDemoBaseUrl(baseUrl) ? s.aiNoticeIntroDemo : s.aiNoticeIntro(host)}</Text>
            {s.aiNoticePoints.map((p) => (
              <View key={p} style={styles.point}>
                <View style={[styles.dot, { backgroundColor: colors.primaryText }]} />
                <Text color="textMuted" style={{ flex: 1 }}>
                  {p}
                </Text>
              </View>
            ))}
            <View style={{ gap: spacing.sm, marginTop: spacing.sm }}>
              <Button
                title={mode === 'accept' ? s.aiNoticeAccept : s.aiNoticeClose}
                block
                onPress={onAccept}
                testID="ai-notice-accept"
              />
              <Button title={s.aiNoticePrivacy} variant="ghost" icon="external" block onPress={() => void openExternal(PRIVACY_URL)} />
            </View>
          </ScrollView>
        </View>
      </View>
    </Modal>
  );
}

const styles = StyleSheet.create({
  backdrop: { flex: 1, alignItems: 'center', justifyContent: 'center' },
  card: { width: '100%', maxWidth: 440, maxHeight: '100%', borderWidth: 1, overflow: 'hidden' },
  badge: { width: 48, height: 48, borderRadius: 24, alignItems: 'center', justifyContent: 'center' },
  point: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  dot: { width: 6, height: 6, borderRadius: 3, marginTop: 9 },
});
