import { expect, type Page, type Locator } from '@playwright/test';

export const MOCK_PORT = Number(process.env.E2E_MOCK_PORT ?? 8794);
export const MOCK_URL = `http://127.0.0.1:${MOCK_PORT}`;
export const API = `${MOCK_URL}/api/app/v1`;

export const DEMO = { username: 'demo@zorma.test', password: 'demo-passwort' };

/** Eindeutiger Text, damit Tests sich trotz geteiltem Mock-Verlauf nicht gegenseitig stören. */
export function unique(prefix: string): string {
  return `${prefix} ${Date.now().toString(36)}${Math.random().toString(36).slice(2, 5)}`;
}

export const tid = (page: Page, id: string): Locator => page.getByTestId(id);

/** Meldet über die Login-Maske an. Rückgabe, sobald der Chat sichtbar ist (bei Erfolg). */
export async function fillLogin(
  page: Page,
  o: { url?: string; username?: string; password?: string } = {},
) {
  await page.goto('/');
  await expect(tid(page, 'login-submit')).toBeVisible();
  await tid(page, 'login-server-url').fill(o.url ?? MOCK_URL);
  await tid(page, 'login-username').fill(o.username ?? DEMO.username);
  await tid(page, 'login-password').fill(o.password ?? DEMO.password);
}

export async function login(page: Page, o: Parameters<typeof fillLogin>[1] = {}) {
  await fillLogin(page, o);
  await tid(page, 'login-submit').click();
  await expect(tid(page, 'chat-input')).toBeVisible({ timeout: 20_000 });
}

/** Schreibt eine Nachricht und sendet sie über den Senden-Knopf. */
export async function sendText(page: Page, text: string) {
  await tid(page, 'chat-input').fill(text);
  await tid(page, 'chat-send').click();
}

/** Sichtbare Nachrichtenblasen (testID message-<id>). */
export const messages = (page: Page): Locator => page.locator('[data-testid^="message-"]:not([data-testid^="message-speak-"])');

/** Liest alle Server-Nachrichten direkt über die API (zur Prüfung des Serverzustands). */
export async function apiToken(page: Page): Promise<string> {
  const r = await page.request.post(`${API}/auth/login`, {
    data: { ...DEMO, deviceName: 'e2e', platform: 'web' },
  });
  expect(r.ok()).toBeTruthy();
  return (await r.json()).token;
}
