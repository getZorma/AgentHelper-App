import { expect, test } from './fixtures';
import { login, messages, sendText, tid, unique } from './helpers';

test.describe('Chat', () => {
  test.beforeEach(async ({ page }) => {
    await login(page);
  });

  test('Nachricht senden und Antwort sehen', async ({ page }) => {
    await sendText(page, 'Hallo, wer bist du?');
    await expect(tid(page, 'chat-input')).toHaveValue('');
    await expect(page.getByText('Hallo, wer bist du?').first()).toBeVisible();
    await expect(page.getByText(/Ich bin\s+Assistent/).first()).toBeVisible({ timeout: 20_000 });
  });

  test('Senden-Knopf ist bei leerem Eingabefeld nicht aktiv', async ({ page }) => {
    await expect(tid(page, 'chat-send')).toBeDisabled();
    await tid(page, 'chat-input').fill('x');
    await expect(tid(page, 'chat-send')).toBeEnabled();
  });

  test('Antwort mit Quellen zeigt Quellenliste (Stichwort vpn)', async ({ page }) => {
    await sendText(page, unique('Wie komme ich ins VPN?'));
    await expect(page.getByText('Quellen').first()).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText('VPN-Anleitung').first()).toBeVisible();
  });

  test('Markdown wird dargestellt (kein Roh-Markdown sichtbar)', async ({ page }) => {
    await sendText(page, 'Quelle zum VPN bitte');
    await expect(page.getByText('Lade den Client aus dem Software-Portal.')).toBeVisible({ timeout: 20_000 });
    const all = (await messages(page).allInnerTexts()).join('\n');
    expect(all).not.toContain('**');
    expect(all).not.toMatch(/^\d+\.\s*\n?Lade/m); // Liste ist gerendert, kein roher "1. "-Text in einer Zeile mit Markup
    // Fettdruck ist ein eigenes Element mit Text „VPN“.
    await expect(page.locator('strong, b, [style*="font-weight: 700"], [style*="font-weight: bold"]').filter({ hasText: /^VPN$/ }).first()).toBeAttached();
  });

  test('Befehl /agents listet die Agenten', async ({ page }) => {
    await sendText(page, '/agents');
    await expect(page.getByText('Diese Agenten kannst du nutzen').first()).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText('IT-Support').first()).toBeVisible();
  });

  test('Serverfehler beim Senden: „Nicht gesendet“, danach erneut senden', async ({ page }) => {
    await sendText(page, 'Das ist ein fehler');
    await expect(page.getByText('Nicht gesendet')).toBeVisible({ timeout: 15_000 });
    await page.getByText('Verwerfen').click();
    await expect(page.getByText('Nicht gesendet')).toHaveCount(0);
  });

  test('Netzwerkfehler beim Senden lässt sich per „Erneut senden“ beheben', async ({ page }) => {
    const text = unique('Retry');
    let fail = true;
    await page.route('**/api/app/v1/messages', (route) => {
      if (route.request().method() === 'POST' && fail) {
        fail = false;
        return route.abort('connectionrefused');
      }
      return route.continue();
    });
    await sendText(page, text);
    await expect(page.getByText('Nicht gesendet')).toBeVisible({ timeout: 15_000 });
    await page.getByText('Erneut senden').click();
    await expect(page.getByText('Nicht gesendet')).toHaveCount(0, { timeout: 20_000 });
    await expect(page.getByText(text).first()).toBeVisible();
  });

  test('ältere Nachrichten werden beim Hochscrollen nachgeladen', async ({ page }) => {
    const olderRequests: string[] = [];
    page.on('request', (r) => {
      if (r.url().includes('/messages') && r.url().includes('before=')) olderRequests.push(r.url());
    });
    await page.reload();
    await expect(tid(page, 'chat-list')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText('Anfang der Unterhaltung')).toHaveCount(0);
    const list = tid(page, 'chat-list');
    await expect(async () => {
      await list.hover();
      await page.mouse.wheel(0, -6000);
      await expect(page.getByText('Anfang der Unterhaltung')).toBeVisible({ timeout: 1500 });
    }).toPass({ timeout: 45_000 });
    expect(olderRequests.length).toBeGreaterThan(0);
  });

  test('proaktive Nachricht kommt per Polling an', async ({ page, mock }) => {
    const text = unique('🔔 Proaktiv');
    await mock.push(text);
    await expect(page.getByText(text)).toBeVisible({ timeout: 45_000 });
  });

  test('Erinnerung („erinner…“) trifft nach einigen Sekunden von selbst ein', async ({ page }) => {
    await sendText(page, 'Bitte erinnere mich gleich');
    await expect(page.getByText('Alles klar, ich erinnere dich gleich noch einmal daran.')).toBeVisible({ timeout: 20_000 });
    await expect(page.getByText(/Erinnerung:/)).toBeVisible({ timeout: 45_000 });
  });
});
