import { formatNumber, getLanguage, strings } from '@/i18n';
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
    const many = Object.fromEntries(Array.from({ length: 550 }, (_, i) => [`https://x.de#u:${i}`, String(i)]));
    usePreferences.getState().set({ lastSeen: many });
    const kept = Object.keys(usePreferences.getState().lastSeen);
    expect(kept).toHaveLength(500);
    expect(kept[0]).toBe('https://x.de#u:50');
  });

  it('lastSeen: Schlüssel je Konto dürfen URL-Zeichen enthalten (`<base-url>#<user-id>:<slug>`)', () => {
    const keys = ['https://agenthelper.firma.de#42:assistent', 'http://192.168.1.5:8787/pfad#a1b2-c3:e-mail_agent', 'demo://agenthelper#demo:assistent'];
    usePreferences.getState().set({ lastSeen: Object.fromEntries(keys.map((k, i) => [k, String(i + 1)])) });
    expect(Object.keys(usePreferences.getState().lastSeen)).toEqual(keys);
    // Unsinnig lange Schlüssel sind keine von uns
    usePreferences.getState().set({ lastSeen: { [`https://${'x'.repeat(500)}.de#u:a`]: '1', [keys[0]]: '7' } });
    expect(usePreferences.getState().lastSeen).toEqual({ [keys[0]]: '7' });
  });

  it('language: nur system, de oder en', () => {
    const { set } = usePreferences.getState();
    set({ language: 'en' });
    expect(usePreferences.getState().language).toBe('en');
    set({ language: 'fr' as never });
    expect(usePreferences.getState().language).toBe('system');
  });
});

describe('Sprache', () => {
  afterEach(() => usePreferences.getState().set({ language: 'system' }));

  it('„Wie Gerät“ folgt der Gerätesprache, sonst gilt die Wahl', () => {
    expect(getLanguage()).toBe('de'); // Gerät im Test: de-DE
    usePreferences.getState().set({ language: 'en' });
    expect(getLanguage()).toBe('en');
    expect(strings().settings.title).toBe('Settings');
    expect(formatNumber(1.25)).toBe('1.25');
    usePreferences.getState().set({ language: 'de' });
    expect(formatNumber(1.25)).toBe('1,25');
  });
});
