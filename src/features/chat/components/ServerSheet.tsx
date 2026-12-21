import * as Haptics from 'expo-haptics';
import { useRouter } from 'expo-router';
import { useEffect } from 'react';
import { Modal, Platform, Pressable, ScrollView, StyleSheet, Text, View } from 'react-native';
import { useSafeAreaInsets } from 'react-native-safe-area-context';

import { isDemoBaseUrl } from '@/api/demo/client';
import { Button, Icon, IconButton } from '@/components/ui';
import { focusRing, webCursor, type PressState } from '@/components/ui/pressable';
import { MAX_ACCOUNTS, useAccounts, useActiveAccount, useSession, type Account } from '@/state/session';
import { useStrings } from '@/i18n';
import { useTheme } from '@/theme';

import { checkOtherServers, serverDetail, useOtherServerUnread, useServerUnread } from '../servers';
import { useChatStrings } from '../strings';
import { useServerSwitch } from '../switchServer';

type Router = ReturnType<typeof useRouter>;

/**
 * Anmeldung für einen weiteren Server – oder, mit `account`, erneut für einen abgelaufenen (nur die Konto-ID geht
 * in die Route; Adresse und Benutzer holt sich `/add-server` aus dem Konto – nie aus Parametern von außen).
 */
export function openServerLogin(router: Router, account?: Account): void {
  if (!account) {
    router.push('/add-server');
    return;
  }
  router.push({ pathname: '/add-server', params: { accountId: account.id } });
}

/**
 * Knopf in der Kopfzeile, der das Server-Menü öffnet. Mit einem Server nur ein unaufdringliches Symbol (man soll einen
 * weiteren hinzufügen können), mit mehreren das Label des aktiven Servers („Arbeit ▾“) und ein Punkt, wenn auf einem
 * anderen Server eine Antwort wartet.
 */
export function ServerButton({ onPress }: { onPress(): void }) {
  const s = useChatStrings();
  const { colors, font, radius } = useTheme();
  const accounts = useAccounts();
  const active = useActiveAccount();
  const unread = useOtherServerUnread();
  const label = active?.label ?? s.serverSheetTitle;
  const a11yLabel = `${s.serverButton(label)}${unread ? `. ${s.serverUnread}` : ''}`;

  if (accounts.length <= 1) {
    return (
      <IconButton
        testID="chat-server-button"
        icon="server"
        color="textMuted"
        accessibilityLabel={a11yLabel}
        accessibilityHint={s.serverButtonHint}
        onPress={onPress}
      />
    );
  }

  return (
    <Pressable
      testID="chat-server-button"
      onPress={onPress}
      accessibilityRole="button"
      accessibilityLabel={a11yLabel}
      accessibilityHint={s.serverButtonHint}
      hitSlop={6}
      style={(state: PressState) => [
        styles.chip,
        {
          borderRadius: radius.full,
          borderColor: colors.border,
          backgroundColor: state.pressed ? colors.surfaceMuted : colors.surface,
        },
        focusRing(state, colors.primaryText),
        webCursor(),
      ]}
    >
      <Icon name="server" size={14} color="textMuted" />
      <Text style={[font.caption, styles.chipLabel, { color: colors.text }]} numberOfLines={1}>
        {label}
      </Text>
      <Icon name="chevron-down" size={14} color="textMuted" />
      {unread ? (
        <View testID="chat-server-unread" style={[styles.chipDot, { backgroundColor: colors.primary, borderColor: colors.background }]} />
      ) : null}
    </Pressable>
  );
}

/**
 * Server-Menü als Blatt von unten (wie die Agentenwahl): gespeicherte Server, Wechsel ohne neue Anmeldung, abgelaufene
 * mit „Neu anmelden“, unten „Server hinzufügen“ und „Server verwalten“ (Einstellungen: umbenennen, abmelden).
 */
export function ServerSheet({ visible, onClose }: { visible: boolean; onClose(): void }) {
  const s = useChatStrings();
  const t = useStrings();
  const { colors, font, radius } = useTheme();
  const insets = useSafeAreaInsets();
  const router = useRouter();
  const accounts = useAccounts();
  const activeId = useSession((st) => st.activeId);
  const unread = useServerUnread((st) => st.unread);
  const full = accounts.length >= MAX_ACCOUNTS;
  const { request, dialog } = useServerSwitch();

  // Beim Öffnen nachsehen, ob auf den anderen Servern etwas Neues wartet (best effort)
  useEffect(() => {
    if (visible) void checkOtherServers();
  }, [visible]);

  const choose = (account: Account) => {
    onClose();
    if (account.id === activeId) return;
    if (account.expired || !account.token) {
      openServerLogin(router, account);
      return;
    }
    if (Platform.OS !== 'web') Haptics.selectionAsync().catch(() => {});
    // Gehen dabei Nachrichten verloren, fragt der Helfer nach – erst, wenn das Blatt zu ist (iOS: ein Modal nach dem anderen).
    request(account.id, { afterModalClose: true });
  };

  const add = () => {
    onClose();
    openServerLogin(router);
  };

  const manage = () => {
    onClose();
    router.push('/settings');
  };

  return (
    <>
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
              {s.serverSheetTitle}
            </Text>
            <IconButton icon="close" size="sm" accessibilityLabel={s.close} onPress={onClose} />
          </View>
          {accounts.length > 1 ? (
            <Text style={[font.caption, { color: colors.textMuted, marginBottom: 8 }]}>{s.serverSheetHint}</Text>
          ) : null}
          <ScrollView style={styles.list} contentContainerStyle={{ gap: 6 }}>
            {accounts.map((a) => {
              const current = a.id === activeId;
              const expired = !current && (!!a.expired || !a.token);
              const hasNew = !current && !expired && unread[a.id] === true;
              return (
                <Pressable
                  key={a.id}
                  testID={`server-option-${a.id}`}
                  onPress={() => choose(a)}
                  accessibilityRole="button"
                  accessibilityState={{ selected: current }}
                  aria-selected={current}
                  accessibilityHint={expired ? s.serverExpiredHint : hasNew ? s.serverUnread : undefined}
                  style={({ pressed }) => [
                    styles.option,
                    {
                      borderRadius: radius.md,
                      backgroundColor: current ? colors.primarySoft : pressed ? colors.surfaceMuted : 'transparent',
                    },
                  ]}
                >
                  <View
                    style={[
                      styles.avatar,
                      {
                        backgroundColor: current ? colors.primary : colors.surfaceMuted,
                      },
                    ]}
                  >
                    <Icon name="server" size={18} color={current ? colors.onPrimary : expired ? 'textMuted' : 'primaryText'} />
                  </View>
                  <View style={{ flex: 1, gap: 2 }}>
                    <Text style={[font.bodyStrong, { color: expired ? colors.textMuted : colors.text }]} numberOfLines={1}>
                      {a.label}
                    </Text>
                    <Text style={[font.caption, { color: colors.textMuted }]} numberOfLines={1}>
                      {isDemoBaseUrl(a.baseUrl) ? t.servers.demoHost : serverDetail(a)}
                    </Text>
                    {expired ? (
                      <Text testID={`server-expired-${a.id}`} style={[font.caption, { color: colors.warning }]} numberOfLines={1}>
                        {s.serverExpired}
                      </Text>
                    ) : null}
                  </View>
                  {current ? (
                    <Icon name="check" size={20} color="primaryText" />
                  ) : expired ? (
                    <Icon name="warning" size={18} color="warning" />
                  ) : hasNew ? (
                    <View
                      testID={`server-unread-${a.id}`}
                      accessibilityLabel={s.serverUnread}
                      style={[styles.dot, { backgroundColor: colors.primary }]}
                    />
                  ) : null}
                </Pressable>
              );
            })}
          </ScrollView>
          <View style={styles.actions}>
            <Button
              title={full ? s.serverLimit(MAX_ACCOUNTS) : s.serverAdd}
              variant="secondary"
              size="sm"
              icon="plus"
              disabled={full}
              onPress={add}
              testID="server-add"
            />
            <Button title={s.serverManage} variant="ghost" size="sm" icon="settings" onPress={manage} testID="server-manage" />
          </View>
        </View>
      </Modal>
      {dialog}
    </>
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
  grabber: {
    alignSelf: 'center',
    width: 36,
    height: 5,
    borderRadius: 3,
    marginBottom: 8,
  },
  titleRow: { flexDirection: 'row', alignItems: 'center', marginBottom: 8 },
  list: { flexGrow: 0 },
  option: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 12,
    padding: 12,
    minHeight: 56,
  },
  avatar: {
    width: 36,
    height: 36,
    borderRadius: 18,
    alignItems: 'center',
    justifyContent: 'center',
  },
  dot: { width: 10, height: 10, borderRadius: 5 },
  actions: {
    flexDirection: 'row',
    flexWrap: 'wrap',
    justifyContent: 'center',
    gap: 8,
    marginTop: 8,
  },
  chip: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    minHeight: 32,
    maxWidth: 140,
    paddingHorizontal: 10,
    borderWidth: StyleSheet.hairlineWidth,
  },
  chipLabel: { flexShrink: 1 },
  chipDot: {
    position: 'absolute',
    top: -2,
    right: -2,
    width: 10,
    height: 10,
    borderRadius: 5,
    borderWidth: 2,
  },
});
