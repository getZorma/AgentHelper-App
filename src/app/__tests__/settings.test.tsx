import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import React from 'react';

import { de } from '@/i18n/de';
import { en } from '@/i18n/en';
import { usePreferences } from '@/state/preferences';
import { useSession, type Account } from '@/state/session';

import SettingsScreen from '../settings';

const s = de.servers;

const mockRouter = { back: jest.fn(), canGoBack: jest.fn(() => true), replace: jest.fn(), push: jest.fn(), dismissTo: jest.fn() };
jest.mock('expo-router', () => ({ useRouter: () => mockRouter }));
jest.mock('expo-device', () => ({
  deviceName: 'Test-Gerät',
  modelName: 'Test-Modell',
  osName: 'TestOS',
  deviceType: 1,
  DeviceType: { UNKNOWN: 0, PHONE: 1, TABLET: 2, DESKTOP: 3, TV: 4 },
}));

function account(id: string, baseUrl: string, over: Partial<Account> = {}): Account {
  return {
    id,
    label: baseUrl.replace(/^https?:\/\//, ''),
    baseUrl,
    user: { id: `user-${id}`, displayName: `Person ${id}`, email: `${id}@firma.de` },
    token: `token-${id}`,
    lastUsedAt: '2026-12-01T10:00:00.000Z',
    ...over,
  };
}

const realFetch = globalThis.fetch;
beforeEach(() => {
  // Kein echtes Netz: /me schlägt fehl, Abmelden auf dem Server ebenso – beides darf nichts aufhalten.
  globalThis.fetch = jest.fn(async () => {
    throw new TypeError('offline');
  }) as unknown as typeof fetch;
  for (const fn of Object.values(mockRouter)) fn.mockClear();
  const arbeit = account('a', 'https://arbeit.firma.de', { label: 'Arbeit' });
  const privat = account('p', 'https://privat.example', { label: 'Privat', token: null, expired: true });
  useSession.setState({
    status: 'signedIn',
    signedOutReason: null,
    accounts: [arbeit, privat],
    activeId: 'a',
    baseUrl: arbeit.baseUrl,
    user: arbeit.user,
    token: arbeit.token,
  });
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

describe('SettingsScreen – Server', () => {
  it('listet die Server, markiert den aktiven und den abgemeldeten', async () => {
    await render(<SettingsScreen />);
    expect(screen.getByText('Arbeit')).toBeTruthy();
    expect(screen.getByText('arbeit.firma.de · a@firma.de')).toBeTruthy();
    expect(screen.getByTestId('settings-server-a-status').props.children).toBe(s.active);
    expect(screen.getByTestId('settings-server-p-status').props.children).toBe(s.expired);
    // Der untere Knopf meldet nur den aktiven Server ab – sein Name steht drauf.
    expect(screen.getByText(s.logoutActive('Arbeit'))).toBeTruthy();
  });

  it('benennt einen Server um', async () => {
    await render(<SettingsScreen />);
    await fireEvent.press(screen.getByTestId('settings-server-a-toggle'));
    await fireEvent.changeText(screen.getByTestId('settings-server-a-name'), 'Büro');
    await fireEvent.press(screen.getByTestId('settings-server-a-save'));
    await waitFor(() => expect(useSession.getState().accounts[0].label).toBe('Büro'));
  });

  it('meldet einen einzelnen Server nach Rückfrage ab, die anderen bleiben', async () => {
    await render(<SettingsScreen />);
    await fireEvent.press(screen.getByTestId('settings-server-p-toggle'));
    await fireEvent.press(screen.getByTestId('settings-server-p-logout'));
    expect(screen.getByText(s.signOutTitle('Privat'))).toBeTruthy();
    await fireEvent.press(screen.getByTestId('settings-logout-dialog-confirm'));
    await waitFor(() => expect(useSession.getState().accounts.map((a) => a.id)).toEqual(['a']));
    expect(useSession.getState()).toMatchObject({ status: 'signedIn', activeId: 'a' });
  });

  it('öffnet „Neu anmelden“ nur mit der Konto-ID und „Server hinzufügen“ leer', async () => {
    await render(<SettingsScreen />);
    await fireEvent.press(screen.getByTestId('settings-server-p-toggle'));
    await fireEvent.press(screen.getByTestId('settings-server-p-reauth'));
    expect(mockRouter.push).toHaveBeenCalledWith({
      pathname: '/add-server',
      params: { accountId: 'p' },
    });
    await fireEvent.press(screen.getByTestId('settings-add-server'));
    expect(mockRouter.push).toHaveBeenLastCalledWith('/add-server');
  });
});

describe('SettingsScreen – Sprache', () => {
  afterEach(() => usePreferences.getState().set({ language: 'system' }));

  it('schaltet die Oberfläche sofort auf Englisch und zurück', async () => {
    await render(<SettingsScreen />);
    expect(screen.getByText(de.settings.title)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('settings-language-en'));
    expect(usePreferences.getState().language).toBe('en');
    expect(screen.getByText(en.settings.title)).toBeTruthy();
    expect(screen.getByText(en.servers.add)).toBeTruthy();
    await fireEvent.press(screen.getByTestId('settings-language-system'));
    expect(screen.getByText(de.settings.title)).toBeTruthy();
  });
});
