/** Lokale Einstellungen der App (pro Gerät, bleiben über Abmelden hinweg erhalten). */
import AsyncStorage from '@react-native-async-storage/async-storage';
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
};

export type PreferencesState = PreferenceValues & {
  set(patch: Partial<PreferenceValues>): void;
};

export const DEFAULT_PREFERENCES: PreferenceValues = {
  autoPlayReplies: 'voice',
  playbackRate: 1,
  // Mit Hardware-Tastatur (Web) sendet Enter; auf dem Handy macht Enter eine neue Zeile.
  sendOnEnter: Platform.OS === 'web',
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
      partialize: ({ autoPlayReplies, playbackRate, sendOnEnter }) => ({ autoPlayReplies, playbackRate, sendOnEnter }),
      merge: (persisted, current) => ({ ...current, ...sanitize({ ...current, ...(persisted as object | null) }) }),
    },
  ),
);
