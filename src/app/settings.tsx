import * as Application from 'expo-application';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import { useRouter } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { Platform, Pressable, Switch, View } from 'react-native';

import { hostOf } from '@/api/client';
import { Button, ConfirmDialog, Header, Icon, openExternal, Screen, SegmentedControl, Text, type IconName } from '@/components/ui';
import { PRIVACY_URL, SUPPORT_URL } from '@/config';
import { AiNotice } from '@/features/chat/components/AiNotice';
import { de, formatNumber } from '@/i18n/de';
import { useMe } from '@/state/me';
import { PLAYBACK_RATES, usePreferences, type AutoPlayReplies } from '@/state/preferences';
import { useIsDemo, useSession } from '@/state/session';
import { useTheme } from '@/theme';

const t = de.settings;

const AUTOPLAY_OPTIONS: readonly AutoPlayReplies[] = ['off', 'voice', 'always'];

/** „Mit Enter senden“ ergibt nur mit Hardware-Tastatur Sinn. */
const HAS_KEYBOARD =
  Platform.OS === 'web' || Device.deviceType === Device.DeviceType.TABLET || Device.deviceType === Device.DeviceType.DESKTOP;

function appVersion(): string {
  const version = Application.nativeApplicationVersion ?? Constants.expoConfig?.version ?? '';
  const build = Application.nativeBuildVersion;
  return build && build !== version ? `${version} (${build})` : version;
}

function initials(name: string): string {
  const parts = name.trim().split(/\s+/).filter(Boolean);
  const letters = parts.length > 1 ? parts[0][0] + parts[parts.length - 1][0] : (parts[0] ?? '').slice(0, 2);
  return letters.toUpperCase();
}

export default function SettingsScreen() {
  const { colors, spacing, radius } = useTheme();
  const router = useRouter();

  const sessionUser = useSession((s) => s.user);
  const baseUrl = useSession((s) => s.baseUrl);
  const signOut = useSession((s) => s.signOut);
  const demo = useIsDemo();
  const { me, refresh } = useMe();

  const autoPlayReplies = usePreferences((s) => s.autoPlayReplies);
  const playbackRate = usePreferences((s) => s.playbackRate);
  const sendOnEnter = usePreferences((s) => s.sendOnEnter);
  const setPreference = usePreferences((s) => s.set);

  const [confirmLogout, setConfirmLogout] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [aiNotice, setAiNotice] = useState(false);

  useEffect(() => {
    // Aktuellen Stand holen: Die Administration kann Vorlesen jederzeit ein- oder ausschalten.
    void refresh();
  }, [refresh]);

  const user = me?.user ?? sessionUser;
  const speechOff = me ? !me.features.textToSpeech : false;
  const version = appVersion();
  const server = baseUrl ? baseUrl.replace(/^https:\/\//i, '') : '';

  function goBack() {
    if (router.canGoBack()) router.back();
    else router.replace('/chat');
  }

  async function logout() {
    setLoggingOut(true);
    try {
      // Danach führt die Weiche in _layout zum Login.
      await signOut();
    } finally {
      setLoggingOut(false);
      setConfirmLogout(false);
    }
  }

  return (
    <Screen
      scroll
      header={<Header title={t.title} onBack={goBack} backLabel={de.common.back} />}
      contentStyle={{ paddingTop: spacing.sm, paddingBottom: spacing.xxl, gap: spacing.xl }}
      testID="settings-screen"
    >
      <Section title={t.account}>
        <Group>
          <View
            accessible
            accessibilityLabel={user ? t.signedInAs(user.displayName, user.email) : undefined}
            style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, padding: spacing.lg }}
          >
            <View
              style={{
                width: 48,
                height: 48,
                borderRadius: radius.full,
                backgroundColor: colors.primarySoft,
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              {user?.displayName ? (
                <Text variant="bodyStrong" color="primaryText" maxFontSizeMultiplier={1.2}>
                  {initials(user.displayName)}
                </Text>
              ) : (
                <Icon name="person" color="primaryText" />
              )}
            </View>
            <View style={{ flex: 1, minWidth: 0 }}>
              <Text variant="bodyStrong" testID="settings-user-name">
                {user?.displayName ?? ''}
              </Text>
              <Text variant="label" color="textMuted" testID="settings-user-email">
                {user?.email ?? ''}
              </Text>
            </View>
          </View>
          <Divider />
          <ValueRow label={t.server} value={demo ? t.demoServer : server || hostOf(baseUrl ?? '')} testID="settings-server" />
        </Group>
      </Section>

      <Section title={t.speech} note={speechOff ? t.speechUnavailable : undefined}>
        <Group>
          <View testID="settings-autoplay" accessibilityRole="radiogroup" accessibilityLabel={t.autoPlayLabel}>
            {AUTOPLAY_OPTIONS.map((option, index) => {
              const selected = autoPlayReplies === option;
              return (
                <View key={option}>
                  {index > 0 ? <Divider /> : null}
                  <Pressable
                    testID={`settings-autoplay-${option}`}
                    disabled={speechOff}
                    onPress={() => setPreference({ autoPlayReplies: option })}
                    accessibilityRole="radio"
                    accessibilityState={{ checked: selected, selected, disabled: speechOff }}
                    accessibilityLabel={`${t.autoPlay[option].title}. ${t.autoPlay[option].description}`}
                    style={({ pressed }) => ({
                      flexDirection: 'row',
                      alignItems: 'center',
                      gap: spacing.md,
                      minHeight: 56,
                      paddingHorizontal: spacing.lg,
                      paddingVertical: spacing.md,
                      backgroundColor: pressed ? colors.surfaceMuted : 'transparent',
                      opacity: speechOff ? 0.5 : 1,
                    })}
                  >
                    <View style={{ flex: 1, gap: 2 }}>
                      <Text variant={selected ? 'bodyStrong' : 'body'}>{t.autoPlay[option].title}</Text>
                      <Text variant="caption" color="textMuted">
                        {t.autoPlay[option].description}
                      </Text>
                    </View>
                    <View style={{ width: 24, height: 24 }}>{selected ? <Icon name="check" color="primaryText" /> : null}</View>
                  </Pressable>
                </View>
              );
            })}
          </View>
          <Divider />
          <View style={{ padding: spacing.lg, gap: spacing.md, opacity: speechOff ? 0.5 : 1 }}>
            <Text>{t.playbackRate}</Text>
            <SegmentedControl
              testID="settings-rate"
              accessibilityLabel={t.playbackRate}
              disabled={speechOff}
              value={playbackRate}
              onChange={(rate) => setPreference({ playbackRate: rate })}
              options={PLAYBACK_RATES.map((rate) => ({
                value: rate,
                label: t.playbackRateOption(formatNumber(rate)),
                accessibilityLabel: t.playbackRateSpoken(formatNumber(rate)),
              }))}
            />
          </View>
        </Group>
      </Section>

      {HAS_KEYBOARD ? (
        <Section title={t.input}>
          <Group>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md, minHeight: 56, paddingHorizontal: spacing.lg, paddingVertical: spacing.md }}>
              <View style={{ flex: 1, gap: 2 }}>
                <Text>{t.sendOnEnter}</Text>
                <Text variant="caption" color="textMuted">
                  {t.sendOnEnterHint}
                </Text>
              </View>
              <Switch
                testID="settings-send-on-enter"
                accessibilityLabel={t.sendOnEnter}
                value={sendOnEnter}
                onValueChange={(value) => setPreference({ sendOnEnter: value })}
                trackColor={{ false: colors.borderStrong, true: colors.primary }}
                ios_backgroundColor={colors.borderStrong}
                thumbColor={Platform.OS === 'ios' ? undefined : '#ffffff'}
                {...(Platform.OS === 'web' ? ({ activeThumbColor: '#ffffff' } as object) : null)}
              />
            </View>
          </Group>
        </Section>
      ) : null}

      <Section title={t.about}>
        <Group>
          <ValueRow label={t.version} value={version} testID="settings-version" />
          <Divider />
          <LinkRow icon="agent" label={t.aiNotice} onPress={() => setAiNotice(true)} testID="settings-ai-notice" external={false} />
          <Divider />
          <LinkRow icon="shield" label={t.privacy} onPress={() => void openExternal(PRIVACY_URL)} testID="settings-privacy" />
          <Divider />
          <LinkRow icon="help" label={t.help} onPress={() => void openExternal(SUPPORT_URL)} testID="settings-help" />
        </Group>
      </Section>

      <Button testID="settings-logout" title={demo ? t.demoEnd : t.logout} icon="logout" variant="danger" block onPress={() => setConfirmLogout(true)} />

      <AiNotice visible={aiNotice} mode="view" onAccept={() => setAiNotice(false)} />

      <ConfirmDialog
        testID="settings-logout-dialog"
        visible={confirmLogout}
        title={demo ? t.demoEndTitle : t.logoutTitle}
        message={demo ? t.demoEndMessage : t.logoutMessage}
        confirmLabel={demo ? t.demoEnd : t.logout}
        cancelLabel={demo ? t.demoEndCancel : t.logoutCancel}
        destructive
        busy={loggingOut}
        onConfirm={() => void logout()}
        onCancel={() => setConfirmLogout(false)}
      />
    </Screen>
  );
}

function Section({ title, note, children }: { title: string; note?: string; children: ReactNode }) {
  const { spacing } = useTheme();
  return (
    <View style={{ gap: spacing.sm }}>
      <Text
        variant="label"
        color="textMuted"
        accessibilityRole="header"
        {...(Platform.OS === 'web' ? ({ 'aria-level': 2 } as object) : null)}
        style={{ paddingHorizontal: spacing.xs }}
      >
        {title}
      </Text>
      {children}
      {note ? (
        <Text variant="caption" color="textMuted" style={{ paddingHorizontal: spacing.xs }}>
          {note}
        </Text>
      ) : null}
    </View>
  );
}

function Group({ children }: { children: ReactNode }) {
  const { colors, radius } = useTheme();
  return (
    <View style={{ backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' }}>
      {children}
    </View>
  );
}

function Divider() {
  const { colors, spacing } = useTheme();
  return <View style={{ height: 1, backgroundColor: colors.border, marginLeft: spacing.lg }} />;
}

function ValueRow({ label, value, testID }: { label: string; value: string; testID?: string }) {
  const { spacing } = useTheme();
  return (
    <View
      accessible
      accessibilityLabel={`${label}: ${value}`}
      style={{
        flexDirection: 'row',
        flexWrap: 'wrap',
        alignItems: 'center',
        justifyContent: 'space-between',
        columnGap: spacing.lg,
        rowGap: 2,
        minHeight: 52,
        paddingHorizontal: spacing.lg,
        paddingVertical: spacing.md,
      }}
    >
      <Text>{label}</Text>
      <Text color="textMuted" selectable testID={testID} style={{ flexShrink: 1 }}>
        {value}
      </Text>
    </View>
  );
}

function LinkRow({
  icon,
  label,
  onPress,
  testID,
  external = true,
}: {
  icon: IconName;
  label: string;
  onPress(): void;
  testID?: string;
  /** Öffnet im Browser (Standard) – sonst ein Dialog in der App. */
  external?: boolean;
}) {
  const { colors, spacing } = useTheme();
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      accessibilityRole={external ? 'link' : 'button'}
      accessibilityLabel={label}
      accessibilityHint={external ? t.opensInBrowser : undefined}
      style={({ pressed }) => ({
        flexDirection: 'row',
        alignItems: 'center',
        gap: spacing.md,
        minHeight: 52,
        paddingHorizontal: spacing.lg,
        paddingVertical: spacing.md,
        backgroundColor: pressed ? colors.surfaceMuted : 'transparent',
      })}
    >
      <Icon name={icon} size={22} color="textMuted" />
      <Text style={{ flex: 1 }}>{label}</Text>
      <Icon name={external ? 'external' : 'chevron-right'} size={18} color="textSubtle" />
    </Pressable>
  );
}
