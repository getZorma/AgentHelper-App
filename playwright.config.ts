import { defineConfig, devices } from '@playwright/test';

/** Ports und Verzeichnisse – für lokale Läufe und CI identisch, per Umgebung überschreibbar. */
export const MOCK_PORT = Number(process.env.E2E_MOCK_PORT ?? 8794);
export const WEB_PORT = Number(process.env.E2E_WEB_PORT ?? 8095);
const webDir = process.env.E2E_WEB_DIR ?? '/tmp/ah-web-e2e';

export default defineConfig({
  testDir: './e2e',
  outputDir: './e2e/.results',
  // Der Mock-Server hält Zustand (Verlauf, Sitzung) – Tests nutzen je Test frische Nutzerdaten über /__reset,
  // laufen aber der Einfachheit halber seriell.
  fullyParallel: false,
  workers: 1,
  retries: process.env.CI ? 1 : 0,
  timeout: 60_000,
  expect: { timeout: 10_000 },
  reporter: process.env.CI
    ? [['list'], ['html', { open: 'never', outputFolder: 'e2e/.report' }]]
    : [['list']],
  use: {
    baseURL: `http://127.0.0.1:${WEB_PORT}`,
    // React Native Web setzt testID als data-testid.
    testIdAttribute: 'data-testid',
    locale: 'de-DE',
    viewport: { width: 420, height: 860 },
    trace: 'retain-on-failure',
    screenshot: 'only-on-failure',
    video: 'retain-on-failure',
  },
  projects: [
    {
      name: 'chromium',
      use: {
        ...devices['Desktop Chrome'],
        viewport: { width: 420, height: 860 },
        permissions: ['microphone'],
        launchOptions: {
          args: [
            '--use-fake-ui-for-media-stream',
            '--use-fake-device-for-media-stream',
            '--autoplay-policy=no-user-gesture-required',
          ],
        },
      },
    },
  ],
  webServer: [
    {
      command: 'node tools/mock-server.ts',
      env: {
        PORT: String(MOCK_PORT),
        MOCK_DELAY_MS: process.env.E2E_MOCK_DELAY_MS ?? '150',
        // Proaktive Nachrichten löst der Test selbst über POST /__mock/push aus (kein Hintergrundrauschen).
        MOCK_PUSH_SECONDS: '0',
      },
      url: `http://127.0.0.1:${MOCK_PORT}/__mock/health`,
      reuseExistingServer: !process.env.CI,
      timeout: 30_000,
      stdout: 'pipe',
    },
    {
      command: `node scripts/e2e/serve-web.mjs ${webDir} ${WEB_PORT}`,
      url: `http://127.0.0.1:${WEB_PORT}/`,
      reuseExistingServer: !process.env.CI,
      timeout: 30_000,
    },
  ],
});
