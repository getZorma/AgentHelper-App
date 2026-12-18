import { expect, test } from './fixtures';
import { acceptAiNotice, sendText, tid } from './helpers';

const approve = (page: import('@playwright/test').Page) => page.locator('[data-testid^="confirmation-approve-"]');

/** Demo-Modus: ohne Server, alles im Gerät (App-Prüfung durch Apple/Google). */
test.describe('Demo-Modus', () => {
  test.beforeEach(async ({ page }) => {
    // Kein Aufruf darf das Gerät verlassen.
    await page.route(/\/api\/app\//, (route) => route.abort());
    await page.goto('/');
    await tid(page, 'login-demo').click();
    await expect(tid(page, 'chat-input')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(/Im Demo-Modus bleibt alles auf deinem Gerät/)).toBeVisible();
    await acceptAiNotice(page);
  });

  test('Chat mit Beispielantwort, Hinweisleiste, Vorlesen', async ({ page }) => {
    await expect(tid(page, 'chat-demo-banner')).toBeVisible();
    await sendText(page, 'Wie beantrage ich Urlaub?');
    await expect(page.getByText(/12 Urlaubstage/).first()).toBeVisible({ timeout: 15_000 });
    await expect(page.getByText('Urlaubsregelung 2026').first()).toBeVisible();
    const speak = page.locator('[data-testid^="message-speak-"]').first();
    await speak.click();
    // Mitgelieferte Sprachdatei: spielt ohne Server (Knopf wird zu „Vorlesen stoppen“).
    await expect(speak).toHaveAttribute('aria-label', 'Vorlesen stoppen', { timeout: 10_000 });
  });

  test('IT-Support: eigener Chat und Bestätigung', async ({ page }) => {
    await tid(page, 'chat-agent-button').click();
    await tid(page, 'agent-option-it-support').click();
    await sendText(page, 'Starte den Server app-01 neu');
    await expect(approve(page)).toHaveCount(1, { timeout: 15_000 });
    await approve(page).click();
    await expect(page.getByText(/wurde neu gestartet/).first()).toBeVisible({ timeout: 15_000 });
  });

  test('Demo beenden führt zurück zum Login', async ({ page }) => {
    await tid(page, 'chat-demo-banner').click();
    await expect(tid(page, 'settings-server')).toContainText('Demo-Modus');
    await tid(page, 'settings-logout').click();
    await tid(page, 'settings-logout-dialog-confirm').click();
    await expect(tid(page, 'login-submit')).toBeVisible({ timeout: 15_000 });
  });
});
