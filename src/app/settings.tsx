import * as Application from 'expo-application';
import Constants from 'expo-constants';
import * as Device from 'expo-device';
import { useRouter } from 'expo-router';
import { useEffect, useState, type ReactNode } from 'react';
import { Platform, Pressable, Switch, View } from 'react-native';

import { hostOf } from '@/api/client';
import { isDemoBaseUrl } from '@/api/demo/client';
import { Button, ConfirmDialog, Header, Icon, openExternal, Screen, SegmentedControl, Text, TextField, type IconName } from '@/components/ui';
import { PRIVACY_URL, SUPPORT_URL } from '@/config';
import { AiNotice } from '@/features/chat/components/AiNotice';
import { useSavedRecordingCount } from '@/features/audio';
import { useAudioStrings } from '@/features/audio/strings';
import { LANGUAGES, useFormatNumber, useStrings } from '@/i18n';
import { useMe } from '@/state/me';
import { PLAYBACK_RATES, usePreferences, type AutoPlayReplies, type LanguagePreference } from '@/state/preferences';
import { chatScope, defaultAccountLabel, MAX_ACCOUNTS, MAX_LABEL_LENGTH, useAccounts, useActiveAccount, useIsDemo, useSession, type Account } from '@/state/session';
import { useTheme } from '@/theme';

const AUTOPLAY_OPTIONS: readonly AutoPlayReplies[] = ['off', 'voice', 'always'];
const LANGUAGE_OPTIONS: readonly LanguagePreference[] = ['system', ...LANGUAGES];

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
  const str = useStrings();
  const t = str.settings;
  const s = str.servers;
  const audio = useAudioStrings();
  const formatNumber = useFormatNumber();
  const router = useRouter();

  const sessionUser = useSession((st) => st.user);
  const baseUrl = useSession((st) => st.baseUrl);
  const signOut = useSession((st) => st.signOut);
  const accounts = useAccounts();
  const active = useActiveAccount();
  const demo = useIsDemo();
  const { me, refresh } = useMe();

  const language = usePreferences((s) => s.language);
  const autoPlayReplies = usePreferences((s) => s.autoPlayReplies);
  const playbackRate = usePreferences((s) => s.playbackRate);
  const sendOnEnter = usePreferences((s) => s.sendOnEnter);
  const setPreference = usePreferences((s) => s.set);

  /** Konto, für das die Rückfrage „Abmelden?“ offen ist (`null` = aktives Konto ohne Kontoliste). */
  const [confirmLogout, setConfirmLogout] = useState<{ account: Account | null } | null>(null);
  const [loggingOut, setLoggingOut] = useState(false);
  /** Aufgeklappter Server in der Liste (Umbenennen, Abmelden). */
  const [expanded, setExpanded] = useState<string | null>(null);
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
    if (!confirmLogout) return;
    const id = confirmLogout.account?.id;
    setLoggingOut(true);
    try {
      // War es der letzte Server, führt die Weiche in _layout zum Login – sonst ist der zuletzt genutzte andere aktiv.
      await (id ? signOut(id) : signOut());
    } finally {
      setLoggingOut(false);
      setConfirmLogout(null);
      if (id && expanded === id) setExpanded(null);
    }
  }

  const others = accounts.length > 1;
  const limitReached = accounts.length >= MAX_ACCOUNTS;

  // Texte der Rückfrage: Demo beenden, letzten Server abmelden (wie bisher) oder einen von mehreren.
  const target = confirmLogout ? (confirmLogout.account ?? active) : null;
  const targetIsDemo = target ? isDemoBaseUrl(target.baseUrl) : demo;
  // Noch nicht gesendete Aufnahmen dieses Kontos gehen beim Abmelden verloren – vorher sagen.
  const savedCount = useSavedRecordingCount(target ? chatScope(target.baseUrl, target.user.id) : null);
  const savedWarning = savedCount ? `\n\n${audio.savedLogoutWarning(savedCount)}` : '';
  const dialog = targetIsDemo
    ? { title: t.demoEndTitle, message: others ? s.demoEndMessage : t.demoEndMessage, confirm: t.demoEnd, cancel: t.demoEndCancel }
    : others && target
      ? { title: s.signOutTitle(target.label), message: s.signOutMessage, confirm: s.signOut, cancel: t.logoutCancel }
      : { title: t.logoutTitle, message: t.logoutMessage, confirm: t.logout, cancel: t.logoutCancel };

  return (
    <Screen
      scroll
      header={<Header title={t.title} onBack={goBack} backLabel={str.common.back} />}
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

      <Section title={s.section} note={limitReached ? s.limitReached(MAX_ACCOUNTS) : undefined}>
        <Group>
          <View testID="settings-servers">
            {accounts.map((account, index) => (
              <View key={account.id}>
                {index > 0 ? <Divider /> : null}
                <ServerRow
                  account={account}
                  active={account.id === active?.id}
                  expanded={expanded === account.id}
                  onToggle={() => setExpanded((id) => (id === account.id ? null : account.id))}
                  onSignOut={() => setConfirmLogout({ account })}
                  onReauth={() => router.push({ pathname: '/add-server', params: { accountId: account.id } })}
                />
              </View>
            ))}
          </View>
          {accounts.length > 0 ? <Divider /> : null}
          <LinkRow
            icon="plus"
            label={s.add}
            onPress={() => router.push('/add-server')}
            testID="settings-add-server"
            external={false}
            disabled={limitReached}
          />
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

      <Section title={t.languageSection} note={t.languageHint}>
        <Group>
          <View style={{ padding: spacing.lg }}>
            <SegmentedControl
              testID="settings-language"
              accessibilityLabel={t.languageLabel}
              value={language}
              onChange={(value) => setPreference({ language: value })}
              options={LANGUAGE_OPTIONS.map((option) => ({ value: option, label: t.languageOptions[option] }))}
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

      {/* Meldet nur den aktiven Server ab – bei mehreren steht sein Name auf dem Button. */}
      <Button
        testID="settings-logout"
        title={demo ? t.demoEnd : others && active ? s.logoutActive(active.label) : t.logout}
        icon="logout"
        variant="danger"
        block
        onPress={() => setConfirmLogout({ account: active })}
      />

      <AiNotice visible={aiNotice} mode="view" onAccept={() => setAiNotice(false)} />

      <ConfirmDialog
        testID="settings-logout-dialog"
        visible={confirmLogout !== null}
        title={dialog.title}
        message={dialog.message + savedWarning}
        confirmLabel={dialog.confirm}
        cancelLabel={dialog.cancel}
        destructive
        busy={loggingOut}
        onConfirm={() => void logout()}
        onCancel={() => setConfirmLogout(null)}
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
  disabled = false,
}: {
  icon: IconName;
  label: string;
  onPress(): void;
  testID?: string;
  /** Öffnet im Browser (Standard) – sonst ein Dialog bzw. eine Seite in der App. */
  external?: boolean;
  disabled?: boolean;
}) {
  const { colors, spacing } = useTheme();
  const t = useStrings().settings;
  return (
    <Pressable
      testID={testID}
      onPress={onPress}
      disabled={disabled}
      accessibilityRole={external ? 'link' : 'button'}
      accessibilityLabel={label}
      accessibilityHint={external ? t.opensInBrowser : undefined}
      accessibilityState={disabled ? { disabled } : undefined}
      style={({ pressed }) => ({
        opacity: disabled ? 0.5 : 1,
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

/**
 * Ein Server in der Liste: Name, Adresse, Benutzer; der aktive mit Haken. Antippen klappt Umbenennen und
 * Abmelden auf – bewusst in der Liste statt in einem Dialog, damit die Rückfrage „Abmelden?“ nicht über einem
 * zweiten Modal erscheinen muss (iOS zeigt kein Modal, solange ein anderes noch schließt).
 */
function ServerRow({
  account,
  active,
  expanded,
  onToggle,
  onSignOut,
  onReauth,
}: {
  account: Account;
  active: boolean;
  expanded: boolean;
  onToggle(): void;
  onSignOut(): void;
  onReauth(): void;
}) {
  const { colors, spacing } = useTheme();
  const { servers: s, settings: t } = useStrings();
  const renameAccount = useSession((st) => st.renameAccount);
  const [draft, setDraft] = useState(account.label);
  const [saving, setSaving] = useState(false);

  const isDemo = isDemoBaseUrl(account.baseUrl);
  const expired = !isDemo && (account.expired === true || !account.token);
  // Mit Port und Pfad – zwei Server auf demselben Host sollen sich unterscheiden lassen.
  const details = isDemo ? s.demoHost : `${defaultAccountLabel(account.baseUrl)} · ${account.user.email}`;
  const status = active ? s.active : expired ? s.expired : null;
  const nextLabel = draft.trim() || defaultAccountLabel(account.baseUrl);
  const changed = nextLabel !== account.label;

  function toggle() {
    // Beim Aufklappen mit dem aktuellen Namen beginnen (er kann sich inzwischen geändert haben).
    if (!expanded) setDraft(account.label);
    onToggle();
  }

  async function save() {
    if (!changed || saving) return;
    setSaving(true);
    try {
      await renameAccount(account.id, nextLabel.slice(0, MAX_LABEL_LENGTH));
      setDraft(nextLabel);
    } finally {
      setSaving(false);
    }
  }

  return (
    <View testID={`settings-server-${account.id}`}>
      <Pressable
        testID={`settings-server-${account.id}-toggle`}
        onPress={toggle}
        accessibilityRole="button"
        accessibilityLabel={[account.label, details, status].filter(Boolean).join(', ')}
        accessibilityHint={s.rowHint}
        accessibilityState={{ expanded, selected: active }}
        style={({ pressed }) => ({
          flexDirection: 'row',
          alignItems: 'center',
          gap: spacing.md,
          minHeight: 60,
          paddingHorizontal: spacing.lg,
          paddingVertical: spacing.md,
          backgroundColor: pressed ? colors.surfaceMuted : 'transparent',
        })}
      >
        <Icon name={active ? 'check-circle' : 'server'} size={22} color={active ? 'primaryText' : 'textMuted'} />
        <View style={{ flex: 1, minWidth: 0, gap: 2 }}>
          <Text variant="bodyStrong" numberOfLines={1}>
            {account.label}
          </Text>
          <Text variant="caption" color="textMuted" numberOfLines={1}>
            {details}
          </Text>
        </View>
        {status ? (
          <Text variant="caption" color={active ? 'primaryText' : 'warning'} testID={`settings-server-${account.id}-status`}>
            {status}
          </Text>
        ) : null}
        <Icon name={expanded ? 'chevron-up' : 'chevron-down'} size={18} color="textSubtle" />
      </Pressable>

      {expanded ? (
        <View style={{ paddingHorizontal: spacing.lg, paddingBottom: spacing.lg, gap: spacing.md }}>
          <TextField
            testID={`settings-server-${account.id}-name`}
            label={s.name}
            placeholder={defaultAccountLabel(account.baseUrl)}
            value={draft}
            onChangeText={setDraft}
            maxLength={MAX_LABEL_LENGTH}
            editable={!saving}
            autoCapitalize="sentences"
            returnKeyType="done"
            onSubmitEditing={() => void save()}
          />
          <View style={{ flexDirection: 'row', flexWrap: 'wrap', gap: spacing.sm }}>
            {changed ? (
              <Button testID={`settings-server-${account.id}-save`} title={s.save} size="sm" loading={saving} onPress={() => void save()} />
            ) : null}
            {expired ? (
              <Button testID={`settings-server-${account.id}-reauth`} title={s.reauth} size="sm" variant="secondary" onPress={onReauth} />
            ) : null}
            <Button
              testID={`settings-server-${account.id}-logout`}
              title={isDemo ? t.demoEnd : s.signOut}
              icon="logout"
              size="sm"
              variant="ghost"
              onPress={onSignOut}
            />
          </View>
        </View>
      ) : null}
    </View>
  );
}
