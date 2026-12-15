import { expect, test } from './fixtures';
import { login, sendText, tid } from './helpers';

const approve = (page: import('@playwright/test').Page) => page.locator('[data-testid^="confirmation-approve-"]');
const deny = (page: import('@playwright/test').Page) => page.locator('[data-testid^="confirmation-deny-"]');

test.describe('Bestätigungen', () => {
  test.beforeEach(async ({ page }) => {
    await login(page);
    await sendText(page, 'Bitte lösche das Archiv');
    await expect(approve(page)).toHaveCount(1, { timeout: 20_000 });
  });

  test('Anfrage zeigt Zusammenfassung (nur einmal, in der Karte) und beide Knöpfe', async ({ page }) => {
    await expect(page.getByText('Daten löschen?').first()).toBeVisible();
    await expect(page.getByText('Daten löschen?')).toHaveCount(1);
    await expect(approve(page)).toContainText('Ausführen');
    await expect(deny(page)).toContainText('Abbrechen');
  });

  test('Annehmen führt die Aktion aus', async ({ page }) => {
    await approve(page).click();
    await expect(approve(page)).toHaveCount(0, { timeout: 15_000 });
    await expect(deny(page)).toHaveCount(0);
    await expect(page.getByText(/die Daten gelöscht/i).first()).toBeVisible({ timeout: 15_000 });
  });

  test('Ablehnen bricht ab', async ({ page }) => {
    await deny(page).click();
    await expect(approve(page)).toHaveCount(0, { timeout: 15_000 });
    await expect(page.getByText(/abgebrochen|nicht ausgeführt|verworfen/i).first()).toBeVisible({ timeout: 15_000 });
  });

  test('Entscheidung bleibt nach Neuladen erhalten (keine offene Anfrage mehr)', async ({ page }) => {
    await approve(page).click();
    await expect(approve(page)).toHaveCount(0, { timeout: 15_000 });
    await page.reload();
    await expect(tid(page, 'chat-input')).toBeVisible({ timeout: 20_000 });
    await expect(approve(page)).toHaveCount(0);
  });
});
