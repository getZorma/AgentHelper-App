import { test as base, expect } from '@playwright/test';
import { MOCK_URL } from './helpers';

/** Setzt den Mock-Server vor jedem Test zurück (Verlauf, Sitzungen, Rate-Limits). */
export const test = base.extend<{ mock: { push(text: string, agent?: string): Promise<void> } }>({
  mock: async ({ request }, use) => {
    const r = await request.post(`${MOCK_URL}/__mock/reset`);
    expect(r.ok(), 'Mock-Server /__mock/reset').toBeTruthy();
    await use({
      async push(text: string, agent?: string) {
        const p = await request.post(`${MOCK_URL}/__mock/push`, { data: { text, agent } });
        expect(p.ok()).toBeTruthy();
      },
    });
  },
  page: async ({ page, mock }, use) => {
    void mock; // erzwingt Reset vor jedem Test
    await use(page);
  },
});

export { expect };
