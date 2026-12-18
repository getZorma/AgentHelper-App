import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import React from 'react';

import { useChatStore } from '@/features/chat/store';
import { de } from '@/i18n/de';
import { getApi, MAX_ACCOUNTS, useSession, type Account } from '@/state/session';

import AddServerScreen from '../add-server';
import LoginScreen from '../login';

const mockRouter = {
  back: jest.fn(),
  canGoBack: jest.fn(() => true),
  replace: jest.fn(),
  push: jest.fn(),
  dismissTo: jest.fn(),
};
let mockParams: Record<string, string> = {};
/** Echte Aktion – einzelne Tests ersetzen sie durch eine Attrappe. */
const realSwitchAccount = useSession.getState().switchAccount;
jest.mock('expo-router', () => ({
  useRouter: () => mockRouter,
  useLocalSearchParams: () => mockParams,
}));
jest.mock('@/features/chat/toast', () => ({ showToast: jest.fn() }));

const t = de.login;
const s = de.servers;
const USER = { id: 'u1', displayName: 'Demo', email: 'demo@zorma.test' };
const INFO = { product: 'AgentHelper', apiVersion: 1, serverVersion: '1.4.0', appEnabled: true, features: {} };

type Handler = (url: string, body: any) => { status: number; body?: unknown } | Promise<{ status: number; body?: unknown }>;
let handler: Handler;
let urls: string[];
const realFetch = globalThis.fetch;

beforeEach(() => {
  urls = [];
  handler = (url) => {
    if (url.endsWith('/info')) return { status: 200, body: INFO };
    if (url.endsWith('/auth/login')) return { status: 200, body: { token: 'tok', expiresAt: new Date(Date.now() + 1e9).toISOString(), user: USER } };
    return { status: 404, body: { error: 'x' } };
  };
  globalThis.fetch = jest.fn(async (url: any, init: any = {}) => {
    urls.push(String(url));
    const { status, body } = await handler(String(url), typeof init.body === 'string' ? JSON.parse(init.body) : undefined);
    const text = body === undefined ? '' : JSON.stringify(body);
    return { ok: status < 300, status, text: async () => text } as unknown as Response;
  }) as unknown as typeof fetch;
  useSession.setState({ status: 'signedOut', baseUrl: null, user: null, token: null, signedOutReason: null, accounts: [], activeId: null, switchAccount: realSwitchAccount });
  mockParams = {};
  for (const fn of Object.values(mockRouter)) fn.mockClear();
});
afterEach(() => {
  globalThis.fetch = realFetch;
});

async function fill(server: string, user: string, pass: string) {
  if (server) await fireEvent.changeText(screen.getByTestId('login-server-url'), server);
  if (user) await fireEvent.changeText(screen.getByTestId('login-username'), user);
  if (pass) await fireEvent.changeText(screen.getByTestId('login-password'), pass);
}

describe('LoginScreen', () => {
  it('zeigt Felder und Button mit den vereinbarten testIDs', async () => {
    await render(<LoginScreen />);
    for (const id of ['login-server-url', 'login-username', 'login-password', 'login-submit']) {
      expect(screen.getByTestId(id)).toBeTruthy();
    }
    expect(screen.queryByTestId('login-error')).toBeNull();
  });

  it('startet den Demo-Modus ohne Server und ohne Netz', async () => {
    await render(<LoginScreen />);
    await fireEvent.press(screen.getByTestId('login-demo'));
    await waitFor(() => expect(useSession.getState().status).toBe('signedIn'));
    expect(useSession.getState().baseUrl).toBe('demo://agenthelper');
    expect(urls).toHaveLength(0);
    expect((getApi() as { demo?: boolean } | null)?.demo).toBe(true);
  });

  it('validiert leere Felder, ohne das Netz zu nutzen', async () => {
    await render(<LoginScreen />);
    await fireEvent.press(screen.getByTestId('login-submit'));
    expect(await screen.findByText(t.errors.serverRequired)).toBeTruthy();
    expect(urls).toHaveLength(0);
    expect(useSession.getState().status).toBe('signedOut');
  });

  it('meldet fehlenden Benutzernamen und fehlendes Passwort einzeln', async () => {
    await render(<LoginScreen />);
    await fill('localhost:8787', '', '');
    await fireEvent.press(screen.getByTestId('login-submit'));
    expect(await screen.findByText(t.errors.usernameRequired)).toBeTruthy();
    expect(screen.getByText(t.errors.passwordRequired)).toBeTruthy();
    expect(urls).toHaveLength(0);
  });

  it('lehnt ungültige Adressen ab', async () => {
    await render(<LoginScreen />);
    await fill('ungültig adresse!', 'a@b.de', 'pw');
    await fireEvent.press(screen.getByTestId('login-submit'));
    expect(await screen.findByText(t.errors.serverInvalid)).toBeTruthy();
    expect(urls).toHaveLength(0);
  });

  it('prüft den Server, meldet an und normalisiert die Adresse', async () => {
    await render(<LoginScreen />);
    await fill('Demo.Firma.de/api/app/v1/', ' demo@zorma.test ', 'pw');
    await fireEvent.press(screen.getByTestId('login-submit'));
    await waitFor(() => expect(useSession.getState().status).toBe('signedIn'));
    expect(urls).toEqual(['https://demo.firma.de/api/app/v1/info', 'https://demo.firma.de/api/app/v1/auth/login']);
    expect(useSession.getState()).toMatchObject({ baseUrl: 'https://demo.firma.de', token: 'tok' });
  });

  it('zeigt bei falschem Passwort die Fehlermeldung (login-error) und bleibt abgemeldet', async () => {
    handler = (url) =>
      url.endsWith('/info') ? { status: 200, body: INFO } : { status: 401, body: { error: 'Benutzername oder Passwort stimmt nicht.', code: 'invalid_credentials' } };
    await render(<LoginScreen />);
    await fill('localhost:8787', 'demo@zorma.test', 'falsch');
    await fireEvent.press(screen.getByTestId('login-submit'));
    expect(await screen.findByText(t.errors.invalidCredentials)).toBeTruthy();
    expect(screen.getByTestId('login-error')).toBeTruthy();
    expect(useSession.getState().status).toBe('signedOut');
  });

  it('zeigt bei Rate-Limit den passenden Text', async () => {
    handler = (url) => (url.endsWith('/info') ? { status: 200, body: INFO } : { status: 429, body: { error: 'x', code: 'rate_limited' } });
    await render(<LoginScreen />);
    await fill('localhost:8787', 'a@b.de', 'pw');
    await fireEvent.press(screen.getByTestId('login-submit'));
    expect(await screen.findByText(t.errors.rateLimited)).toBeTruthy();
  });

  it('zeigt bei abgeschaltetem App-Zugang den passenden Text', async () => {
    handler = (url) => (url.endsWith('/info') ? { status: 200, body: { ...INFO, appEnabled: false } } : { status: 403, body: { error: 'x', code: 'app_disabled' } });
    await render(<LoginScreen />);
    await fill('localhost:8787', 'a@b.de', 'pw');
    await fireEvent.press(screen.getByTestId('login-submit'));
    expect(await screen.findByText(t.errors.appDisabled)).toBeTruthy();
    expect(urls.some((u) => u.endsWith('/auth/login'))).toBe(false);
  });

  it('meldet einen Server, der kein AgentHelper ist, ohne Login zu versuchen', async () => {
    handler = () => ({ status: 200, body: { product: 'Nextcloud', apiVersion: 1 } });
    await render(<LoginScreen />);
    await fill('cloud.firma.de', 'a@b.de', 'pw');
    await fireEvent.press(screen.getByTestId('login-submit'));
    expect(await screen.findByText(t.errors.notAgentHelper)).toBeTruthy();
    expect(urls.some((u) => u.endsWith('/auth/login'))).toBe(false);
  });

  it('meldet einen nicht erreichbaren Server', async () => {
    handler = () => {
      throw new TypeError('offline');
    };
    await render(<LoginScreen />);
    await fill('localhost:8787', 'a@b.de', 'pw');
    await fireEvent.press(screen.getByTestId('login-submit'));
    expect(await screen.findByText(t.errors.unreachable)).toBeTruthy();
  });

  it('warnt bei unverschlüsseltem http zu einer öffentlichen Adresse', async () => {
    await render(<LoginScreen />);
    await fireEvent.changeText(screen.getByTestId('login-server-url'), 'http://firma.de');
    expect(await screen.findByTestId('login-insecure-warning')).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('login-server-url'), 'http://192.168.1.5:8787');
    await waitFor(() => expect(screen.queryByTestId('login-insecure-warning')).toBeNull());
  });

  it('zeigt den Hinweis „Sitzung abgelaufen“', async () => {
    useSession.setState({ signedOutReason: 'expired' });
    await render(<LoginScreen />);
    expect(screen.getByText(t.sessionExpired)).toBeTruthy();
  });

  it('blendet das Passwort per Umschalter ein und aus', async () => {
    await render(<LoginScreen />);
    expect(screen.getByTestId('login-password').props.secureTextEntry).toBe(true);
    await fireEvent.press(screen.getByTestId('login-password-toggle'));
    expect(screen.getByTestId('login-password').props.secureTextEntry).toBe(false);
  });
});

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

describe('LoginScreen nach abgelaufener Sitzung', () => {
  it('belegt Server und E-Mail des abgelaufenen Servers vor und nennt ihn', async () => {
    const arbeit = account('a', 'https://arbeit.firma.de', { label: 'Arbeit', token: null, expired: true });
    useSession.setState({ signedOutReason: 'expired', accounts: [arbeit], activeId: 'a' });
    await render(<LoginScreen />);
    expect(screen.getByTestId('login-server-url').props.value).toBe('arbeit.firma.de');
    expect(screen.getByTestId('login-username').props.value).toBe('a@firma.de');
    expect(screen.getByText(s.expiredAt('Arbeit'))).toBeTruthy();
    expect(screen.queryByTestId('login-switch')).toBeNull();
    expect(screen.queryByTestId('login-name')).toBeNull();
  });

  it('bietet an, zu einem anderen angemeldeten Server zu wechseln', async () => {
    const switchAccount = jest.fn(async () => {});
    const arbeit = account('a', 'https://arbeit.firma.de', { label: 'Arbeit', token: null, expired: true });
    const privat = account('p', 'https://privat.example', { label: 'Privat' });
    useSession.setState({ signedOutReason: 'expired', accounts: [arbeit, privat], activeId: 'a', switchAccount });
    await render(<LoginScreen />);
    expect(screen.getByText(s.switchTitle)).toBeTruthy();
    expect(screen.queryByTestId('login-switch-a')).toBeNull();
    await fireEvent.press(screen.getByTestId('login-switch-p'));
    expect(switchAccount).toHaveBeenCalledWith('p');
    expect(urls).toHaveLength(0);
  });
});

describe('LoginScreen – nur abgemeldete Server übrig', () => {
  it('listet die Server mit „Neu anmelden“ und belegt das Formular beim Antippen', async () => {
    const arbeit = account('a', 'https://arbeit.firma.de', { label: 'Arbeit', token: null, expired: true });
    const privat = account('p', 'https://privat.example', { label: 'Privat', token: null, expired: true });
    useSession.setState({ accounts: [arbeit, privat], activeId: null });
    await render(<LoginScreen />);
    expect(screen.getByTestId('login-reauth-a')).toBeTruthy();
    expect(screen.getByTestId('login-reauth-p')).toBeTruthy();
    await fireEvent.press(screen.getByTestId('login-reauth-p'));
    expect(screen.getByTestId('login-server-url').props.value).toBe('privat.example');
    expect(screen.getByTestId('login-username').props.value).toBe('p@firma.de');
    expect(screen.getByText(s.expiredAt('Privat'))).toBeTruthy();
    expect(screen.queryByTestId('login-reauth-p')).toBeNull();
    expect(screen.getByTestId('login-reauth-a')).toBeTruthy();
  });

  it('fragt vor dem Wechseln nach, wenn noch Nachrichten warten', async () => {
    const switchAccount = jest.fn(async () => {});
    const arbeit = account('a', 'https://arbeit.firma.de', { label: 'Arbeit', token: null, expired: true });
    const privat = account('p', 'https://privat.example', { label: 'Privat' });
    useSession.setState({ signedOutReason: 'expired', accounts: [arbeit, privat], activeId: 'a', switchAccount });
    useChatStore.getState().reset();
    useChatStore.getState().addPending('', {
      clientId: 'c1',
      kind: 'text',
      text: 'Hallo',
      status: 'failed',
      createdAt: new Date().toISOString(),
    });
    await render(<LoginScreen />);
    await fireEvent.press(screen.getByTestId('login-switch-p'));
    expect(switchAccount).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('switch-unsent-dialog-cancel'));
    expect(switchAccount).not.toHaveBeenCalled();
    await fireEvent.press(screen.getByTestId('login-switch-p'));
    await fireEvent.press(screen.getByTestId('switch-unsent-dialog-confirm'));
    await waitFor(() => expect(switchAccount).toHaveBeenCalledWith('p'));
    useChatStore.getState().reset();
  });
});

describe('AddServerScreen', () => {
  async function signInFirst() {
    await useSession.getState().signIn('https://arbeit.firma.de', 'demo@zorma.test', 'pw');
    expect(useSession.getState().accounts).toHaveLength(1);
    urls = [];
  }

  it('zeigt Namensfeld und Abbrechen, aber nichts vorbelegt', async () => {
    await signInFirst();
    await render(<AddServerScreen />);
    expect(screen.getByTestId('add-server-screen')).toBeTruthy();
    expect(screen.getByTestId('login-name')).toBeTruthy();
    expect(screen.getByTestId('login-server-url').props.value).toBe('');
    expect(screen.getByTestId('login-username').props.value).toBe('');
    await fireEvent.press(screen.getByTestId('login-cancel'));
    expect(mockRouter.back).toHaveBeenCalled();
  });

  it('meldet bei einem weiteren Server an, übernimmt den Namen und kehrt in den Chat zurück', async () => {
    await signInFirst();
    const first = useSession.getState().activeId;
    await render(<AddServerScreen />);
    await fill('privat.example', 'demo@zorma.test', 'pw');
    await fireEvent.changeText(screen.getByTestId('login-name'), '  Privat ');
    await fireEvent.press(screen.getByTestId('login-submit'));
    await waitFor(() => expect(mockRouter.dismissTo).toHaveBeenCalledWith('/chat'));
    const st = useSession.getState();
    expect(urls).toEqual(['https://privat.example/api/app/v1/info', 'https://privat.example/api/app/v1/auth/login']);
    expect(st.accounts).toHaveLength(2);
    expect(st.activeId).not.toBe(first);
    expect(st.status).toBe('signedIn');
    expect(st.baseUrl).toBe('https://privat.example');
    expect(st.accounts.find((a) => a.id === st.activeId)?.label).toBe('Privat');
  });

  it('bleibt bei falschem Passwort offen und lässt das bisherige Konto aktiv', async () => {
    await signInFirst();
    const first = useSession.getState().activeId;
    handler = (url) =>
      url.endsWith('/info') ? { status: 200, body: INFO } : { status: 401, body: { error: 'x', code: 'invalid_credentials' } };
    await render(<AddServerScreen />);
    await fill('privat.example', 'demo@zorma.test', 'falsch');
    await fireEvent.press(screen.getByTestId('login-submit'));
    expect(await screen.findByText(t.errors.invalidCredentials)).toBeTruthy();
    expect(mockRouter.dismissTo).not.toHaveBeenCalled();
    expect(useSession.getState()).toMatchObject({ status: 'signedIn', activeId: first });
  });

  it('ignoriert Adresse und Benutzername aus Parametern (Deep Link) – das Passwort ginge sonst an einen Fremden', async () => {
    await signInFirst();
    mockParams = { baseUrl: 'https://evil.example', username: 'chef@firma.de' };
    await render(<AddServerScreen />);
    expect(screen.getByTestId('login-server-url').props.value).toBe('');
    expect(screen.getByTestId('login-username').props.value).toBe('');
    expect(screen.getByTestId('login-name')).toBeTruthy();
    expect(screen.queryByText(s.reauthTitle)).toBeNull();
  });

  it('belegt nur aus einem abgemeldeten Konto vor – eine fremde oder gültige accountId bleibt wirkungslos', async () => {
    const arbeit = account('a', 'https://arbeit.firma.de', { label: 'Arbeit' });
    useSession.setState({ status: 'signedIn', accounts: [arbeit], activeId: 'a' });
    for (const accountId of ['a', 'unbekannt']) {
      mockParams = { accountId, baseUrl: 'https://evil.example' };
      const view = await render(<AddServerScreen />);
      expect(screen.getByTestId('login-server-url').props.value).toBe('');
      expect(screen.getByTestId('login-name')).toBeTruthy();
      await view.unmount();
    }
  });

  it('meldet einen abgemeldeten Server neu an – ohne Namensfeld, mit Hinweis', async () => {
    const arbeit = account('a', 'https://arbeit.firma.de', { label: 'Arbeit', token: null, expired: true });
    const privat = account('p', 'https://privat.example', { label: 'Privat' });
    useSession.setState({ status: 'signedIn', accounts: [arbeit, privat], activeId: 'p' });
    mockParams = { accountId: 'a' };
    await render(<AddServerScreen />);
    expect(screen.getByText(s.reauthTitle)).toBeTruthy();
    expect(screen.getByText(s.expiredAt('Arbeit'))).toBeTruthy();
    expect(screen.queryByTestId('login-name')).toBeNull();
    expect(screen.queryByTestId('login-demo')).toBeNull();
    expect(screen.getByTestId('login-server-url').props.value).toBe('arbeit.firma.de');
    expect(screen.getByTestId('login-server-url').props.editable).toBe(false);
    expect(screen.getByTestId('login-username').props.value).toBe('a@firma.de');
  });

  it('beim Neu-Anmelden mit anderem Benutzernamen erscheint das Namensfeld (neues Konto)', async () => {
    const arbeit = account('a', 'https://arbeit.firma.de', { label: 'Arbeit', token: null, expired: true });
    const privat = account('p', 'https://privat.example', { label: 'Privat' });
    useSession.setState({ status: 'signedIn', accounts: [arbeit, privat], activeId: 'p' });
    mockParams = { accountId: 'a' };
    await render(<AddServerScreen />);
    expect(screen.queryByTestId('login-name')).toBeNull();
    await fireEvent.changeText(screen.getByTestId('login-username'), 'anna@firma.de');
    expect(screen.getByTestId('login-name')).toBeTruthy();
    await fireEvent.changeText(screen.getByTestId('login-username'), 'A@Firma.de');
    expect(screen.queryByTestId('login-name')).toBeNull();
  });

  it('bietet die Demo nur an, solange es kein Demo-Konto gibt', async () => {
    await signInFirst();
    const first = await render(<AddServerScreen />);
    await fireEvent.press(screen.getByTestId('login-demo'));
    await waitFor(() => expect(mockRouter.dismissTo).toHaveBeenCalledWith('/chat'));
    expect(useSession.getState().baseUrl).toBe('demo://agenthelper');
    expect(useSession.getState().accounts).toHaveLength(2);

    await first.unmount();
    await render(<AddServerScreen />);
    expect(screen.queryByTestId('login-demo')).toBeNull();
  });

  it('sperrt das Hinzufügen, wenn schon die Höchstzahl an Servern angemeldet ist', async () => {
    const many = Array.from({ length: MAX_ACCOUNTS }, (_, i) => account(`s${i}`, `https://s${i}.firma.de`));
    useSession.setState({ status: 'signedIn', accounts: many, activeId: 's0' });
    await render(<AddServerScreen />);
    expect(screen.getByText(s.limitReached(MAX_ACCOUNTS))).toBeTruthy();
    await fill('neu.firma.de', 'a@b.de', 'pw');
    await fireEvent.press(screen.getByTestId('login-submit'));
    expect(urls).toHaveLength(0);
  });
});
