/** Lokale Einstellungen der App (pro Gerät, bleiben über Abmelden hinweg erhalten). */
import AsyncStorage from '@react-native-async-storage/async-storage';
import { useSyncExternalStore } from 'react';
import { Platform } from 'react-native';
import { create } from 'zustand';
import { createJSONStorage, persist } from 'zustand/middleware';

/** `voice` = Antworten vorlesen, wenn per Sprache gefragt wurde. */
export type AutoPlayReplies = 'off' | 'voice' | 'always';

export const PLAYBACK_RATES = [0.75, 1, 1.25, 1.5, 2] as const;

export type PreferenceValues = {
  autoPlayReplies: AutoPlayReplies;
  playbackRate: number;
  sendOnEnter: boolean;
  /**
   * Server (Base-URLs), für die der Hinweis „Deine Daten und die KI“ bestätigt wurde (App Store 5.1.2(i)).
   * Pro Server, weil jedes Unternehmen andere KI-Dienste nutzen kann.
   */
  aiNoticeAccepted: string[];
};

export type PreferencesState = PreferenceValues & {
  set(patch: Partial<PreferenceValues>): void;
};

export const DEFAULT_PREFERENCES: PreferenceValues = {
  autoPlayReplies: 'voice',
  playbackRate: 1,
  // Mit Hardware-Tastatur (Web) sendet Enter; auf dem Handy macht Enter eine neue Zeile.
  sendOnEnter: Platform.OS === 'web',
  aiNoticeAccepted: [],
};

function sanitize(input: unknown): PreferenceValues {
  const v = (input && typeof input === 'object' ? input : {}) as Partial<PreferenceValues>;
  const rate = typeof v.playbackRate === 'number' && v.playbackRate >= 0.5 && v.playbackRate <= 2 ? v.playbackRate : null;
  return {
    autoPlayReplies:
      v.autoPlayReplies === 'off' || v.autoPlayReplies === 'voice' || v.autoPlayReplies === 'always'
        ? v.autoPlayReplies
        : DEFAULT_PREFERENCES.autoPlayReplies,
    playbackRate: rate ?? DEFAULT_PREFERENCES.playbackRate,
    sendOnEnter: typeof v.sendOnEnter === 'boolean' ? v.sendOnEnter : DEFAULT_PREFERENCES.sendOnEnter,
    aiNoticeAccepted: Array.isArray(v.aiNoticeAccepted)
      ? [...new Set(v.aiNoticeAccepted.filter((u): u is string => typeof u === 'string' && u !== ''))].slice(-20)
      : [],
  };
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
      partialize: ({ autoPlayReplies, playbackRate, sendOnEnter, aiNoticeAccepted }) => ({
        autoPlayReplies,
        playbackRate,
        sendOnEnter,
        aiNoticeAccepted,
      }),
      merge: (persisted, current) => ({ ...current, ...sanitize({ ...current, ...(persisted as object | null) }) }),
    },
  ),
);

/** `true`, sobald die gespeicherten Einstellungen geladen sind (vorher gelten die Standardwerte). */
export function usePreferencesHydrated(): boolean {
  return useSyncExternalStore(subscribeHydration, hasHydrated, hasHydrated);
}

const hasHydrated = () => usePreferences.persist?.hasHydrated?.() ?? true;
const subscribeHydration = (onChange: () => void) => usePreferences.persist?.onFinishHydration?.(onChange) ?? (() => {});
