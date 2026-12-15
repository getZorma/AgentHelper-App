import { expect, test } from './fixtures';
import { DEMO, MOCK_PORT, MOCK_URL, fillLogin, login, logout, tid } from './helpers';

test.describe('Anmeldung', () => {
  test('falsches Passwort zeigt einen Fehler und bleibt auf dem Login', async ({ page }) => {
    await fillLogin(page, { password: 'falsch-falsch' });
    await tid(page, 'login-submit').click();
    await expect(tid(page, 'login-error')).toBeVisible();
    await expect(tid(page, 'login-error')).not.toBeEmpty();
    await expect(tid(page, 'chat-input')).toHaveCount(0);
    await expect(tid(page, 'login-submit')).toBeVisible();
  });

  test('unbekannte Adresse zeigt einen Fehler statt zu hängen', async ({ page }) => {
    await fillLogin(page, { url: 'http://127.0.0.1:9' });
    await tid(page, 'login-submit').click();
    await expect(tid(page, 'login-error')).toBeVisible({ timeout: 30_000 });
  });

  test('korrekte Anmeldung führt in den Chat', async ({ page }) => {
    await login(page);
    await expect(tid(page, 'chat-list')).toBeVisible();
    // Ohne Text steht rechts das Mikrofon, der Senden-Knopf erscheint erst mit Text.
    await expect(tid(page, 'chat-mic')).toBeVisible();
    await expect(tid(page, 'settings-button')).toBeVisible();
  });

  test('Server-Adresse ohne Schema: erst https://, im lokalen Netz danach http://', async ({ page }) => {
    const requested: string[] = [];
    page.on('request', (r) => requested.push(r.url()));
    await fillLogin(page, { url: `127.0.0.1:${MOCK_PORT}` });
    await tid(page, 'login-submit').click();
    // Der Mock spricht nur HTTP: https:// schlägt fehl, für lokale Adressen probiert die App danach http://.
    await expect(tid(page, 'chat-input')).toBeVisible({ timeout: 30_000 });
    const https = requested.findIndex((u) => u.startsWith(`https://127.0.0.1:${MOCK_PORT}/api/app/v1/`));
    const http = requested.findIndex((u) => u.startsWith(`http://127.0.0.1:${MOCK_PORT}/api/app/v1/`));
    expect(https).toBeGreaterThanOrEqual(0);
    expect(http).toBeGreaterThan(https);
  });

  test('Adresse mit Schrägstrich und mitkopiertem /api/app/v1 funktioniert', async ({ page }) => {
    await login(page, { url: `${MOCK_URL}/api/app/v1/` });
    await expect(tid(page, 'chat-input')).toBeVisible();
  });

  test('Benutzername wird getrimmt und Groß-/Kleinschreibung ignoriert', async ({ page }) => {
    await login(page, { username: `  ${DEMO.username.toUpperCase()} ` });
    await expect(tid(page, 'chat-input')).toBeVisible();
  });

  test('Sitzung bleibt nach Neuladen erhalten, Abmelden führt zum Login', async ({ page }) => {
    await login(page);
    await page.reload();
    await expect(tid(page, 'chat-input')).toBeVisible({ timeout: 20_000 });

    await logout(page);

    // Nach Neuladen bleibt man abgemeldet.
    await page.reload();
    await expect(tid(page, 'login-submit')).toBeVisible();
    await expect(tid(page, 'chat-input')).toHaveCount(0);
  });

  test('ungültiges Token (401) meldet ab und zeigt den Login', async ({ page }) => {
    await login(page);
    await page.route('**/api/app/v1/messages**', (r) =>
      r.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ error: 'Sitzung abgelaufen.', code: 'unauthorized' }) }),
    );
    await page.route('**/api/app/v1/me', (r) =>
      r.fulfill({ status: 401, contentType: 'application/json', body: JSON.stringify({ error: 'Sitzung abgelaufen.', code: 'unauthorized' }) }),
    );
    await page.reload();
    await expect(tid(page, 'login-submit')).toBeVisible({ timeout: 20_000 });
  });
});
