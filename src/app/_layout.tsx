import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import * as Font from 'expo-font';
import { DarkTheme, DefaultTheme, SplashScreen, Stack, ThemeProvider, type ErrorBoundaryProps } from 'expo-router';
import { StatusBar } from 'expo-status-bar';
import materialSymbols from 'expo-symbols/androidWeights/regular';
import * as SystemUI from 'expo-system-ui';
import { useEffect, useState } from 'react';
import { Platform, Pressable, Text as RNText, useColorScheme, View } from 'react-native';
import { GestureHandlerRootView } from 'react-native-gesture-handler';
import { KeyboardProvider } from 'react-native-keyboard-controller';
import { SafeAreaProvider } from 'react-native-safe-area-context';

import { ServerOutdatedGate } from '@/components/ServerOutdatedGate';
import { useLanguage, useStrings } from '@/i18n';
import { refreshMe } from '@/state/me';
import { usePreferencesHydrated } from '@/state/preferences';
import { useSession } from '@/state/session';
import { getTheme, useTheme } from '@/theme';

// Startbild stehen lassen, bis klar ist, ob jemand angemeldet ist – sonst blitzt der Login kurz auf.
void SplashScreen.preventAutoHideAsync().catch(() => {});

const queryClient = new QueryClient({
  defaultOptions: { queries: { retry: 1, staleTime: 30_000, refetchOnWindowFocus: false } },
});

/** Icon-Schrift (Android, Web) vorab laden, damit Icons nicht nachträglich einspringen. iOS nutzt SF Symbols. */
function useIconFont(): boolean {
  const [ready, setReady] = useState(Platform.OS === 'ios');
  useEffect(() => {
    if (Platform.OS === 'ios') return;
    let done = false;
    const finish = () => {
      if (!done) {
        done = true;
        setReady(true);
      }
    };
    Font.loadAsync({ [materialSymbols.name]: materialSymbols.font }).then(finish, finish);
    // Die App darf nie an einer Schrift hängen bleiben.
    const timer = setTimeout(finish, 2500);
    return () => clearTimeout(timer);
  }, []);
  return ready;
}

export default function RootLayout() {
  const theme = useTheme();
  const { colors, scheme } = theme;
  const status = useSession((s) => s.status);
  const iconsReady = useIconFont();
  const t = useStrings();
  const language = useLanguage();
  // Erst mit geladenen Einstellungen rendern – sonst blitzt die Gerätesprache auf, bevor die gewählte gilt.
  const prefsReady = usePreferencesHydrated();
  const loading = status === 'loading' || !prefsReady;

  useEffect(() => {
    void useSession.getState().restore();
  }, []);

  useEffect(() => {
    if (!loading && iconsReady) SplashScreen.hide();
  }, [loading, iconsReady]);

  useEffect(() => {
    if (Platform.OS === 'web' && typeof document !== 'undefined') document.documentElement.lang = language;
  }, [language]);

  useEffect(() => {
    if (status === 'signedIn') void refreshMe();
    // Nichts von der vorigen Person im Speicher behalten.
    if (status === 'signedOut') queryClient.clear();
  }, [status]);

  useEffect(() => {
    // Fläche hinter den Screens (sichtbar bei Übergängen und beim Einblenden der Tastatur).
    void SystemUI.setBackgroundColorAsync(colors.background).catch(() => {});
  }, [colors.background]);

  const base = scheme === 'dark' ? DarkTheme : DefaultTheme;
  const navigationTheme = {
    ...base,
    colors: {
      ...base.colors,
      primary: colors.primaryText,
      background: colors.background,
      card: colors.background,
      text: colors.text,
      border: colors.border,
      notification: colors.danger,
    },
  };

  return (
    <GestureHandlerRootView style={{ flex: 1, backgroundColor: colors.background }}>
      <SafeAreaProvider>
        <KeyboardProvider>
          <QueryClientProvider client={queryClient}>
            <ThemeProvider value={navigationTheme}>
              <StatusBar style={scheme === 'dark' ? 'light' : 'dark'} />
              {/*
                Erst navigieren, wenn klar ist, ob jemand angemeldet ist. Sonst griffe die Weiche unten schon beim Laden
                und ein direkt aufgerufenes /settings oder /record (Neuladen im Web, Deep Link) landete im Chat.
                Solange bleibt das Startbild stehen.
              */}
              {loading ? (
                <View style={{ flex: 1, backgroundColor: colors.background }} />
              ) : (
                <Stack
                  screenOptions={{
                    headerShown: false,
                    contentStyle: { backgroundColor: colors.background },
                    title: t.common.appName,
                  }}
                >
                  <Stack.Screen name="index" options={{ animation: 'none' }} />

                  {/*
                    Weiche. `redirectTo` tauscht den Screen im selben Render aus: nach dem Anmelden liegt der Chat
                    an der Stelle des Logins, nach dem Abmelden (oder abgelaufener Sitzung) umgekehrt – ohne dass
                    ein geschützter Screen je ohne Sitzung rendert.
                  */}
                  <Stack.Protected guard={status === 'signedOut'} redirectTo="chat">
                    <Stack.Screen name="login" options={{ animation: 'fade' }} />
                  </Stack.Protected>

                  <Stack.Protected guard={status === 'signedIn'} redirectTo="login">
                    <Stack.Screen name="chat" options={{ animation: 'fade' }} />
                    <Stack.Screen name="record" options={{ presentation: 'modal' }} />
                    <Stack.Screen name="settings" />
                    <Stack.Screen name="add-server" options={{ presentation: 'modal' }} />
                  </Stack.Protected>
                </Stack>
              )}
              {/* Sperre, solange der Server nicht zur App passt (zu alt bzw. neuer als die App) */}
              <ServerOutdatedGate />
            </ThemeProvider>
          </QueryClientProvider>
        </KeyboardProvider>
      </SafeAreaProvider>
    </GestureHandlerRootView>
  );
}

/**
 * Letzte Auffanglinie, wenn eine Seite beim Rendern abstürzt. Steht außerhalb aller Provider –
 * deshalb nur einfache Bausteine.
 */
export function ErrorBoundary({ retry }: ErrorBoundaryProps) {
  const { colors, font, radius, spacing } = getTheme(useColorScheme());
  const t = useStrings();
  return (
    <View style={{ flex: 1, justifyContent: 'center', padding: spacing.xl, gap: spacing.md, backgroundColor: colors.background }}>
      <RNText accessibilityRole="header" style={[font.title, { color: colors.text }]}>
        {t.errors.title}
      </RNText>
      <RNText style={[font.body, { color: colors.textMuted }]}>{t.errors.message}</RNText>
      <Pressable
        accessibilityRole="button"
        onPress={() => void retry()}
        style={{
          marginTop: spacing.md,
          minHeight: 48,
          alignSelf: 'flex-start',
          justifyContent: 'center',
          paddingHorizontal: spacing.xl,
          borderRadius: radius.md,
          backgroundColor: colors.primary,
        }}
      >
        <RNText style={[font.bodyStrong, { color: colors.onPrimary }]}>{t.errors.retry}</RNText>
      </Pressable>
    </View>
  );
}
