import { expect, test } from './fixtures';
import { MOCK_URL, login, tid } from './helpers';

/** `GET /info` mit anderer Server-Version beantworten (alles andere wie beim Mock). */
async function serverVersion(page: import('@playwright/test').Page, version: string) {
  await page.route(`${MOCK_URL}/api/app/v1/info`, async (route) => {
    const res = await route.fetch();
    const body = await res.json();
    await route.fulfill({ response: res, json: { ...body, serverVersion: version } });
  });
}

test.describe('Server-Version', () => {
  test('zu alter Server: Login zeigt, dass er aktualisiert werden muss', async ({ page }) => {
    await serverVersion(page, '0.11.0');
    await page.goto('/');
    await tid(page, 'login-server-url').fill(MOCK_URL);
    await tid(page, 'login-username').fill('demo@zorma.test');
    await tid(page, 'login-password').fill('demo-passwort');
    await tid(page, 'login-submit').click();
    await expect(tid(page, 'login-error')).toContainText('zu alt');
    await expect(tid(page, 'chat-input')).toHaveCount(0);
  });

  test('angemeldet, Server wird als zu alt erkannt: App gesperrt, nach Update wieder frei', async ({ page }) => {
    await login(page);
    await serverVersion(page, '0.11.0');
    await page.reload();
    await expect(tid(page, 'server-outdated')).toBeVisible();
    await expect(tid(page, 'server-outdated')).toContainText('0.11.0');

    await page.unroute(`${MOCK_URL}/api/app/v1/info`);
    await tid(page, 'server-outdated-recheck').click();
    await expect(tid(page, 'server-outdated')).toHaveCount(0);
    await expect(tid(page, 'chat-input')).toBeVisible();
  });

  test('gesperrt: Abmelden führt zum Login', async ({ page }) => {
    await login(page);
    await serverVersion(page, '0.10.1');
    await page.reload();
    await tid(page, 'server-outdated-logout').click();
    await expect(tid(page, 'login-submit')).toBeVisible({ timeout: 15_000 });
    await expect(tid(page, 'server-outdated')).toHaveCount(0);
  });
});
