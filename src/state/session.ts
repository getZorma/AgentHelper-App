/**
 * Anmeldung: Base-URL, Nutzer und Token. Das Token liegt in expo-secure-store (Keychain/Keystore),
 * im Web ersatzweise im localStorage (nur für Tests gedacht).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Device from 'expo-device';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { create } from 'zustand';

import { ApiError, type ApiClient, createApiClient, login, normalizeBaseUrl } from '@/api/client';
import { createDemoClient, DEMO_BASE_URL, DEMO_TOKEN, DEMO_USER, isDemoBaseUrl } from '@/api/demo/client';
import type { Platform as ApiPlatform, User } from '@/api/types';
import { clearAudioCache } from '@/features/audio';
import { useChatStore } from '@/features/chat/store';

import { resetMe } from './me';

const SESSION_KEY = 'agenthelper.session';
const LAST_LOGIN_KEY = 'agenthelper.lastLogin';

type StoredSession = { baseUrl: string; token: string; user: User; expiresAt?: string };

/** Zuletzt genutzte Server-Adresse und Benutzername – zum Vorbelegen des Login-Formulars. */
export type LastLogin = { baseUrl: string; username: string };

export type SessionStatus = 'loading' | 'signedOut' | 'signedIn';

export type SessionState = {
  status: SessionStatus;
  baseUrl: string | null;
  user: User | null;
  token: string | null;
  /** `expired`, wenn der Server die Sitzung beendet hat (401) – der Login zeigt dann einen Hinweis. */
  signedOutReason: 'expired' | null;
  /** Gespeicherte Sitzung laden (einmal beim App-Start). */
  restore(): Promise<void>;
  /** Anmelden. Wirft `ApiError` (z. B. `invalid_credentials`, `rate_limited`, `app_disabled`). */
  signIn(baseUrl: string, username: string, password: string): Promise<void>;
  /** Demo-Modus starten: Beispiel-Assistenten auf dem Gerät, ohne Server (siehe `api/demo`). */
  startDemo(): Promise<void>;
  /** Abmelden: Sitzung auf dem Server widerrufen, Token löschen, Chat-Zustand leeren. */
  signOut(): Promise<void>;
  /** Den Hinweis „Sitzung abgelaufen“ ausblenden. */
  clearSignedOutReason(): void;
};

// --- Speicher -------------------------------------------------------------------------------------------------------

const webStorage = {
  get(key: string): string | null {
    try {
      return globalThis.localStorage?.getItem(key) ?? null;
    } catch {
      return null;
    }
  },
  set(key: string, value: string) {
    try {
      globalThis.localStorage?.setItem(key, value);
    } catch {
      // Privater Modus o. Ä. – dann bleibt die Sitzung nur bis zum Neuladen.
    }
  },
  remove(key: string) {
    try {
      globalThis.localStorage?.removeItem(key);
    } catch {
      // egal
    }
  },
};

async function readSession(): Promise<StoredSession | null> {
  try {
    const raw = Platform.OS === 'web' ? webStorage.get(SESSION_KEY) : await SecureStore.getItemAsync(SESSION_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<StoredSession>;
    if (typeof parsed?.token !== 'string' || typeof parsed?.baseUrl !== 'string' || !parsed.user) return null;
    return parsed as StoredSession;
  } catch {
    return null;
  }
}

async function writeSession(session: StoredSession): Promise<void> {
  const raw = JSON.stringify(session);
  if (Platform.OS === 'web') webStorage.set(SESSION_KEY, raw);
  // AFTER_FIRST_UNLOCK (nur dieses Gerät, nicht in Backups): auch lesbar, wenn die App bei gesperrtem Gerät weiterläuft (lange Aufnahme im Hintergrund).
  else await SecureStore.setItemAsync(SESSION_KEY, raw, { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY });
}

async function deleteSession(): Promise<void> {
  try {
    if (Platform.OS === 'web') webStorage.remove(SESSION_KEY);
    else await SecureStore.deleteItemAsync(SESSION_KEY);
  } catch {
    // Der Zustand im Speicher ist maßgeblich; ein verwaister Eintrag wird beim nächsten Login überschrieben.
  }
}

export async function loadLastLogin(): Promise<LastLogin | null> {
  try {
    const raw = await AsyncStorage.getItem(LAST_LOGIN_KEY);
    if (!raw) return null;
    const parsed = JSON.parse(raw) as Partial<LastLogin>;
    return { baseUrl: typeof parsed.baseUrl === 'string' ? parsed.baseUrl : '', username: typeof parsed.username === 'string' ? parsed.username : '' };
  } catch {
    return null;
  }
}

async function saveLastLogin(value: LastLogin): Promise<void> {
  try {
    await AsyncStorage.setItem(LAST_LOGIN_KEY, JSON.stringify(value));
  } catch {
    // Nur Komfort – darf die Anmeldung nicht aufhalten.
  }
}

// --- Gerät ----------------------------------------------------------------------------------------------------------

function apiPlatform(): ApiPlatform {
  return Platform.OS === 'ios' ? 'ios' : Platform.OS === 'android' ? 'android' : 'web';
}

/** Name, unter dem das Gerät im Dashboard bei „App-Geräte“ erscheint. */
export function deviceLabel(): string {
  if (Platform.OS === 'web') {
    const os = Device.osName ? ` (${Device.osName})` : '';
    return `${Device.modelName ?? 'Browser'}${os}`.slice(0, 100);
  }
  const name = Device.deviceName ?? Device.modelName ?? Device.designName;
  if (name) return name.slice(0, 100);
  return Platform.OS === 'ios' ? 'iPhone' : 'Android-Gerät';
}

// --- Aufräumen beim Abmelden ----------------------------------------------------------------------------------------

/**
 * Nichts von der vorigen Person behalten: Chat-Verlauf im Speicher und Audiodateien (Aufnahmen, Vorlesen) auf dem Gerät.
 * Das Profil (`state/me.ts`) leert sich selbst, sobald sich das Token ändert.
 */
function resetChat(): void {
  useChatStore.getState().reset();
  clearAudioCache();
}

// --- Store ----------------------------------------------------------------------------------------------------------

let restoring: Promise<void> | null = null;

export const useSession = create<SessionState>()((set, get) => ({
  status: 'loading',
  baseUrl: null,
  user: null,
  token: null,
  signedOutReason: null,

  restore() {
    restoring ??= (async () => {
      const stored = await readSession();
      // Inzwischen angemeldet (z. B. im Test)? Dann nichts überschreiben.
      if (get().status !== 'loading') return;
      // Kein lokaler Ablauf: Der Server verlängert die Sitzung bei jeder Nutzung; ist sie abgelaufen, meldet er 401.
      if (stored) {
        set({ status: 'signedIn', baseUrl: stored.baseUrl, user: stored.user, token: stored.token, signedOutReason: null });
      } else {
        set({ status: 'signedOut', baseUrl: null, user: null, token: null, signedOutReason: null });
      }
    })();
    return restoring;
  },

  async signIn(baseUrl, username, password) {
    const url = normalizeBaseUrl(baseUrl);
    const name = username.trim();
    const res = await login(url, { username: name, password, deviceName: deviceLabel(), platform: apiPlatform() });
    resetChat();
    try {
      await writeSession({ baseUrl: url, token: res.token, user: res.user, expiresAt: res.expiresAt });
    } catch {
      // Ohne sicheren Speicher gilt die Anmeldung bis zum Beenden der App.
    }
    void saveLastLogin({ baseUrl: url, username: name });
    set({ status: 'signedIn', baseUrl: url, user: res.user, token: res.token, signedOutReason: null });
  },

  async startDemo() {
    resetChat();
    // Jede Demo beginnt mit leerem Verlauf – nicht den Client einer früheren Demo weiterverwenden.
    cached = null;
    try {
      await writeSession({ baseUrl: DEMO_BASE_URL, token: DEMO_TOKEN, user: DEMO_USER });
    } catch {
      // Dann gilt die Demo bis zum Beenden der App.
    }
    set({ status: 'signedIn', baseUrl: DEMO_BASE_URL, user: DEMO_USER, token: DEMO_TOKEN, signedOutReason: null });
  },

  async signOut() {
    const { baseUrl, token } = get();
    // Erst lokal abmelden (sofortige Reaktion), dann die Sitzung auf dem Server widerrufen.
    set({ status: 'signedOut', baseUrl: null, user: null, token: null, signedOutReason: null });
    resetChat();
    await deleteSession();
    if (baseUrl && token && !isDemoBaseUrl(baseUrl)) {
      try {
        await createApiClient({ baseUrl, token }).logout();
      } catch {
        // Offline o. Ä.: Lokal ist abgemeldet; die Sitzung läuft auf dem Server von selbst ab.
      }
    }
  },

  clearSignedOutReason() {
    if (get().signedOutReason) set({ signedOutReason: null });
  },
}));

// Profil gehört zur Sitzung: bei Ab- oder Ummeldung verwerfen. (Hier statt in me.ts: me.ts darf beim Laden nichts von
// der Sitzung brauchen, weil sich Sitzung, Audio und Profil gegenseitig importieren.)
useSession.subscribe((state, prev) => {
  if (state.token !== prev.token) resetMe();
});

/** Der Server hat das Token abgelehnt: lokal abmelden, ohne `/auth/logout` aufzurufen. */
function handleUnauthorized(token: string) {
  const state = useSession.getState();
  // Antworten alter Anfragen nach einem Neu-Login ignorieren.
  if (state.status !== 'signedIn' || state.token !== token) return;
  useSession.setState({ status: 'signedOut', baseUrl: null, user: null, token: null, signedOutReason: 'expired' });
  void deleteSession();
  resetChat();
}

/** Läuft gerade der Demo-Modus (statt einer Anmeldung an einem Server)? */
export function useIsDemo(): boolean {
  return useSession((s) => isDemoBaseUrl(s.baseUrl));
}

let cached: { baseUrl: string; token: string; client: ApiClient } | null = null;

/** API-Client der aktuellen Sitzung oder `null`, wenn niemand angemeldet ist. Für Code außerhalb von React. */
export function getApi(): ApiClient | null {
  const { status, baseUrl, token } = useSession.getState();
  if (status !== 'signedIn' || !baseUrl || !token) return null;
  if (!cached || cached.baseUrl !== baseUrl || cached.token !== token) {
    const client = isDemoBaseUrl(baseUrl)
      ? createDemoClient()
      : createApiClient({ baseUrl, token, onUnauthorized: () => handleUnauthorized(token) });
    cached = { baseUrl, token, client: sessionBound(client, token) };
  }
  return cached.client;
}

/**
 * Bindet einen Client an seine Sitzung: Antworten, die erst nach Ab- oder Ummeldung eintreffen, werden verworfen
 * (Abbruch-Fehler statt Ergebnis). Sonst landete z. B. die späte Antwort für Person A im Chat von Person B.
 */
function sessionBound(client: ApiClient, token: string): ApiClient {
  const bound = { ...client } as ApiClient;
  const stale = () => {
    const now = useSession.getState();
    return now.status !== 'signedIn' || now.token !== token;
  };
  for (const [key, value] of Object.entries(client)) {
    if (typeof value !== 'function') continue;
    (bound as Record<string, unknown>)[key] = (...args: unknown[]) => {
      const result = (value as (...a: unknown[]) => unknown)(...args);
      if (!(result instanceof Promise)) return result;
      // Nur Ergebnisse verwerfen – Fehler (z. B. das 401, das die Abmeldung selbst ausgelöst hat) unverändert weitergeben.
      return result.then((data) => {
        if (stale()) throw new ApiError('Die Sitzung wurde beendet.', 0, undefined, 'aborted');
        return data;
      });
    };
  }
  return bound;
}

/**
 * API-Client der aktuellen Sitzung. Nur in Screens verwenden, die angemeldet erreichbar sind
 * (chat, record, settings) – sonst wirft der Hook.
 */
export function useApi(): ApiClient {
  const baseUrl = useSession((s) => s.baseUrl);
  const token = useSession((s) => s.token);
  const status = useSession((s) => s.status);
  const client = status === 'signedIn' && baseUrl && token ? getApi() : null;
  if (!client) {
    // Kurz nach dem Abmelden kann ein Screen noch einmal rendern, bevor die Navigation ihn entfernt.
    // Ein Client ohne gültiges Token führt dann zu 401 statt zu einem Absturz.
    if (cached) return cached.client;
    throw new Error('useApi() braucht eine Anmeldung.');
  }
  return client;
}
