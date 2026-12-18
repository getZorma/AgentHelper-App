import { fireEvent, render, screen, waitFor } from '@testing-library/react-native';
import React from 'react';

import { de } from '@/i18n/de';
import { getApi, useSession } from '@/state/session';

import LoginScreen from '../login';

const t = de.login;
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
  useSession.setState({ status: 'signedOut', baseUrl: null, user: null, token: null, signedOutReason: null });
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
