import { defineConfig, devices } from '@playwright/test';

// L'application doit être démarrée au préalable :
//   docker compose up --build -d && docker compose exec -T backend npm run db:reset
export default defineConfig({
  fullyParallel: false,
  forbidOnly: !!process.env.CI,
  retries: process.env.CI ? 1 : 0,
  reporter: [['list'], ['html', { outputFolder: '../playwright-report', open: 'never' }]],
  outputDir: '../test-results',
  use: {
    baseURL: process.env.APP_URL || 'http://localhost:8080',
    trace: 'on-first-retry',
    screenshot: 'only-on-failure',
  },
  projects: [
    // npm run test:e2e  → parcours fonctionnels ; npm run test:a11y → axe-core + clavier.
    { name: 'chromium', testDir: './tests', use: { ...devices['Desktop Chrome'] } },
    { name: 'a11y', testDir: './accessibility', use: { ...devices['Desktop Chrome'] } },
  ],
});
