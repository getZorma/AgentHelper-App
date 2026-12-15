import { expect, test } from './fixtures';
import { acceptAiNotice, login, logout, sendText, tid, unique } from './helpers';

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

  test('Chat-Befehl /agent wechselt nicht, sondern verweist auf die Agentenwahl', async ({ page }) => {
    await sendText(page, '/agent it-support');
    await expect(page.getByText(/Hier schreibst du immer mit Assistent/).first()).toBeVisible({ timeout: 20_000 });
    await expect(tid(page, 'chat-agent-button')).toContainText('Assistent');
    await expect(tid(page, 'chat-agent-button')).not.toContainText('IT-Support');
  });

  test('jeder Agent hat seinen eigenen Chat', async ({ page }) => {
    const text = unique('Nur für den Assistenten');
    await sendText(page, text);
    await expect(page.getByText(text).first()).toBeVisible({ timeout: 20_000 });

    await tid(page, 'chat-agent-button').click();
    await expect(tid(page, 'agent-preview-assistent')).toBeVisible();
    await tid(page, 'agent-option-it-support').click();
    await expect(tid(page, 'chat-agent-button')).toContainText('IT-Support', { timeout: 15_000 });
    await expect(tid(page, 'chat-input')).toBeVisible();
    await expect(page.getByText(text)).toHaveCount(0);

    await tid(page, 'chat-agent-button').click();
    await tid(page, 'agent-option-assistent').click();
    await expect(tid(page, 'chat-agent-button')).toContainText('Assistent', { timeout: 15_000 });
    await expect(page.getByText(text).first()).toBeVisible({ timeout: 15_000 });
  });

  test('neue Antwort in einem anderen Chat wird markiert', async ({ page, mock }) => {
    // Erst pushen, wenn das Profil geladen ist: Der (leere) IT-Support-Chat ist dann bekannt, die Erinnerung neu.
    await tid(page, 'chat-agent-button').click();
    await expect(tid(page, 'agent-option-it-support')).toBeVisible();
    const text = unique('🔔 Erinnerung vom IT-Support');
    await mock.push(text, 'it-support');
    // Auswahl schließen; beim nächsten Öffnen lädt sie das Profil neu
    await page.getByRole('button', { name: 'Schließen' }).first().click();
    await expect(tid(page, 'agent-option-it-support')).toHaveCount(0);
    await tid(page, 'chat-agent-button').click();
    await expect(tid(page, 'agent-unread-it-support')).toBeVisible({ timeout: 20_000 });
    await tid(page, 'agent-option-it-support').click();
    await expect(page.getByText(text).first()).toBeVisible({ timeout: 20_000 });
    await tid(page, 'chat-agent-button').click();
    await expect(tid(page, 'agent-option-it-support')).toBeVisible();
    await expect(tid(page, 'agent-unread-it-support')).toHaveCount(0);
  });

  test('Zurück zum Standard-Agenten', async ({ page }) => {
    await tid(page, 'chat-agent-button').click();
    await tid(page, 'agent-option-it-support').click();
    await expect(tid(page, 'chat-agent-button')).toContainText('IT-Support', { timeout: 15_000 });
    await tid(page, 'chat-agent-button').click();
    await tid(page, 'agent-option-default').click();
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

  test('direkt aufgerufene Einstellungen bleiben nach dem Neuladen offen', async ({ page }) => {
    await login(page);
    await tid(page, 'settings-button').click();
    await expect(tid(page, 'settings-logout')).toBeVisible();
    await page.reload();
    await expect(tid(page, 'settings-logout')).toBeVisible({ timeout: 20_000 });
    expect(page.url()).toMatch(/\/settings$/);
    await page.goto('/record');
    await expect(tid(page, 'recorder-start')).toBeVisible({ timeout: 20_000 });
  });

  test('KI-Hinweis: einmal nach dem Login, danach nur noch in den Einstellungen', async ({ page }) => {
    await login(page, { keepAiNotice: true });
    await acceptAiNotice(page);
    await page.reload();
    await expect(tid(page, 'chat-input')).toBeVisible({ timeout: 20_000 });
    await page.waitForTimeout(1000);
    await expect(tid(page, 'ai-notice')).toHaveCount(0);
    await tid(page, 'settings-button').click();
    await tid(page, 'settings-ai-notice').click();
    await expect(tid(page, 'ai-notice')).toContainText('Deine Daten und die KI');
    await tid(page, 'ai-notice-accept').click();
    await expect(tid(page, 'ai-notice')).toHaveCount(0);
  });

  test('Abmelden führt zum Login; erneute Anmeldung klappt', async ({ page }) => {
    await login(page);
    await logout(page);
    await expect(tid(page, 'chat-input')).toHaveCount(0);
    await tid(page, 'login-password').fill('demo-passwort');
    if ((await tid(page, 'login-username').inputValue()) === '') await tid(page, 'login-username').fill('demo@zorma.test');
    if ((await tid(page, 'login-server-url').inputValue()) === '') await tid(page, 'login-server-url').fill(`http://127.0.0.1:${process.env.E2E_MOCK_PORT ?? 8794}`);
    await tid(page, 'login-submit').click();
    await expect(tid(page, 'chat-input')).toBeVisible({ timeout: 20_000 });
  });
});
