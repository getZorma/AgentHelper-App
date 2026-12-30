/**
 * Anmeldungen: Die App hält mehrere Konten („Server“, z. B. Arbeit und Privat) gleichzeitig, genau eines ist aktiv.
 * `status`, `baseUrl`, `user` und `token` beschreiben immer das aktive Konto.
 *
 * Die Tokens liegen in expo-secure-store (Keychain/Keystore) – je Konto ein eigener Eintrag, damit kein Wert zu groß
 * wird –, im Web ersatzweise im localStorage (nur für Tests gedacht).
 */
import AsyncStorage from '@react-native-async-storage/async-storage';
import * as Device from 'expo-device';
import * as SecureStore from 'expo-secure-store';
import { Platform } from 'react-native';
import { create } from 'zustand';

import { ApiError, type ApiClient, createApiClient, login, normalizeBaseUrl } from '@/api/client';
import { createDemoClient, DEMO_BASE_URL, DEMO_TOKEN, DEMO_USER, isDemoBaseUrl } from '@/api/demo/client';
import type { Platform as ApiPlatform, User } from '@/api/types';
// Nur das kleine Reset-Modul: `features/audio` (Index) importiert diese Datei – das wäre ein Import-Zyklus.
import { clearAudioCache } from '@/features/audio/reset';
import { forgetSavedRecordings } from '@/features/audio/saved';
import { useChatStore } from '@/features/chat/store';
import { strings } from '@/i18n';

import { resetMe } from './me';
import { forgetAccountPreferences } from './preferences';

/** Sitzung der App-Versionen mit nur einem Konto – wird beim ersten Start in ein Konto umgeschrieben. */
const LEGACY_SESSION_KEY = 'agenthelper.session';
/** `{ activeId, ids }` – welche Konten es gibt und welches aktiv ist. */
const INDEX_KEY = 'agenthelper.accounts';
/** Je Konto ein Eintrag: `agenthelper.account.<id>`. */
const ACCOUNT_KEY_PREFIX = 'agenthelper.account.';
const LAST_LOGIN_KEY = 'agenthelper.lastLogin';

export const MAX_ACCOUNTS = 10;
export const MAX_LABEL_LENGTH = 40;

const DEMO_ACCOUNT_ID = 'demo';
/** Konto-ID der übernommenen Alt-Sitzung. Fest, damit eine wiederholte Migration denselben Eintrag überschreibt. */
const MIGRATED_ACCOUNT_ID = 'migrated';
/** iOS: Keychain-Werte sollten unter 2 KB bleiben. */
const MAX_STORED_BYTES = 1900;

/** Eine Anmeldung an einem Server. Eindeutig über (`baseUrl`, `user.id`). */
export type Account = {
  /** Lokale Kennung (nur Buchstaben, Ziffern, `-`, `_`) – Teil des Speicherschlüssels. */
  id: string;
  /** Frei wählbarer Name („Arbeit“, „Privat“); Standard ist die Adresse ohne `https://`. */
  label: string;
  baseUrl: string;
  user: User;
  /** `null`, wenn der Server die Sitzung beendet hat (dann ist `expired` gesetzt). */
  token: string | null;
  expiresAt?: string;
  /** Der Server hat das Token abgelehnt (401): Konto bleibt in der Liste, braucht aber eine neue Anmeldung. */
  expired?: boolean;
  /** Der bei der Anmeldung eingegebene Benutzername – zum Vorbelegen von „Neu anmelden“. */
  username?: string;
  lastUsedAt: string;
};

/** Zuletzt genutzte Server-Adresse und Benutzername – zum Vorbelegen des Login-Formulars. */
export type LastLogin = { baseUrl: string; username: string };

export type SessionStatus = 'loading' | 'signedOut' | 'signedIn';

export type SessionState = {
  status: SessionStatus;
  /** Aktives Konto. Alle drei sind `null`, solange `status` nicht `signedIn` ist. */
  baseUrl: string | null;
  user: User | null;
  token: string | null;
  /**
   * `expired`, wenn der Server die Sitzung des aktiven Kontos beendet hat (401) – der Login zeigt dann einen Hinweis.
   * `activeId` zeigt dabei weiter auf das abgelaufene Konto (siehe `useActiveAccount()`).
   */
  signedOutReason: 'expired' | null;
  /** Alle Konten in der Reihenfolge, in der sie angelegt wurden. */
  accounts: Account[];
  activeId: string | null;
  /** Gespeicherte Konten laden (einmal beim App-Start). */
  restore(): Promise<void>;
  /**
   * Anmelden und das Konto aktivieren. Gibt es das Konto (Server + Person) schon, bekommt es das neue Token und
   * behält seinen Namen (außer `o.label` ist gesetzt). Wirft `ApiError` (z. B. `invalid_credentials`,
   * `rate_limited`, `app_disabled`) bzw. `TooManyAccountsError`.
   */
  signIn(baseUrl: string, username: string, password: string, o?: { label?: string }): Promise<void>;
  /** Demo-Modus starten: Beispiel-Assistenten auf dem Gerät, ohne Server (siehe `api/demo`). Beginnt mit leerem Verlauf. */
  startDemo(): Promise<void>;
  /**
   * Zu einem anderen Konto wechseln – sofort, ohne Passwort. Ist dessen Sitzung abgelaufen, führt der Wechsel zum
   * Login (`status: 'signedOut'`, `signedOutReason: 'expired'`).
   */
  switchAccount(id: string): Promise<void>;
  /** Konto umbenennen; ein leerer Name setzt den Standard (Adresse) zurück. */
  renameAccount(id: string, label: string): Promise<void>;
  /**
   * Abmelden (ohne `id`: das aktive Konto): Konto entfernen, Sitzung auf dem Server widerrufen. War es das aktive,
   * wird das zuletzt genutzte andere (gültige) Konto aktiv – sonst ist niemand mehr angemeldet.
   */
  signOut(id?: string): Promise<void>;
  /** Den Hinweis „Sitzung abgelaufen“ ausblenden. */
  clearSignedOutReason(): void;
};

/** Mehr als {@link MAX_ACCOUNTS} Konten gehen nicht. Ein `ApiError`, damit der Login die Meldung wie jede andere zeigt. */
export class TooManyAccountsError extends ApiError {
  constructor() {
    super(strings().servers.limitReached(MAX_ACCOUNTS), 0);
    this.name = 'TooManyAccountsError';
    Object.setPrototypeOf(this, TooManyAccountsError.prototype);
  }
}

// --- Konten ---------------------------------------------------------------------------------------------------------

/** Standardname eines Kontos: die Adresse ohne `https://`, im Demo-Modus „Demo“. */
export function defaultAccountLabel(baseUrl: string): string {
  if (isDemoBaseUrl(baseUrl)) return 'Demo';
  const host = baseUrl.replace(/^[a-z][a-z0-9+.-]*:\/\//i, '').replace(/\/+$/, '');
  return host.slice(0, MAX_LABEL_LENGTH) || 'Server';
}

/**
 * Bereich für alles, was die App je Konto auf dem Gerät merkt (z. B. `preferences.lastSeen`): Server + Person.
 * Die User-ID allein reicht nicht – verschiedene Server vergeben dieselben IDs.
 */
export function chatScope(baseUrl: string, userId: string): string {
  return `${baseUrl}#${userId}`;
}

function cleanLabel(label: string | undefined): string {
  return (label ?? '').replace(/\s+/g, ' ').trim().slice(0, MAX_LABEL_LENGTH).trim();
}

function newAccountId(taken: Account[]): string {
  for (;;) {
    const id = `a${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;
    if (!taken.some((a) => a.id === id)) return id;
  }
}

/** Das zuletzt genutzte Konto, das sich ohne neue Anmeldung öffnen lässt. */
function mostRecentUsable(accounts: Account[]): Account | null {
  let best: Account | null = null;
  for (const a of accounts) {
    if (!a.token || a.expired) continue;
    if (!best || a.lastUsedAt > best.lastUsedAt) best = a;
  }
  return best;
}

type ActiveFields = Pick<SessionState, 'status' | 'baseUrl' | 'user' | 'token' | 'signedOutReason' | 'activeId'>;

/** Was `status`, `baseUrl` … für dieses aktive Konto sind. Ohne Token (abgelaufen) ist niemand angemeldet. */
function activeFields(account: Account | null): ActiveFields {
  if (account?.token) {
    return { status: 'signedIn', baseUrl: account.baseUrl, user: account.user, token: account.token, signedOutReason: null, activeId: account.id };
  }
  return { status: 'signedOut', baseUrl: null, user: null, token: null, signedOutReason: account ? 'expired' : null, activeId: account?.id ?? null };
}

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

async function readItem(key: string): Promise<string | null> {
  try {
    return Platform.OS === 'web' ? webStorage.get(key) : await SecureStore.getItemAsync(key);
  } catch {
    return null;
  }
}

async function writeItem(key: string, value: string): Promise<void> {
  if (Platform.OS === 'web') webStorage.set(key, value);
  // AFTER_FIRST_UNLOCK (nur dieses Gerät, nicht in Backups): auch lesbar, wenn die App bei gesperrtem Gerät weiterläuft (lange Aufnahme im Hintergrund).
  else await SecureStore.setItemAsync(key, value, { keychainAccessible: SecureStore.AFTER_FIRST_UNLOCK_THIS_DEVICE_ONLY });
}

async function removeItem(key: string): Promise<void> {
  if (Platform.OS === 'web') webStorage.remove(key);
  else await SecureStore.deleteItemAsync(key);
}

const accountKey = (id: string) => ACCOUNT_KEY_PREFIX + id;
/** SecureStore erlaubt in Schlüsseln nur Buchstaben, Ziffern, `.`, `-` und `_`. */
const isAccountId = (id: unknown): id is string => typeof id === 'string' && /^[A-Za-z0-9_-]{1,64}$/.test(id);

function utf8Length(text: string): number {
  let n = 0;
  for (let i = 0; i < text.length; i++) {
    const c = text.charCodeAt(i);
    n += c < 0x80 ? 1 : c < 0x800 ? 2 : 3;
  }
  return n;
}

/** Konto als JSON. Wird der Eintrag zu groß (sehr lange Namen), fällt zuerst weg, was nur der Anzeige dient. */
function serializeAccount(a: Account): string {
  let raw = JSON.stringify(a);
  if (utf8Length(raw) <= MAX_STORED_BYTES) return raw;
  const { username: _username, ...rest } = a;
  raw = JSON.stringify({ ...rest, user: { ...a.user, displayName: a.user.displayName.slice(0, 80), email: a.user.email.slice(0, 120) } });
  return raw;
}

function parseAccount(raw: string | null, id: string): Account | null {
  if (!raw) return null;
  try {
    const p = JSON.parse(raw) as Partial<Account> | null;
    if (!p || typeof p.baseUrl !== 'string' || !p.baseUrl) return null;
    const user = p.user as Partial<User> | undefined;
    if (!user || typeof user.id !== 'string') return null;
    const token = typeof p.token === 'string' && p.token ? p.token : null;
    return {
      id,
      label: cleanLabel(typeof p.label === 'string' ? p.label : '') || defaultAccountLabel(p.baseUrl),
      baseUrl: p.baseUrl,
      user: { id: user.id, displayName: typeof user.displayName === 'string' ? user.displayName : '', email: typeof user.email === 'string' ? user.email : '' },
      token,
      ...(typeof p.expiresAt === 'string' && token ? { expiresAt: p.expiresAt } : {}),
      ...(token ? {} : { expired: true }),
      ...(typeof p.username === 'string' && p.username ? { username: p.username } : {}),
      lastUsedAt: typeof p.lastUsedAt === 'string' ? p.lastUsedAt : new Date(0).toISOString(),
    };
  } catch {
    return null;
  }
}

type StoredIndex = { activeId: string | null; ids: string[] };

function parseIndex(raw: string | null): StoredIndex | null {
  if (!raw) return null;
  try {
    const p = JSON.parse(raw) as Partial<StoredIndex> | null;
    if (!p || !Array.isArray(p.ids)) return null;
    return { activeId: isAccountId(p.activeId) ? p.activeId : null, ids: [...new Set(p.ids.filter(isAccountId))].slice(0, MAX_ACCOUNTS) };
  } catch {
    return null;
  }
}

/** Alt-Sitzung (`agenthelper.session`: `{ baseUrl, token, user, expiresAt? }`) als Konto. */
function parseLegacySession(raw: string | null): Account | null {
  const session = parseAccount(raw, MIGRATED_ACCOUNT_ID);
  if (!session?.token) return null;
  const id = isDemoBaseUrl(session.baseUrl) ? DEMO_ACCOUNT_ID : MIGRATED_ACCOUNT_ID;
  return { ...session, id, lastUsedAt: new Date().toISOString() };
}

async function loadStored(): Promise<{ accounts: Account[]; activeId: string | null }> {
  const index = parseIndex(await readItem(INDEX_KEY));
  if (index) {
    const loaded = await Promise.all(index.ids.map(async (id) => parseAccount(await readItem(accountKey(id)), id)));
    // Ist die Übernahme einst an `removeItem` gescheitert, läge das alte Token sonst für immer da: best effort löschen.
    if ((await readItem(LEGACY_SESSION_KEY)) !== null) {
      try {
        await removeItem(LEGACY_SESSION_KEY);
      } catch {
        // Beim nächsten Start noch einmal.
      }
    }
    return { accounts: loaded.filter((a): a is Account => a !== null), activeId: index.activeId };
  }

  // Erster Start nach dem Update: die eine Sitzung von früher wird das erste Konto.
  const legacy = parseLegacySession(await readItem(LEGACY_SESSION_KEY));
  if (!legacy) return { accounts: [], activeId: null };
  try {
    await writeItem(accountKey(legacy.id), serializeAccount(legacy));
    await writeItem(INDEX_KEY, JSON.stringify({ activeId: legacy.id, ids: [legacy.id] } satisfies StoredIndex));
    await removeItem(LEGACY_SESSION_KEY);
  } catch {
    // Der alte Eintrag bleibt dann stehen und wird beim nächsten Start noch einmal übernommen.
  }
  return { accounts: [legacy], activeId: legacy.id };
}

/**
 * Schreibvorgänge nacheinander ausführen, damit ein älterer Stand nie einen neueren überschreibt. Fehler bleiben
 * folgenlos: Ohne sicheren Speicher gilt der Zustand im Speicher bis zum Beenden der App.
 */
let writes: Promise<void> = Promise.resolve();
function enqueueWrite(task: () => Promise<void>): Promise<void> {
  writes = writes.then(task).catch(() => undefined);
  return writes;
}

function persistAccount(account: Account): Promise<void> {
  const raw = serializeAccount(account);
  return enqueueWrite(() => writeItem(accountKey(account.id), raw));
}

function persistIndex(): Promise<void> {
  const { accounts, activeId } = useSession.getState();
  const raw = JSON.stringify({ activeId, ids: accounts.map((a) => a.id) } satisfies StoredIndex);
  return enqueueWrite(() => writeItem(INDEX_KEY, raw));
}

function forgetAccount(id: string): Promise<void> {
  return enqueueWrite(() => removeItem(accountKey(id)));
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
  return Platform.OS === 'ios' ? 'iPhone' : strings().api.androidDevice;
}

// --- Aufräumen bei Ab- und Ummeldung --------------------------------------------------------------------------------

/**
 * Nichts vom vorigen Konto behalten: Chat-Verlauf und Profil im Speicher, Audiodateien (Aufnahmen, Vorlesen) auf dem
 * Gerät. Immer direkt nach dem Zustandswechsel aufrufen – dann kann nichts vom alten Konto mehr dazwischenkommen.
 * Der bisherige API-Client ist damit überholt (`epoch`), auch wenn dasselbe Konto aktiv bleibt (neue Demo, Neu-Login).
 */
function resetChat(): void {
  epoch++;
  useChatStore.getState().reset();
  resetMe();
  clearAudioCache();
}

/** Sitzung auf dem Server beenden – best effort. */
async function revoke(baseUrl: string, token: string): Promise<void> {
  if (isDemoBaseUrl(baseUrl)) return;
  try {
    await createApiClient({ baseUrl, token }).logout();
  } catch {
    // Offline o. Ä.: Lokal ist abgemeldet; die Sitzung läuft auf dem Server von selbst ab.
  }
}

// --- Store ----------------------------------------------------------------------------------------------------------

let restoring: Promise<void> | null = null;

/** Vor jeder Änderung müssen die gespeicherten Konten geladen sein – sonst überschriebe sie der neue Stand. */
async function ready(): Promise<void> {
  if (useSession.getState().status === 'loading') await useSession.getState().restore();
}

const touch = (accounts: Account[], id: string, at: string) => accounts.map((a) => (a.id === id ? { ...a, lastUsedAt: at } : a));

export const useSession = create<SessionState>()((set, get) => ({
  status: 'loading',
  baseUrl: null,
  user: null,
  token: null,
  signedOutReason: null,
  accounts: [],
  activeId: null,

  restore() {
    restoring ??= (async () => {
      const stored = await loadStored();
      // Inzwischen angemeldet (z. B. im Test)? Dann nichts überschreiben.
      if (get().status !== 'loading') return;
      // Kein lokaler Ablauf: Der Server verlängert die Sitzung bei jeder Nutzung; ist sie abgelaufen, meldet er 401.
      const active = stored.accounts.find((a) => a.id === stored.activeId) ?? mostRecentUsable(stored.accounts);
      set({ accounts: stored.accounts, ...activeFields(active) });
    })();
    return restoring;
  },

  async signIn(baseUrl, username, password, o) {
    await ready();
    const url = normalizeBaseUrl(baseUrl);
    const name = username.trim();
    // Voll, und es kann kein vorhandenes Konto sein: gar nicht erst eine Sitzung auf dem Server anlegen.
    const known = get().accounts;
    if (known.length >= MAX_ACCOUNTS && !known.some((a) => a.baseUrl === url)) throw new TooManyAccountsError();

    const res = await login(url, { username: name, password, deviceName: deviceLabel(), platform: apiPlatform() });

    const state = get();
    const existing = state.accounts.find((a) => a.baseUrl === url && a.user.id === res.user.id);
    if (!existing && state.accounts.length >= MAX_ACCOUNTS) {
      void revoke(url, res.token);
      throw new TooManyAccountsError();
    }
    const account: Account = {
      id: existing?.id ?? newAccountId(state.accounts),
      label: cleanLabel(o?.label) || existing?.label || defaultAccountLabel(url),
      baseUrl: url,
      user: res.user,
      token: res.token,
      expiresAt: res.expiresAt,
      ...(name ? { username: name.slice(0, 200) } : {}),
      lastUsedAt: new Date().toISOString(),
    };
    const accounts = existing ? state.accounts.map((a) => (a.id === account.id ? account : a)) : [...state.accounts, account];
    set({ accounts, ...activeFields(account) });
    resetChat();
    others.delete(account.id);
    // Die vorige Sitzung dieses Kontos wird nicht mehr gebraucht.
    if (existing?.token && existing.token !== res.token) void revoke(url, existing.token);
    void saveLastLogin({ baseUrl: url, username: name });
    await Promise.all([persistAccount(account), persistIndex()]);
  },

  async startDemo() {
    await ready();
    const state = get();
    const existing = state.accounts.find((a) => isDemoBaseUrl(a.baseUrl));
    if (!existing && state.accounts.length >= MAX_ACCOUNTS) throw new TooManyAccountsError();
    // Jede Demo beginnt mit leerem Verlauf – nicht den Client einer früheren Demo weiterverwenden.
    demoClient = null;
    forgetSavedRecordings(chatScope(DEMO_BASE_URL, DEMO_USER.id));
    const account: Account = {
      id: existing?.id ?? DEMO_ACCOUNT_ID,
      label: existing?.label ?? defaultAccountLabel(DEMO_BASE_URL),
      baseUrl: DEMO_BASE_URL,
      user: DEMO_USER,
      token: DEMO_TOKEN,
      lastUsedAt: new Date().toISOString(),
    };
    const accounts = existing ? state.accounts.map((a) => (a.id === account.id ? account : a)) : [...state.accounts, account];
    set({ accounts, ...activeFields(account) });
    resetChat();
    await Promise.all([persistAccount(account), persistIndex()]);
  },

  async switchAccount(id) {
    await ready();
    const state = get();
    const target = state.accounts.find((a) => a.id === id);
    if (!target) return;
    if (state.activeId === id && state.status === 'signedIn' && target.token) return;
    const account = target.token ? { ...target, lastUsedAt: new Date().toISOString() } : target;
    set({ accounts: state.accounts.map((a) => (a.id === id ? account : a)), ...activeFields(account) });
    resetChat();
    await Promise.all([target.token ? persistAccount(account) : Promise.resolve(), persistIndex()]);
  },

  async renameAccount(id, label) {
    await ready();
    const target = get().accounts.find((a) => a.id === id);
    if (!target) return;
    const account = { ...target, label: cleanLabel(label) || defaultAccountLabel(target.baseUrl) };
    if (account.label === target.label) return;
    set({ accounts: get().accounts.map((a) => (a.id === id ? account : a)) });
    await persistAccount(account);
  },

  async signOut(id) {
    await ready();
    const state = get();
    const target = state.accounts.find((a) => a.id === (id ?? state.activeId));
    if (!target) {
      // Kein Konto dazu (niemand angemeldet, oder der Zustand wurde in einem Test direkt gesetzt).
      if (id !== undefined || state.status !== 'signedIn') return;
      set(activeFields(null));
      resetChat();
      if (state.baseUrl && state.token) await revoke(state.baseUrl, state.token);
      return;
    }

    // Erst lokal abmelden (sofortige Reaktion), dann die Sitzung auf dem Server widerrufen.
    const rest = state.accounts.filter((a) => a.id !== target.id);
    let next: Account | null = null;
    if (state.activeId === target.id) {
      const candidate = mostRecentUsable(rest);
      next = candidate ? { ...candidate, lastUsedAt: new Date().toISOString() } : null;
      set({ accounts: next ? touch(rest, next.id, next.lastUsedAt) : rest, ...activeFields(next) });
      resetChat();
    } else {
      set({ accounts: rest });
    }
    others.delete(target.id);
    if (isDemoBaseUrl(target.baseUrl)) demoClient = null;
    // Gemerktes zu diesem Konto weg (gelesen-Stand, KI-Hinweis des Servers – der nur, wenn kein anderes Konto ihn nutzt).
    forgetAccountPreferences(chatScope(target.baseUrl, target.user.id), target.baseUrl, !rest.some((a) => a.baseUrl === target.baseUrl));
    // Noch nicht gesendete Aufnahmen dieses Kontos gehören niemandem mehr (die Rückfrage in den Einstellungen warnt davor).
    forgetSavedRecordings(chatScope(target.baseUrl, target.user.id));
    // Ist niemand mehr angemeldet, belegt der Login den Server vor, von dem man sich gerade abgemeldet hat – nicht den,
    // an dem man sich zuletzt angemeldet hat (mit mehreren Servern kann das ein anderer sein).
    if (state.activeId === target.id && !next && !isDemoBaseUrl(target.baseUrl)) {
      void saveLastLogin({ baseUrl: target.baseUrl, username: target.username ?? target.user.email });
    }
    await Promise.all([forgetAccount(target.id), next ? persistAccount(next) : Promise.resolve(), persistIndex()]);
    if (target.token) await revoke(target.baseUrl, target.token);
  },

  clearSignedOutReason() {
    if (get().signedOutReason) set({ signedOutReason: null });
  },
}));

/** Alle Konten (Reihenfolge = Anlage). */
export function useAccounts(): Account[] {
  return useSession((s) => s.accounts);
}

/** Das aktive Konto – auch dann, wenn seine Sitzung abgelaufen ist (`expired`, Login mit seinen Daten vorbelegen). */
export function useActiveAccount(): Account | null {
  return useSession((s) => s.accounts.find((a) => a.id === s.activeId) ?? null);
}

/** {@link chatScope} des angemeldeten Kontos, sonst `null`. */
export function useChatScope(): string | null {
  return useSession((s) => (s.status === 'signedIn' && s.baseUrl && s.user ? chatScope(s.baseUrl, s.user.id) : null));
}

/** Läuft gerade der Demo-Modus (statt einer Anmeldung an einem Server)? */
export function useIsDemo(): boolean {
  return useSession((s) => isDemoBaseUrl(s.baseUrl));
}

// --- API-Clients ----------------------------------------------------------------------------------------------------

/**
 * Zählt jede Ab-, An- und Ummeldung. Ein Client gehört zu genau einem Stand: Nach einem Wechsel gibt es einen neuen,
 * und was der alte noch liefert, wird verworfen – auch wenn man inzwischen zum selben Konto zurückgekehrt ist.
 */
let epoch = 0;

// Profil gehört zum aktiven Konto: bei Ab- oder Ummeldung verwerfen. (Hier statt in me.ts: me.ts darf beim Laden nichts
// von der Sitzung brauchen, weil sich Sitzung, Audio und Profil gegenseitig importieren.)
useSession.subscribe((state, prev) => {
  if (state.status === prev.status && state.activeId === prev.activeId && state.token === prev.token && state.baseUrl === prev.baseUrl) return;
  epoch++;
  resetMe();
});

/**
 * Der Server hat das Token eines Kontos abgelehnt: Das Konto bleibt (ohne Token, `expired`), damit „Neu anmelden“
 * Server und Benutzername kennt. War es das aktive, ist danach niemand angemeldet – ohne `/auth/logout` aufzurufen.
 * Ein anderes Konto wird nur markiert; das aktive bleibt unberührt.
 */
function handleUnauthorized(accountId: string | null, token: string) {
  const state = useSession.getState();
  const account = state.accounts.find((a) => a.id === accountId && a.token === token);
  const active = state.status === 'signedIn' && state.token === token && state.activeId === accountId;
  // Antworten alter Anfragen nach einem Neu-Login ignorieren.
  if (!account && !active) return;
  const expired: Account | null = account ? { ...account, token: null, expired: true } : null;
  if (expired) delete expired.expiresAt;
  useSession.setState({
    ...(expired ? { accounts: state.accounts.map((a) => (a.id === expired.id ? expired : a)) } : {}),
    ...(active ? { ...activeFields(expired), signedOutReason: 'expired' as const } : {}),
  });
  if (active) resetChat();
  if (expired) {
    others.delete(expired.id);
    void persistAccount(expired);
  }
}

/** Der Demo-Client hält den Verlauf im Speicher – er überlebt deshalb den Wechsel zu einem anderen Konto und zurück. */
let demoClient: ApiClient | null = null;
const demo = () => (demoClient ??= createDemoClient());

let cached: { epoch: number; client: ApiClient } | null = null;

/** API-Client des aktiven Kontos oder `null`, wenn niemand angemeldet ist. Für Code außerhalb von React. */
export function getApi(): ApiClient | null {
  const { status, baseUrl, token, activeId } = useSession.getState();
  if (status !== 'signedIn' || !baseUrl || !token) return null;
  if (!cached || cached.epoch !== epoch) {
    const client = isDemoBaseUrl(baseUrl)
      ? demo()
      : createApiClient({ baseUrl, token, onUnauthorized: () => handleUnauthorized(activeId, token) });
    cached = { epoch, client: sessionBound(client, epoch) };
  }
  return cached.client;
}

const others = new Map<string, { token: string; client: ApiClient }>();

/**
 * API-Client für ein beliebiges Konto, etwa um im Server-Menü `GET /me` der anderen Konten abzufragen. `null`, wenn
 * es das Konto nicht gibt oder seine Sitzung abgelaufen ist. Ein 401 markiert nur dieses Konto als abgelaufen.
 * Für das aktive Konto ist es derselbe Client wie `getApi()`.
 */
export function getApiFor(accountId: string): ApiClient | null {
  const state = useSession.getState();
  const account = state.accounts.find((a) => a.id === accountId);
  const token = account?.token;
  if (!account || !token) return null;
  if (state.activeId === accountId && state.status === 'signedIn') return getApi();
  if (isDemoBaseUrl(account.baseUrl)) return demo();
  const hit = others.get(accountId);
  if (hit?.token === token) return hit.client;
  const client = createApiClient({ baseUrl: account.baseUrl, token, onUnauthorized: () => handleUnauthorized(accountId, token) });
  others.set(accountId, { token, client });
  return client;
}

/**
 * Bindet einen Client an seinen Stand der Sitzung: Antworten, die erst nach Ab- oder Ummeldung eintreffen, werden
 * verworfen (Abbruch-Fehler statt Ergebnis). Sonst landete z. B. die späte Antwort von Konto A im Chat von Konto B.
 */
function sessionBound(client: ApiClient, boundTo: number): ApiClient {
  const bound = { ...client } as ApiClient;
  for (const [key, value] of Object.entries(client)) {
    if (typeof value !== 'function') continue;
    (bound as Record<string, unknown>)[key] = (...args: unknown[]) => {
      const result = (value as (...a: unknown[]) => unknown)(...args);
      if (!(result instanceof Promise)) return result;
      // Nur Ergebnisse verwerfen – Fehler (z. B. das 401, das die Abmeldung selbst ausgelöst hat) unverändert weitergeben.
      return result.then((data) => {
        if (epoch !== boundTo) throw new ApiError(strings().api.sessionEnded, 0, undefined, 'aborted');
        return data;
      });
    };
  }
  return bound;
}

/**
 * API-Client des aktiven Kontos. Nur in Screens verwenden, die angemeldet erreichbar sind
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
