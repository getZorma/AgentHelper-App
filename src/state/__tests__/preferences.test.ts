import { DEFAULT_PREFERENCES, usePreferences } from '../preferences';

beforeEach(() => usePreferences.setState({ ...DEFAULT_PREFERENCES }));

describe('usePreferences', () => {
  it('hat sinnvolle Standardwerte', () => {
    expect(DEFAULT_PREFERENCES.autoPlayReplies).toBe('voice');
    expect(DEFAULT_PREFERENCES.playbackRate).toBe(1);
    expect(typeof DEFAULT_PREFERENCES.sendOnEnter).toBe('boolean');
  });

  it('übernimmt gültige Änderungen', () => {
    usePreferences.getState().set({ autoPlayReplies: 'always', playbackRate: 1.5, sendOnEnter: true });
    expect(usePreferences.getState()).toMatchObject({ autoPlayReplies: 'always', playbackRate: 1.5, sendOnEnter: true });
  });

  it('verwirft ungültige Werte', () => {
    usePreferences.getState().set({ autoPlayReplies: 'immer' as never, playbackRate: 5, sendOnEnter: 'ja' as never });
    expect(usePreferences.getState()).toMatchObject({ autoPlayReplies: 'voice', playbackRate: 1, sendOnEnter: DEFAULT_PREFERENCES.sendOnEnter });
    usePreferences.getState().set({ playbackRate: 0.1 });
    expect(usePreferences.getState().playbackRate).toBe(1);
  });

  it('behält andere Felder bei Teiländerungen', () => {
    usePreferences.getState().set({ playbackRate: 2 });
    usePreferences.getState().set({ autoPlayReplies: 'off' });
    expect(usePreferences.getState()).toMatchObject({ playbackRate: 2, autoPlayReplies: 'off' });
  });

  it('lastSeen: nur Nachrichten-IDs, gekappt auf die neuesten Einträge', () => {
    usePreferences.getState().set({ lastSeen: { 'u:a': '12', 'u:b': 'kaputt', '': '3' } as never });
    expect(usePreferences.getState().lastSeen).toEqual({ 'u:a': '12' });
    const many = Object.fromEntries(Array.from({ length: 250 }, (_, i) => [`u:${i}`, String(i)]));
    usePreferences.getState().set({ lastSeen: many });
    const kept = Object.keys(usePreferences.getState().lastSeen);
    expect(kept).toHaveLength(200);
    expect(kept[0]).toBe('u:50');
  });
});
