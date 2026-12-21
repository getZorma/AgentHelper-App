/**
 * Anmeldeformular – für den Login (abgemeldet) und für „Server hinzufügen“ bzw. „Neu anmelden“ (angemeldet,
 * Route `/add-server`). Prüft die Adresse mit `GET /info`, meldet über `useSession().signIn` an.
 */
import { Image } from 'expo-image';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, View, type TextInputInstance } from 'react-native';

import { ApiError, checkServer, hostOf, isInsecureRemoteUrl, normalizeBaseUrl, type ServerCheck } from '@/api/client';
import { isDemoBaseUrl } from '@/api/demo/client';
import { API_VERSION } from '@/api/types';
import { Button, Header, Icon, IconButton, openExternal, Screen, Text, TextField, type IconName } from '@/components/ui';
import { PRIVACY_URL } from '@/config';
import { switchableAccounts, useServerSwitch } from '@/features/chat/switchServer';
import { strings, useStrings } from '@/i18n';
import { defaultAccountLabel, loadLastLogin, MAX_ACCOUNTS, MAX_LABEL_LENGTH, useAccounts, useSession, type Account } from '@/state/session';
import { useTheme, type ThemeColors } from '@/theme';

type ServerStatus =
  | { state: 'checking'; url: string }
  | { state: 'ok'; url: string; version: string }
  | { state: 'error'; url: string; message: string };

type FieldErrors = { server?: string; username?: string; password?: string };

export type LoginFormProps =
  | {
      /** Abgemeldet: erster Login oder abgelaufene Sitzung. Die Weiche in `_layout` führt danach in den Chat. */
      mode: 'signIn';
    }
  | {
      /** Angemeldet: weiteren Server hinzufügen oder ein abgemeldetes Konto neu anmelden. */
      mode: 'add';
      /**
       * „Neu anmelden“ für dieses Konto (nur wenn es existiert und abgemeldet ist – sonst ignoriert). Nie Adresse oder
       * Benutzername von außen: Das Passwort geht an die gespeicherte Adresse des Kontos.
       */
      reauthId?: string;
      /** Nach erfolgreicher Anmeldung (bzw. Demo-Start) – das neue Konto ist dann aktiv. */
      onDone(): void;
      onCancel(): void;
    };

/** Server-Adresse fürs Eingabefeld: `https://` weglassen, weil es ohnehin ergänzt wird. */
function displayUrl(baseUrl: string): string {
  return baseUrl.replace(/^https:\/\//i, '');
}

function isValidServerUrl(url: string): boolean {
  return /^https?:\/\//.test(url) && /^(\[[0-9a-f:.]+\]|[a-z0-9]([a-z0-9.-]*[a-z0-9])?)$/i.test(hostOf(url));
}

/**
 * Adressen, die für eine Eingabe probiert werden. Ohne Schema gilt `https://`; nur bei Adressen im lokalen Netz
 * (z. B. `192.168.1.20:3000`) wird danach auch `http://` versucht – dort läuft oft kein TLS.
 */
function candidateUrls(input: string): string[] {
  const url = normalizeBaseUrl(input);
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(input.trim())) return [url];
  const http = url.replace(/^https:/, 'http:');
  return isInsecureRemoteUrl(http) ? [url] : [url, http];
}

function serverProblem(check: Extract<ServerCheck, { ok: false }>, url: string): string {
  const t = strings().login;
  switch (check.reason) {
    case 'not_agenthelper':
      return t.errors.notAgentHelper;
    case 'app_disabled':
      return t.errors.appDisabled;
    case 'version_mismatch':
      return (check.info?.apiVersion ?? 0) > API_VERSION ? t.errors.appTooOld : t.errors.serverTooOld;
    default:
      // iOS lässt http:// nur im lokalen Netz zu – dann liegt es an der Adresse, nicht am Netz.
      return Platform.OS === 'ios' && isInsecureRemoteUrl(url) ? `${t.errors.unreachable} ${t.errors.httpBlocked}` : t.errors.unreachable;
  }
}

function loginProblem(e: unknown): string {
  const t = strings().login;
  if (!(e instanceof ApiError)) return t.errors.unknown;
  if (e.code === 'invalid_credentials') return t.errors.invalidCredentials;
  if (e.code === 'rate_limited') return t.errors.rateLimited;
  if (e.code === 'app_disabled') return t.errors.appDisabled;
  if (e.kind === 'network') return t.errors.network;
  if (e.kind === 'timeout') return t.errors.timeout;
  if (e.kind === 'invalid_response' || e.status === 404) return t.errors.notAgentHelper;
  // Der Server liefert anzeigbare deutsche Texte mit.
  return e.message || t.errors.unknown;
}

/** Benutzername, mit dem sich das Konto angemeldet hat (ältere Konten kennen nur die E-Mail-Adresse). */
export function accountUsername(account: Account): string {
  return account.username ?? account.user.email;
}

/** Konto ohne gültige Sitzung (nicht das Demo-Konto). */
const isSignedOutAccount = (a: Account) => (a.expired || !a.token) && !isDemoBaseUrl(a.baseUrl);

/** Abgemeldetes Konto, auf das sich ein „Sitzung abgelaufen“ bezieht: das aktive, sonst das zuletzt genutzte. */
function expiredAccount(accounts: readonly Account[], activeId: string | null): Account | null {
  const expired = accounts.filter(isSignedOutAccount);
  return expired.find((a) => a.id === activeId) ?? [...expired].sort((a, b) => b.lastUsedAt.localeCompare(a.lastUsedAt))[0] ?? null;
}

export function LoginForm(props: LoginFormProps) {
  const { mode } = props;
  const adding = mode === 'add';
  const { colors, spacing, radius } = useTheme();
  const str = useStrings();
  const t = str.login;
  const s = str.servers;
  const signIn = useSession((st) => st.signIn);
  const startDemo = useSession((st) => st.startDemo);
  const { request: requestSwitch, busy: switchBusy, dialog: switchDialog } = useServerSwitch();
  const expiredReason = useSession((st) => st.signedOutReason === 'expired');
  const accounts = useAccounts();

  /**
   * Vorbelegung, einmal beim Öffnen: beim „Neu anmelden“ (`reauthId`) bzw. beim Login nach abgelaufener Sitzung aus
   * dem abgemeldeten Konto, sonst leer. `reauth` = das Formular meldet dieses bestehende Konto neu an (Name bleibt).
   */
  const [prefill] = useState<{ server: string; username: string; reauth: Account | null } | null>(() => {
    const st = useSession.getState();
    const account =
      props.mode === 'add'
        ? (st.accounts.find((a) => a.id === props.reauthId && isSignedOutAccount(a)) ?? null)
        : st.signedOutReason === 'expired'
          ? expiredAccount(st.accounts, st.activeId)
          : null;
    return account ? { server: displayUrl(account.baseUrl), username: accountUsername(account), reauth: account } : null;
  });
  const [reauth, setReauth] = useState<Account | null>(prefill?.reauth ?? null);
  // Login: Hinweis „Sitzung abgelaufen“ bis zur ersten Eingabe.
  const [showExpired, setShowExpired] = useState(expiredReason);

  const [server, setServer] = useState(prefill?.server ?? '');
  const [username, setUsername] = useState(prefill?.username ?? '');
  const [password, setPassword] = useState('');
  const [label, setLabel] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [status, setStatus] = useState<ServerStatus | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<{ message: string; about: 'server' | 'login' } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const serverRef = useRef<TextInputInstance>(null);
  const usernameRef = useRef<TextInputInstance>(null);
  const passwordRef = useRef<TextInputInstance>(null);
  const labelRef = useRef<TextInputInstance>(null);
  const touched = useRef(false);
  const checkSeq = useRef(0);

  // Erster Login: zuletzt genutzte Adresse und E-Mail vorbelegen – solange noch nichts getippt wurde.
  // Beim Hinzufügen nicht: Das wäre fast immer der Server, bei dem man schon angemeldet ist.
  useEffect(() => {
    if (adding || prefill) return;
    let active = true;
    void loadLastLogin().then((last) => {
      if (!active || !last || touched.current) return;
      setServer(displayUrl(last.baseUrl));
      setUsername(last.username);
    });
    return () => {
      active = false;
    };
  }, [adding, prefill]);

  const url = normalizeBaseUrl(server);
  const insecure = isInsecureRemoteUrl(url);
  const current = status && status.url === url ? status : null;

  const hasDemo = accounts.some((a) => isDemoBaseUrl(a.baseUrl));
  // Neu anmelden mit anderem Benutzernamen ergibt ein neues Konto (Namensfeld, Höchstzahl).
  const usernameChanged = !!reauth && username.trim().toLowerCase() !== accountUsername(reauth).toLowerCase();
  const newAccount = adding && (!reauth || usernameChanged);
  // Voll: Nur „Neu anmelden“ desselben Kontos geht noch (die Sitzung prüft das zusätzlich).
  const limitReached = newAccount && accounts.length >= MAX_ACCOUNTS;
  /** Login: Konten, zu denen man ohne Passwort wechseln kann (zuletzt genutzte zuerst). */
  const switchable = adding ? [] : switchableAccounts(accounts, null);
  /** Login: weitere abgemeldete Server zum Neu-Anmelden (nicht der, den das Formular gerade anmeldet). */
  const signedOut = adding ? [] : accounts.filter((a) => isSignedOutAccount(a) && a.id !== reauth?.id);
  const serverLocked = adding && !!reauth;
  const busy = submitting || switchBusy;

  /**
   * Prüft die Adresse mit `GET /info`. Gibt die geprüfte Base-URL samt Ergebnis zurück – oder `null`,
   * wenn inzwischen eine neuere Prüfung läuft.
   */
  async function verify(input: string): Promise<{ url: string; result: ServerCheck } | null> {
    const seq = ++checkSeq.current;
    const [first, ...fallbacks] = candidateUrls(input);
    setStatus({ state: 'checking', url: first });

    let target = first;
    let result = await checkServer(first);
    for (const fallback of fallbacks) {
      if (seq !== checkSeq.current) return null;
      if (result.ok || result.reason !== 'unreachable') break;
      const retry = await checkServer(fallback);
      if (retry.ok || retry.reason !== 'unreachable') {
        target = fallback;
        result = retry;
      }
    }
    if (seq !== checkSeq.current) return null;

    // Hat erst `http://` geklappt, steht das danach auch im Feld – inklusive Warnung, falls nötig.
    if (target !== first) setServer(target);
    setStatus(
      result.ok
        ? { state: 'ok', url: target, version: result.info.serverVersion ?? '' }
        : { state: 'error', url: target, message: serverProblem(result, target) },
    );
    return { url: target, result };
  }

  function onServerBlur() {
    if (submitting || !server.trim() || !isValidServerUrl(url)) return;
    if (current && current.state !== 'error') return;
    void verify(server);
  }

  async function submit() {
    if (busy || limitReached) return;
    const name = username.trim();

    const errors: FieldErrors = {};
    if (!server.trim()) errors.server = t.errors.serverRequired;
    else if (!isValidServerUrl(url)) errors.server = t.errors.serverInvalid;
    if (!name) errors.username = t.errors.usernameRequired;
    if (!password) errors.password = t.errors.passwordRequired;
    setFieldErrors(errors);
    setFormError(null);
    if (errors.server) return serverRef.current?.focus();
    if (errors.username) return usernameRef.current?.focus();
    if (errors.password) return passwordRef.current?.focus();

    setSubmitting(true);
    try {
      let target = url;
      if (!(current?.state === 'ok')) {
        const checked = await verify(server);
        if (!checked) return;
        if (!checked.result.ok) {
          setFormError({ message: serverProblem(checked.result, checked.url), about: 'server' });
          return;
        }
        target = checked.url;
      }
      // Leerer Name: Die Sitzung nimmt den Host bzw. behält beim erneuten Anmelden den bisherigen Namen.
      const trimmedLabel = label.trim();
      await signIn(target, name, password, trimmedLabel ? { label: trimmedLabel } : undefined);
      // Login: Die Weiche in _layout führt jetzt in den Chat. Hinzufügen: zurück in den Chat des neuen Servers.
      if (props.mode === 'add') props.onDone();
    } catch (e) {
      setFormError({ message: loginProblem(e), about: 'login' });
      if (e instanceof ApiError && e.code === 'invalid_credentials') passwordRef.current?.focus();
    } finally {
      setSubmitting(false);
    }
  }

  async function demo() {
    if (busy) return;
    try {
      await startDemo();
      if (props.mode === 'add') props.onDone();
    } catch (e) {
      setFormError({ message: loginProblem(e), about: 'login' });
    }
  }

  function switchTo(id: string) {
    // Danach ist die Sitzung wieder angemeldet und die Weiche führt in den Chat.
    if (!busy) requestSwitch(id);
  }

  /** Login: einen anderen abgemeldeten Server neu anmelden – Formular mit dessen Daten belegen. */
  function pickReauth(account: Account) {
    if (busy) return;
    touched.current = true;
    checkSeq.current++;
    setReauth(account);
    setServer(displayUrl(account.baseUrl));
    setUsername(accountUsername(account));
    setPassword('');
    setStatus(null);
    setFieldErrors({});
    setFormError(null);
    setShowExpired(true);
    passwordRef.current?.focus();
  }

  function edit(field: keyof FieldErrors, setter: (v: string) => void) {
    return (value: string) => {
      touched.current = true;
      setter(value);
      if (fieldErrors[field]) setFieldErrors((e) => ({ ...e, [field]: undefined }));
      if (formError && (field === 'server') === (formError.about === 'server')) setFormError(null);
      if (!adding) setShowExpired(false);
      if (expiredReason) useSession.getState().clearSignedOutReason();
    };
  }

  const serverFailedOnSubmit = formError?.about === 'server';
  const showName = newAccount;
  const title = reauth && adding ? s.reauthTitle : adding ? s.addTitle : t.title;
  // Beim Login verschwindet der Hinweis, sobald man tippt (wie bisher); beim „Neu anmelden“ bleibt er stehen.
  const expiredNotice = adding
    ? reauth && s.expiredAt(reauth.label)
    : showExpired && (reauth ? s.expiredAt(reauth.label) : t.sessionExpired);

  const header =
    props.mode === 'add' ? (
      <Header
        title={title}
        left={<IconButton icon="close" accessibilityLabel={str.common.cancel} onPress={props.onCancel} testID="login-cancel" disabled={submitting} />}
      />
    ) : undefined;

  return (
    <Screen
      scroll
      maxWidth={440}
      header={header}
      contentStyle={{ paddingTop: adding ? spacing.md : spacing.xxxl, paddingBottom: spacing.xl }}
      testID={adding ? 'add-server-screen' : 'login-screen'}
    >
      {adding ? (
        newAccount ? <Text color="textMuted">{s.addIntro}</Text> : null
      ) : (
        <>
          <Image
            source={require('@/assets/images/icon.png')}
            accessibilityLabel={str.common.appName}
            style={{ width: 56, height: 56, borderRadius: 14 }}
            contentFit="cover"
          />
          <View style={{ marginTop: spacing.xl, gap: spacing.sm }}>
            <Text variant="display">{title}</Text>
            <Text color="textMuted">{t.intro}</Text>
          </View>
        </>
      )}

      {expiredNotice ? (
        <Notice icon="info" tone="primary" style={{ marginTop: adding ? 0 : spacing.xl }} testID="login-expired">
          {expiredNotice}
        </Notice>
      ) : null}

      {limitReached ? (
        <Notice icon="warning" tone="danger" style={{ marginTop: spacing.lg }} testID="login-limit">
          {s.limitReached(MAX_ACCOUNTS)}
        </Notice>
      ) : null}

      <View style={{ marginTop: adding ? spacing.xl : spacing.xxl, gap: spacing.xl }}>
        <TextField
          ref={serverRef}
          testID="login-server-url"
          label={t.serverLabel}
          value={server}
          onChangeText={edit('server', setServer)}
          onBlur={onServerBlur}
          error={fieldErrors.server}
          invalid={serverFailedOnSubmit}
          editable={!busy && !serverLocked}
          keyboardType="url"
          inputMode="url"
          textContentType="URL"
          autoComplete="url"
          autoCapitalize="none"
          autoCorrect={false}
          spellCheck={false}
          returnKeyType="next"
          submitBehavior="submit"
          onSubmitEditing={() => usernameRef.current?.focus()}
          below={
            <View style={{ gap: spacing.xs + 2 }}>
              {current?.state === 'checking' ? (
                <StatusLine tone="textMuted" busy>
                  {t.serverChecking}
                </StatusLine>
              ) : current?.state === 'ok' ? (
                <StatusLine tone="success" icon="check-circle" testID="login-server-ok">
                  {t.serverFound(current.version)}
                </StatusLine>
              ) : current?.state === 'error' && !serverFailedOnSubmit ? (
                <StatusLine tone="danger" icon="error" testID="login-server-problem">
                  {current.message}
                </StatusLine>
              ) : !insecure && !serverFailedOnSubmit ? (
                <Text variant="caption" color="textSubtle">
                  {serverLocked ? s.reauthServerHint : t.serverHint}
                </Text>
              ) : null}
              {insecure ? (
                <StatusLine tone="warning" icon="warning" testID="login-insecure-warning">
                  {t.insecure}
                </StatusLine>
              ) : null}
            </View>
          }
        />

        <TextField
          ref={usernameRef}
          testID="login-username"
          label={t.usernameLabel}
          placeholder={t.usernamePlaceholder}
          value={username}
          onChangeText={edit('username', setUsername)}
          error={fieldErrors.username}
          editable={!busy}
          keyboardType="email-address"
          inputMode="email"
          textContentType="username"
          autoComplete="username"
          autoCapitalize="none"
          autoCorrect={false}
          spellCheck={false}
          returnKeyType="next"
          submitBehavior="submit"
          onSubmitEditing={() => passwordRef.current?.focus()}
        />

        <TextField
          ref={passwordRef}
          testID="login-password"
          label={t.passwordLabel}
          value={password}
          onChangeText={edit('password', setPassword)}
          error={fieldErrors.password}
          editable={!busy}
          secureTextEntry={!showPassword}
          textContentType="password"
          autoComplete="current-password"
          autoCapitalize="none"
          autoCorrect={false}
          spellCheck={false}
          returnKeyType={showName ? 'next' : 'go'}
          submitBehavior={showName ? 'submit' : undefined}
          onSubmitEditing={() => (showName ? labelRef.current?.focus() : void submit())}
          right={
            <IconButton
              icon={showPassword ? 'eye-off' : 'eye'}
              accessibilityLabel={showPassword ? t.hidePassword : t.showPassword}
              onPress={() => setShowPassword((v) => !v)}
              size="sm"
              color="textMuted"
              testID="login-password-toggle"
            />
          }
        />

        {showName ? (
          <TextField
            ref={labelRef}
            testID="login-name"
            label={s.nameLabel}
            placeholder={s.namePlaceholder}
            hint={s.nameHint}
            value={label}
            onChangeText={setLabel}
            editable={!busy}
            maxLength={MAX_LABEL_LENGTH}
            autoCapitalize="sentences"
            returnKeyType="go"
            onSubmitEditing={() => void submit()}
          />
        ) : null}
      </View>

      <View style={{ marginTop: spacing.xl, gap: spacing.lg }}>
        {formError ? (
          <Notice icon="error" tone="danger" testID="login-error" live>
            {formError.message}
          </Notice>
        ) : null}
        <Button
          testID="login-submit"
          title={showName ? s.addTitle : t.submit}
          onPress={() => void submit()}
          loading={submitting}
          disabled={limitReached || switchBusy}
          block
        />
      </View>

      {switchable.length > 0 ? (
        <View style={{ marginTop: spacing.xl, gap: spacing.sm }} testID="login-switch">
          <Divider label={t.demoOr} />
          <Text variant="label" color="textMuted" accessibilityRole="header">
            {s.switchTitle}
          </Text>
          <View style={{ backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' }}>
            {switchable.map((account, index) => (
              <Pressable
                key={account.id}
                testID={`login-switch-${account.id}`}
                onPress={() => switchTo(account.id)}
                disabled={busy}
                accessibilityRole="button"
                accessibilityLabel={s.switchTo(account.label)}
                accessibilityState={{ disabled: busy }}
                style={({ pressed }) => ({
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: spacing.md,
                  minHeight: 56,
                  paddingHorizontal: spacing.lg,
                  paddingVertical: spacing.md,
                  borderTopWidth: index > 0 ? 1 : 0,
                  borderTopColor: colors.border,
                  backgroundColor: pressed ? colors.surfaceMuted : 'transparent',
                })}
              >
                <Icon name="server" size={22} color="textMuted" />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text variant="bodyStrong" numberOfLines={1}>
                    {account.label}
                  </Text>
                  <Text variant="caption" color="textMuted" numberOfLines={1}>
                    {isDemoBaseUrl(account.baseUrl) ? s.demoHost : `${defaultAccountLabel(account.baseUrl)} · ${account.user.email}`}
                  </Text>
                </View>
                <Icon name="chevron-right" size={18} color="textSubtle" />
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}

      {signedOut.length > 0 ? (
        <View style={{ marginTop: spacing.xl, gap: spacing.sm }} testID="login-reauth-list">
          {switchable.length === 0 ? <Divider label={t.demoOr} /> : null}
          <Text variant="label" color="textMuted" accessibilityRole="header">
            {s.reauthTitleList}
          </Text>
          <View style={{ backgroundColor: colors.surface, borderRadius: radius.lg, borderWidth: 1, borderColor: colors.border, overflow: 'hidden' }}>
            {signedOut.map((account, index) => (
              <Pressable
                key={account.id}
                testID={`login-reauth-${account.id}`}
                onPress={() => pickReauth(account)}
                disabled={busy}
                accessibilityRole="button"
                accessibilityLabel={`${s.reauth}: ${account.label}`}
                accessibilityState={{ disabled: busy }}
                style={({ pressed }) => ({
                  flexDirection: 'row',
                  alignItems: 'center',
                  gap: spacing.md,
                  minHeight: 56,
                  paddingHorizontal: spacing.lg,
                  paddingVertical: spacing.md,
                  borderTopWidth: index > 0 ? 1 : 0,
                  borderTopColor: colors.border,
                  backgroundColor: pressed ? colors.surfaceMuted : 'transparent',
                })}
              >
                <Icon name="server" size={22} color="textMuted" />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <Text variant="bodyStrong" numberOfLines={1}>
                    {account.label}
                  </Text>
                  <Text variant="caption" color="textMuted" numberOfLines={1}>
                    {`${defaultAccountLabel(account.baseUrl)} · ${account.user.email}`}
                  </Text>
                </View>
                <Text variant="label" color="primaryText">
                  {s.reauth}
                </Text>
              </Pressable>
            ))}
          </View>
        </View>
      ) : null}

      {/* Höchstens ein Demo-Konto: Gibt es schon eins, wechselt man über das Server-Menü bzw. die Liste oben dorthin. */}
      {!hasDemo && !(adding && reauth) && !limitReached ? (
        <View style={{ marginTop: spacing.xl, gap: spacing.sm }}>
          <Divider label={t.demoOr} />
          <Button testID="login-demo" title={t.demo} variant="secondary" onPress={() => void demo()} disabled={busy} block />
          <Text variant="caption" color="textSubtle" style={{ textAlign: 'center' }}>
            {t.demoHint}
          </Text>
        </View>
      ) : null}

      <View style={{ flexGrow: 1, minHeight: spacing.xxl }} />

      <View style={{ gap: spacing.xs }}>
        <Text variant="caption" color="textSubtle">
          {t.credentialsNote}
        </Text>
        <Pressable
          accessibilityRole="link"
          accessibilityHint={str.settings.opensInBrowser}
          onPress={() => void openExternal(PRIVACY_URL)}
          hitSlop={8}
          style={({ pressed }) => ({
            alignSelf: 'flex-start',
            minHeight: 44,
            justifyContent: 'center',
            borderRadius: radius.sm,
            opacity: pressed ? 0.6 : 1,
          })}
        >
          <Text variant="label" color={colors.primaryText}>
            {t.privacy}
          </Text>
        </Pressable>
      </View>
      {switchDialog}
    </Screen>
  );
}

/** Trennlinie mit Wort in der Mitte („oder“). */
function Divider({ label }: { label: string }) {
  const { colors, spacing } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
      <View style={{ flex: 1, height: 1, backgroundColor: colors.border }} />
      <Text variant="caption" color="textSubtle">
        {label}
      </Text>
      <View style={{ flex: 1, height: 1, backgroundColor: colors.border }} />
    </View>
  );
}

/** Zeile unter dem Adressfeld: Ergebnis der Server-Prüfung, Warnungen. */
function StatusLine({
  children,
  tone,
  icon,
  busy = false,
  testID,
}: {
  children: string;
  tone: keyof ThemeColors;
  icon?: IconName;
  busy?: boolean;
  testID?: string;
}) {
  const { colors, spacing } = useTheme();
  return (
    <View style={{ flexDirection: 'row', alignItems: 'flex-start', gap: spacing.xs + 2 }} accessibilityLiveRegion="polite">
      {busy ? (
        <ActivityIndicator size="small" color={colors.textMuted} style={{ width: 16, height: 18, transform: [{ scale: 0.7 }] }} />
      ) : icon ? (
        <Icon name={icon} size={16} color={tone} style={{ marginTop: 1 }} />
      ) : null}
      <Text variant="caption" color={tone} style={{ flex: 1 }} testID={testID}>
        {children}
      </Text>
    </View>
  );
}

/** Hinweisfläche über dem Formular bzw. über dem Button. */
function Notice({
  children,
  icon,
  tone,
  live = false,
  testID,
  style,
}: {
  children: string;
  icon: IconName;
  tone: 'danger' | 'primary';
  live?: boolean;
  testID?: string;
  style?: { marginTop?: number };
}) {
  const { colors, radius, spacing } = useTheme();
  const fg = tone === 'danger' ? colors.danger : colors.primaryText;
  const bg = tone === 'danger' ? colors.dangerSoft : colors.primarySoft;
  return (
    <View
      accessibilityRole={live ? 'alert' : undefined}
      accessibilityLiveRegion={live ? 'assertive' : undefined}
      style={[
        { flexDirection: 'row', alignItems: 'flex-start', gap: spacing.sm, padding: spacing.md, borderRadius: radius.md, backgroundColor: bg },
        style,
      ]}
    >
      <Icon name={icon} size={20} color={fg} style={{ marginTop: 2 }} />
      <Text variant="label" color={fg} style={{ flex: 1 }} testID={testID}>
        {children}
      </Text>
    </View>
  );
}
