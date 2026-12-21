import { useEffect } from 'react';
import { AppState, StyleSheet, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { Button, Icon, Text } from '@/components/ui';
import { switchableAccounts, useServerSwitch } from '@/features/chat/switchServer';
import { useStrings } from '@/i18n';
import { checkServerCompat, useServerCompat } from '@/state/serverCompat';
import { useAccounts, useSession } from '@/state/session';
import { contentMaxWidth, useTheme } from '@/theme';

/**
 * Prüft bei Anmeldung und jeder Rückkehr in die App, ob der Server passt. Wenn nicht, liegt eine Sperre über der
 * ganzen App: Hinweis, „Noch einmal prüfen“, bei weiteren angemeldeten Servern „Zu <Server> wechseln“ und „Abmelden“. Der Rest der App bleibt darunter unberührt.
 */
export function ServerOutdatedGate() {
  const { serverOutdated: t, servers: s } = useStrings();
  const status = useSession((s) => s.status);
  const problem = useServerCompat((s) => s.problem);
  const checking = useServerCompat((s) => s.checking);
  const activeId = useSession((st) => st.activeId);
  const accounts = useAccounts();
  const { request, busy, dialog } = useServerSwitch();
  const { colors, spacing } = useTheme();
  const insets = useSafeAreaInsets();

  useEffect(() => {
    if (status !== 'signedIn') return;
    void checkServerCompat();
    const sub = AppState.addEventListener('change', (state) => {
      if (state === 'active') void checkServerCompat();
    });
    return () => sub.remove();
  }, [status]);

  if (status !== 'signedIn' || !problem) return null;
  const server = problem.kind === 'serverTooOld';
  const others = switchableAccounts(accounts, activeId);

  return (
    <View
      testID="server-outdated"
      accessibilityViewIsModal
      style={[
        StyleSheet.absoluteFill,
        styles.wrap,
        {
          backgroundColor: colors.background,
          paddingTop: insets.top + spacing.xl,
          paddingBottom: insets.bottom + spacing.xl,
          paddingHorizontal: spacing.xl,
        },
      ]}
    >
      <View style={[styles.content, { gap: spacing.md }]}>
        <Icon name="warning" size={40} color="warning" />
        <Text variant="title">{server ? t.serverTitle : t.appTitle}</Text>
        <Text color="textMuted">{server ? t.serverMessage(problem.serverVersion) : t.appMessage}</Text>
        <View style={{ gap: spacing.sm, marginTop: spacing.md }}>
          <Button
            title={t.recheck}
            icon="retry"
            loading={checking}
            onPress={() => void checkServerCompat()}
            block
            testID="server-outdated-recheck"
          />
          {others.map((account) => (
            <Button
              key={account.id}
              title={s.switchTo(account.label)}
              variant="secondary"
              disabled={busy}
              onPress={() => request(account.id)}
              block
              testID={`server-outdated-switch-${account.id}`}
            />
          ))}
          <Button
            title={t.logout}
            variant={others.length ? 'ghost' : 'secondary'}
            onPress={() => void useSession.getState().signOut()}
            block
            testID="server-outdated-logout"
          />
        </View>
      </View>
      {dialog}
    </View>
  );
}

const styles = StyleSheet.create({
  wrap: { justifyContent: 'center', alignItems: 'center', zIndex: 1000 },
  content: { width: '100%', maxWidth: contentMaxWidth },
});
