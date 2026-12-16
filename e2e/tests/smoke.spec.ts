import { test, expect } from '@playwright/test';

const FIXTURE_EVENTS = [
  'Summer Music Festival',
  'Festival Rush Live',
  'Concert complet',
  'Last Minute Show',
  'Boundary Festival',
];

test.describe('Smoke — page d’accueil', () => {
  test('affiche Festival Rush et la liste des événements de référence', async ({ page }) => {
    await page.goto('/');

    await expect(page.getByText('Festival Rush', { exact: false }).first()).toBeVisible();

    for (const name of FIXTURE_EVENTS) {
      await expect(page.getByText(name, { exact: true }).first()).toBeVisible();
    }
  });
});
