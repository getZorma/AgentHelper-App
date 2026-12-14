import { expect, test } from './fixtures';
import { login, sendText, tid } from './helpers';

test.describe('Agentenwahl', () => {
  test.beforeEach(async ({ page }) => {
    await login(page);
  });

  test('Agent über die Auswahl wechseln', async ({ page }) => {
    await expect(tid(page, 'chat-agent-button')).toContainText('Assistent');
    await tid(page, 'chat-agent-button').click();
    await expect(page.getByText('Mit wem möchtest du sprechen?')).toBeVisible();
    await page.getByText('IT-Support').first().click();
    await expect(tid(page, 'chat-agent-button')).toContainText('IT-Support', { timeout: 15_000 });
    // Antworten kommen danach vom neuen Agenten.
    await sendText(page, 'Hallo zusammen');
    await expect(page.getByText(/Ich bin\s+IT-Support/).first()).toBeVisible({ timeout: 20_000 });
  });

  test('Agent per Chat-Befehl wechseln aktualisiert die Kopfzeile', async ({ page }) => {
    await sendText(page, '/agent it-support');
    await expect(page.getByText(/ab jetzt antwortet/i).first()).toBeVisible({ timeout: 20_000 });
    await expect(tid(page, 'chat-agent-button')).toContainText('IT-Support', { timeout: 15_000 });
  });

  test('Zurück zum Standard-Agenten', async ({ page }) => {
    await sendText(page, '/agent it-support');
    await expect(tid(page, 'chat-agent-button')).toContainText('IT-Support', { timeout: 20_000 });
    await tid(page, 'chat-agent-button').click();
    await page.getByText('Standard-Agent').first().click();
    await expect(tid(page, 'chat-agent-button')).toContainText('Assistent', { timeout: 15_000 });
  });
});

test.describe('Einstellungen', () => {
  test('öffnen, Vorlesen-Einstellung sichtbar, zurück in den Chat', async ({ page }) => {
    await login(page);
    await tid(page, 'settings-button').click();
    await expect(tid(page, 'settings-autoplay')).toBeVisible();
    await expect(tid(page, 'settings-logout')).toBeVisible();
    await expect(page.getByText('demo@zorma.test').first()).toBeVisible();
    await page.goBack();
    await expect(tid(page, 'chat-input')).toBeVisible();
  });

  test('Abmelden führt zum Login; erneute Anmeldung klappt', async ({ page }) => {
    await login(page);
    await tid(page, 'settings-button').click();
    await tid(page, 'settings-logout').click();
    await expect(tid(page, 'login-submit')).toBeVisible({ timeout: 15_000 });
    await expect(tid(page, 'chat-input')).toHaveCount(0);
    await tid(page, 'login-password').fill('demo-passwort');
    if ((await tid(page, 'login-username').inputValue()) === '') await tid(page, 'login-username').fill('demo@zorma.test');
    if ((await tid(page, 'login-server-url').inputValue()) === '') await tid(page, 'login-server-url').fill(`http://127.0.0.1:${process.env.E2E_MOCK_PORT ?? 8794}`);
    await tid(page, 'login-submit').click();
    await expect(tid(page, 'chat-input')).toBeVisible({ timeout: 20_000 });
  });
});
