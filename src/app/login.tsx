import { Image } from 'expo-image';
import { useEffect, useRef, useState } from 'react';
import { ActivityIndicator, Platform, Pressable, View, type TextInputInstance } from 'react-native';

import { ApiError, checkServer, hostOf, isInsecureRemoteUrl, normalizeBaseUrl, type ServerCheck } from '@/api/client';
import { API_VERSION } from '@/api/types';
import { Button, Icon, IconButton, openExternal, Screen, Text, TextField, type IconName } from '@/components/ui';
import { PRIVACY_URL } from '@/config';
import { de } from '@/i18n/de';
import { loadLastLogin, useSession } from '@/state/session';
import { useTheme, type ThemeColors } from '@/theme';

const t = de.login;

type ServerStatus =
  | { state: 'checking'; url: string }
  | { state: 'ok'; url: string; version: string }
  | { state: 'error'; url: string; message: string };

type FieldErrors = { server?: string; username?: string; password?: string };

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

export default function LoginScreen() {
  const { colors, spacing, radius } = useTheme();
  const signIn = useSession((s) => s.signIn);
  const startDemo = useSession((s) => s.startDemo);
  const expired = useSession((s) => s.signedOutReason === 'expired');

  const [server, setServer] = useState('');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);

  const [status, setStatus] = useState<ServerStatus | null>(null);
  const [fieldErrors, setFieldErrors] = useState<FieldErrors>({});
  const [formError, setFormError] = useState<{ message: string; about: 'server' | 'login' } | null>(null);
  const [submitting, setSubmitting] = useState(false);

  const serverRef = useRef<TextInputInstance>(null);
  const usernameRef = useRef<TextInputInstance>(null);
  const passwordRef = useRef<TextInputInstance>(null);
  const touched = useRef(false);
  const checkSeq = useRef(0);

  // Zuletzt genutzte Adresse und E-Mail vorbelegen – solange noch nichts getippt wurde.
  useEffect(() => {
    let active = true;
    void loadLastLogin().then((last) => {
      if (!active || !last || touched.current) return;
      setServer(displayUrl(last.baseUrl));
      setUsername(last.username);
    });
    return () => {
      active = false;
    };
  }, []);

  const url = normalizeBaseUrl(server);
  const insecure = isInsecureRemoteUrl(url);
  const current = status && status.url === url ? status : null;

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
    if (submitting) return;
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
      await signIn(target, name, password);
      // Die Weiche in _layout/index führt jetzt in den Chat.
    } catch (e) {
      setFormError({ message: loginProblem(e), about: 'login' });
      if (e instanceof ApiError && e.code === 'invalid_credentials') passwordRef.current?.focus();
    } finally {
      setSubmitting(false);
    }
  }

  function edit(field: keyof FieldErrors, setter: (v: string) => void) {
    return (value: string) => {
      touched.current = true;
      setter(value);
      if (fieldErrors[field]) setFieldErrors((e) => ({ ...e, [field]: undefined }));
      if (formError && (field === 'server') === (formError.about === 'server')) setFormError(null);
      if (expired) useSession.getState().clearSignedOutReason();
    };
  }

  const serverFailedOnSubmit = formError?.about === 'server';

  return (
    <Screen scroll maxWidth={440} contentStyle={{ paddingTop: spacing.xxxl, paddingBottom: spacing.xl }}>
      <Image
        source={require('@/assets/images/icon.png')}
        accessibilityLabel={de.common.appName}
        style={{ width: 56, height: 56, borderRadius: 14 }}
        contentFit="cover"
      />

      <View style={{ marginTop: spacing.xl, gap: spacing.sm }}>
        <Text variant="display">{t.title}</Text>
        <Text color="textMuted">{t.intro}</Text>
      </View>

      {expired ? (
        <Notice icon="info" tone="primary" style={{ marginTop: spacing.xl }}>
          {t.sessionExpired}
        </Notice>
      ) : null}

      <View style={{ marginTop: spacing.xxl, gap: spacing.xl }}>
        <TextField
          ref={serverRef}
          testID="login-server-url"
          label={t.serverLabel}
          value={server}
          onChangeText={edit('server', setServer)}
          onBlur={onServerBlur}
          error={fieldErrors.server}
          invalid={serverFailedOnSubmit}
          editable={!submitting}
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
                  {t.serverHint}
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
          editable={!submitting}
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
          editable={!submitting}
          secureTextEntry={!showPassword}
          textContentType="password"
          autoComplete="current-password"
          autoCapitalize="none"
          autoCorrect={false}
          spellCheck={false}
          returnKeyType="go"
          onSubmitEditing={() => void submit()}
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
      </View>

      <View style={{ marginTop: spacing.xl, gap: spacing.lg }}>
        {formError ? (
          <Notice icon="error" tone="danger" testID="login-error" live>
            {formError.message}
          </Notice>
        ) : null}
        <Button testID="login-submit" title={t.submit} onPress={() => void submit()} loading={submitting} block />
      </View>

      <View style={{ marginTop: spacing.xl, gap: spacing.sm }}>
        <View style={{ flexDirection: 'row', alignItems: 'center', gap: spacing.md }}>
          <View style={{ flex: 1, height: 1, backgroundColor: colors.border }} />
          <Text variant="caption" color="textSubtle">
            {t.demoOr}
          </Text>
          <View style={{ flex: 1, height: 1, backgroundColor: colors.border }} />
        </View>
        <Button
          testID="login-demo"
          title={t.demo}
          variant="secondary"
          onPress={() => void startDemo()}
          disabled={submitting}
          block
        />
        <Text variant="caption" color="textSubtle" style={{ textAlign: 'center' }}>
          {t.demoHint}
        </Text>
      </View>

      <View style={{ flexGrow: 1, minHeight: spacing.xxl }} />

      <View style={{ gap: spacing.xs }}>
        <Text variant="caption" color="textSubtle">
          {t.credentialsNote}
        </Text>
        <Pressable
          accessibilityRole="link"
          accessibilityHint={de.settings.opensInBrowser}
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
    </Screen>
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
