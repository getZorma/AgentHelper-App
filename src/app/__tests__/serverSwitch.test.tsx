import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import React from 'react';

import { ServerOutdatedGate } from '@/components/ServerOutdatedGate';
import { ServerSheet } from '@/features/chat/components/ServerSheet';
import { useChatStore } from '@/features/chat/store';
import { de } from '@/i18n/de';
import { useServerCompat } from '@/state/serverCompat';
import { useSession, type Account } from '@/state/session';

const mockRouter = { back: jest.fn(), canGoBack: jest.fn(() => true), replace: jest.fn(), push: jest.fn(), dismissTo: jest.fn() };
jest.mock('expo-router', () => ({ useRouter: () => mockRouter }));
jest.mock('@/features/chat/toast', () => ({ showToast: jest.fn() }));
jest.mock('expo-haptics', () => ({ selectionAsync: jest.fn(async () => {}) }));

const s = de.servers;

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
let switchAccount: jest.Mock;

beforeEach(() => {
  globalThis.fetch = jest.fn(async () => {
    throw new TypeError('offline');
  }) as unknown as typeof fetch;
  for (const fn of Object.values(mockRouter)) fn.mockClear();
  switchAccount = jest.fn(async () => {});
  const arbeit = account('a', 'https://arbeit.firma.de', { label: 'Arbeit' });
  const privat = account('p', 'https://privat.example', { label: 'Privat' });
  const alt = account('x', 'https://alt.example', { label: 'Alt', token: null, expired: true });
  const demo = account('d', 'demo://agenthelper', { label: 'Demo', user: { id: 'demo', displayName: 'Demo', email: 'demo@agenthelper' } });
  useSession.setState({
    status: 'signedIn',
    signedOutReason: null,
    accounts: [arbeit, privat, alt, demo],
    activeId: 'a',
    baseUrl: arbeit.baseUrl,
    user: arbeit.user,
    token: arbeit.token,
    switchAccount,
  });
  useChatStore.getState().reset();
});
afterEach(() => {
  globalThis.fetch = realFetch;
  useChatStore.getState().reset();
});

function addPending() {
  useChatStore.getState().addPending('', {
    clientId: 'c1',
    kind: 'text',
    text: 'Hallo',
    status: 'failed',
    createdAt: new Date().toISOString(),
  });
}

describe('ServerSheet', () => {
  it('markiert den aktiven Server als ausgewählt und nennt beim Demo-Konto nicht nochmals „Demo“', async () => {
    await render(<ServerSheet visible onClose={jest.fn()} />);
    expect(screen.getByTestId('server-option-a').props.accessibilityState).toMatchObject({ selected: true });
    expect(screen.getByTestId('server-option-p').props.accessibilityState).toMatchObject({ selected: false });
    expect(screen.getByText(s.demoHost)).toBeTruthy();
    expect(screen.queryByText('Demo · Demo')).toBeNull();
  });

  it('wechselt ohne Rückfrage, wenn nichts Ungesendetes wartet', async () => {
    const onClose = jest.fn();
    await render(<ServerSheet visible onClose={onClose} />);
    await fireEvent.press(screen.getByTestId('server-option-p'));
    expect(onClose).toHaveBeenCalled();
    await waitFor(() => expect(switchAccount).toHaveBeenCalledWith('p'));
  });

  it('fragt vor dem Wechseln nach, wenn Nachrichten noch nicht gesendet sind', async () => {
    addPending();
    await render(<ServerSheet visible onClose={jest.fn()} />);
    await fireEvent.press(screen.getByTestId('server-option-p'));
    expect(switchAccount).not.toHaveBeenCalled();
    expect(await screen.findByText(s.unsentMessage)).toBeTruthy(); // iOS: erst nach dem Schließen des Blatts
    await fireEvent.press(screen.getByTestId('switch-unsent-dialog-confirm'));
    await waitFor(() => expect(switchAccount).toHaveBeenCalledWith('p'));
  });

  it('öffnet „Neu anmelden“ nur mit der Konto-ID', async () => {
    await render(<ServerSheet visible onClose={jest.fn()} />);
    await fireEvent.press(screen.getByTestId('server-option-x'));
    expect(mockRouter.push).toHaveBeenCalledWith({ pathname: '/add-server', params: { accountId: 'x' } });
  });
});

describe('ServerOutdatedGate', () => {
  beforeEach(() => {
    useServerCompat.setState({ problem: { kind: 'serverTooOld', serverVersion: '0.9.0' }, checking: false });
  });
  afterEach(() => useServerCompat.setState({ problem: null, checking: false }));

  it('bietet bei weiteren gültigen Servern den Wechsel an (nicht zu abgemeldeten)', async () => {
    await render(<ServerOutdatedGate />);
    expect(screen.getByTestId('server-outdated-switch-p')).toBeTruthy();
    expect(screen.getByTestId('server-outdated-switch-d')).toBeTruthy();
    expect(screen.queryByTestId('server-outdated-switch-x')).toBeNull();
    expect(screen.queryByTestId('server-outdated-switch-a')).toBeNull();
    await fireEvent.press(screen.getByTestId('server-outdated-switch-p'));
    await waitFor(() => expect(switchAccount).toHaveBeenCalledWith('p'));
  });

  it('fragt bei ungesendeten Nachrichten nach', async () => {
    addPending();
    await render(<ServerOutdatedGate />);
    await fireEvent.press(screen.getByTestId('server-outdated-switch-p'));
    expect(switchAccount).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('switch-unsent-dialog-confirm'));
    await waitFor(() => expect(switchAccount).toHaveBeenCalledWith('p'));
  });

  it('zeigt ohne weiteren gültigen Server nur „Abmelden“', async () => {
    useSession.setState({ accounts: useSession.getState().accounts.filter((a) => a.id === 'a' || a.id === 'x') });
    await render(<ServerOutdatedGate />);
    expect(screen.queryByTestId('server-outdated-switch-p')).toBeNull();
    expect(screen.getByTestId('server-outdated-logout')).toBeTruthy();
  });
});
