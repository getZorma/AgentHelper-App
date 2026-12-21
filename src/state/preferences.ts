/** Lokale Einstellungen der App (pro Gerät, bleiben über Abmelden hinweg erhalten). */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

/** `voice` = Antworten vorlesen, wenn per Sprache gefragt wurde. */
export type AutoPlayReplies = 'off' | 'voice' | 'always';

/** Sprache der App; `system` = wie das Gerät (siehe `i18n/language.ts`). */
export type LanguagePreference = 'system' | 'de' | 'en';

export const PLAYBACK_RATES = [0.75, 1, 1.25, 1.5, 2] as const;

export type PreferenceValues = {
  language: LanguagePreference;
  autoPlayReplies: AutoPlayReplies;
  playbackRate: number;
  sendOnEnter: boolean;
  /**
   * Server (Base-URLs), für die der Hinweis „Deine Daten und die KI“ bestätigt wurde (App Store 5.1.2(i)).
   * Pro Server, weil jedes Unternehmen andere KI-Dienste nutzen kann.
   */
  aiNoticeAccepted: string[];
  /**
   * Bis zu welcher Nachricht der Chat mit einem Agenten gelesen ist (`<base-url>#<user-id>:<agent-slug>` →
   * Nachrichten-ID, siehe `features/chat/unread.ts`). Daraus zeigen Agentenwahl und Server-Menü „ungelesen“ an,
   * z. B. bei Erinnerungen in einem anderen Chat. Der Server gehört zum Schlüssel, weil verschiedene Server
   * dieselben User-IDs vergeben.
   */
  lastSeen: Record<string, string>;
};

/** Höchstens so viele Einträge in `lastSeen` (die zuletzt geschriebenen bleiben) – reicht für 10 Server mit je 50 Chats. */
const MAX_LAST_SEEN = 500;
/** Schlüssel enthalten die Base-URL; alles Längere ist kein Schlüssel von uns. */
const MAX_SEEN_KEY_LENGTH = 400;

export type PreferencesState = PreferenceValues & {
  set(patch: Partial<PreferenceValues>): void;
};

export const DEFAULT_PREFERENCES: PreferenceValues = {
  language: 'system',
  autoPlayReplies: 'voice',
  playbackRate: 1,
  // Mit Hardware-Tastatur (Web) sendet Enter; auf dem Handy macht Enter eine neue Zeile.
  sendOnEnter: Platform.OS === 'web',
  aiNoticeAccepted: [],
  lastSeen: {},
};

function sanitize(input: unknown): PreferenceValues {
  const v = (input && typeof input === 'object' ? input : {}) as Partial<PreferenceValues>;
  const rate = typeof v.playbackRate === 'number' && v.playbackRate >= 0.5 && v.playbackRate <= 2 ? v.playbackRate : null;
  return {
    language: v.language === 'de' || v.language === 'en' ? v.language : 'system',
    autoPlayReplies:
      v.autoPlayReplies === 'off' || v.autoPlayReplies === 'voice' || v.autoPlayReplies === 'always'
        ? v.autoPlayReplies
        : DEFAULT_PREFERENCES.autoPlayReplies,
    playbackRate: rate ?? DEFAULT_PREFERENCES.playbackRate,
    sendOnEnter: typeof v.sendOnEnter === 'boolean' ? v.sendOnEnter : DEFAULT_PREFERENCES.sendOnEnter,
    aiNoticeAccepted: Array.isArray(v.aiNoticeAccepted)
      ? [...new Set(v.aiNoticeAccepted.filter((u): u is string => typeof u === 'string' && u !== ''))].slice(-20)
      : [],
    lastSeen: sanitizeLastSeen(v.lastSeen),
  };
}

function sanitizeLastSeen(input: unknown): Record<string, string> {
  if (!input || typeof input !== 'object' || Array.isArray(input)) return {};
  const entries = Object.entries(input as Record<string, unknown>).filter(
    (e): e is [string, string] => e[0] !== '' && e[0].length <= MAX_SEEN_KEY_LENGTH && typeof e[1] === 'string' && /^\d{1,20}$/.test(e[1]),
  );
  return Object.fromEntries(entries.slice(-MAX_LAST_SEEN));
}

export const usePreferences = create<PreferencesState>()(
  persist(
    (set) => ({
      ...DEFAULT_PREFERENCES,
      set: (patch) => set((s) => sanitize({ ...s, ...patch })),
    }),
    {
      name: 'agenthelper.preferences',
      version: 1,
      storage: createJSONStorage(() => AsyncStorage),
      partialize: ({ language, autoPlayReplies, playbackRate, sendOnEnter, aiNoticeAccepted, lastSeen }) => ({
        language,
        autoPlayReplies,
        playbackRate,
        sendOnEnter,
        aiNoticeAccepted,
        lastSeen,
      }),
      merge: (persisted, current) => ({ ...current, ...sanitize({ ...current, ...(persisted as object | null) }) }),
    },
  ),
);

/**
 * Beim Abmelden eines Kontos: seine `lastSeen`-Einträge (`<scope>:…`) entfernen und – wenn kein anderes Konto
 * denselben Server nutzt (`dropAiNotice`) – auch die Bestätigung des KI-Hinweises. Bei Ablauf der Sitzung (401)
 * wird das nicht aufgerufen: Das Konto bleibt, und mit ihm sein Stand.
 */
export function forgetAccountPreferences(scope: string, baseUrl: string, dropAiNotice: boolean): void {
  const { lastSeen, aiNoticeAccepted, set } = usePreferences.getState();
  const prefix = `${scope}:`;
  const keys = Object.keys(lastSeen).filter((k) => k.startsWith(prefix));
  const dropNotice = dropAiNotice && aiNoticeAccepted.includes(baseUrl);
  if (!keys.length && !dropNotice) return;
  set({
    ...(keys.length ? { lastSeen: Object.fromEntries(Object.entries(lastSeen).filter(([k]) => !k.startsWith(prefix))) } : {}),
    ...(dropNotice ? { aiNoticeAccepted: aiNoticeAccepted.filter((u) => u !== baseUrl) } : {}),
  });
}

/** `true`, sobald die gespeicherten Einstellungen geladen sind (vorher gelten die Standardwerte). */
export function usePreferencesHydrated(): boolean {
  return useSyncExternalStore(subscribeHydration, hasHydrated, hasHydrated);
}

const hasHydrated = () => usePreferences.persist?.hasHydrated?.() ?? true;
const subscribeHydration = (onChange: () => void) => usePreferences.persist?.onFinishHydration?.(onChange) ?? (() => {});
