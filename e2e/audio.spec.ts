import { expect, test } from './fixtures';
import { login, tid } from './helpers';

// Chromium läuft mit --use-fake-device-for-media-stream / --use-fake-ui-for-media-stream (siehe playwright.config.ts).
test.describe('Audio (Browser)', () => {
  test('Diktat: Mikro-Knopf → Aufnahme → Transkript im Eingabefeld', async ({ page }) => {
    await login(page);
    await tid(page, 'chat-mic').click(); // Start
    await page.waitForTimeout(1500);
    await tid(page, 'chat-mic').click(); // Stopp → /transcribe
    await expect(tid(page, 'chat-input')).toHaveValue(/Das ist eine Testaufnahme\./, { timeout: 20_000 });
  });

  test('Lange Aufnahme: Aufnahme-Screen öffnen, aufnehmen, abbrechen', async ({ page }) => {
    await login(page);
    await tid(page, 'chat-record').click();
    await expect(tid(page, 'recorder-start')).toBeVisible({ timeout: 10_000 });
    await tid(page, 'recorder-start').click();
    await page.waitForTimeout(1500);
    await tid(page, 'recorder-stop').click();
    await expect(tid(page, 'recorder-send')).toBeVisible({ timeout: 10_000 });
    await expect(tid(page, 'recorder-note')).toBeVisible();
    // Verwerfen fragt nach; danach steht wieder „Aufnahme starten“ da, Schließen führt in den Chat.
    await tid(page, 'recorder-cancel').click();
    await tid(page, 'recorder-discard-confirm').click();
    await expect(tid(page, 'recorder-start')).toBeVisible({ timeout: 10_000 });
    await tid(page, 'recorder-close').click();
    await expect(tid(page, 'chat-input')).toBeVisible({ timeout: 10_000 });
  });

  test('Lange Aufnahme mit Notiz senden: Notiz und Antwort erscheinen im Chat', async ({ page }) => {
    await login(page);
    await tid(page, 'chat-record').click();
    await tid(page, 'recorder-start').click();
    await page.waitForTimeout(1500);
    await tid(page, 'recorder-stop').click();
    // Die Notiz gibt es erst nach dem Stoppen, zusammen mit dem Vorhören.
    await tid(page, 'recorder-note').fill('Fass das bitte zusammen');
    await tid(page, 'recorder-send').click();
    await expect(tid(page, 'chat-input')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(/Fass das bitte zusammen|Das ist eine Testaufnahme/).first()).toBeVisible({ timeout: 20_000 });
  });
});
