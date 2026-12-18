import AxeBuilder from '@axe-core/playwright';
import { test, expect, type Page } from '@playwright/test';

// Mission 9 — contrôles automatisés d'accessibilité (axe-core, WCAG 2.1 A/AA) et navigation clavier.
// Application démarrée au préalable (docker compose) ; customerId unique par test.

const WCAG_TAGS = ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa'];

async function expectNoAxeViolations(page: Page, context: string): Promise<void> {
  const results = await new AxeBuilder({ page }).withTags(WCAG_TAGS).analyze();
  const summary = results.violations.map((v) => `${v.id} (${v.impact}) × ${v.nodes.length} : ${v.help}`);
  expect(summary, `violations axe sur ${context}`).toEqual([]);
}

function uniqueCustomerId(tag: string): string {
  return `a11y-${tag}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
}

async function useCustomer(page: Page, customerId: string): Promise<void> {
  await page.goto('/');
  await page.locator('#customer-id').fill(customerId);
  await page.getByRole('button', { name: 'OK', exact: true }).click();
}

test.describe('axe-core — pages principales (desktop)', () => {
  test('accueil : liste des événements', async ({ page }) => {
    await page.goto('/');
    await expect(page.getByTestId('event-card')).toHaveCount(5);
    await expectNoAxeViolations(page, 'accueil');
  });

  test('détail : formulaire de réservation avec devis affiché', async ({ page }) => {
    await page.goto('/events/summer-festival');
    await page.getByLabel(/Code promo/).fill('FESTIVAL10');
    await expect(page.getByTestId('quote-total')).toHaveText('44,95 €');
    await expectNoAxeViolations(page, 'détail summer-festival');
  });

  test('détail : événement complet (formulaire désactivé)', async ({ page }) => {
    await page.goto('/events/sold-out');
    await expect(page.getByTestId('stock-badge')).toHaveText('Complet');
    await expectNoAxeViolations(page, 'détail sold-out');
  });

  test('détail : erreurs visibles (code promo refusé, paiement refusé)', async ({ page }) => {
    await useCustomer(page, uniqueCustomerId('errors'));
    await page.goto('/events/summer-festival');
    await page.getByLabel(/Code promo/).fill('EXPIRED10');
    await expect(page.getByTestId('promo-error')).toBeVisible();
    await expectNoAxeViolations(page, 'erreur code promo');

    await page.getByLabel(/Code promo/).fill('');
    await page.getByRole('radio', { name: 'Paiement refusé' }).check();
    await page.getByRole('button', { name: 'Réserver', exact: true }).click();
    await expect(page.getByTestId('submit-error')).toBeVisible();
    // WCAG 2.4.3 : le focus n'est pas perdu après la soumission, il est placé sur le message.
    await expect(page.getByTestId('submit-error')).toBeFocused();
    await expectNoAxeViolations(page, 'erreur paiement refusé');
  });

  test('mes réservations : confirmée puis annulée', async ({ page }) => {
    await useCustomer(page, uniqueCustomerId('list'));
    await page.goto('/events/boundary-48h');
    await page.getByRole('button', { name: 'Réserver', exact: true }).click();
    await expect(page.getByTestId('confirmation')).toBeVisible();
    await page.getByRole('link', { name: 'Voir mes réservations' }).click();
    await expect(page.getByTestId('reservation-item')).toHaveCount(1);
    await expectNoAxeViolations(page, 'liste avec réservation confirmée');

    await page.getByRole('button', { name: /^Annuler la réservation/ }).click();
    await expect(page.getByRole('button', { name: 'Confirmer l’annulation' })).toBeFocused();
    await expectNoAxeViolations(page, 'confirmation d’annulation');
    await page.getByRole('button', { name: 'Confirmer l’annulation' }).click();
    await expect(page.getByTestId('reservation-status')).toHaveText('Annulée');
    await expectNoAxeViolations(page, 'liste avec réservation annulée');
  });

  test('page introuvable', async ({ page }) => {
    await page.goto('/nexiste-pas');
    await expect(page.getByRole('heading', { level: 1, name: 'Page introuvable' })).toBeVisible();
    await expectNoAxeViolations(page, '404');
  });
});

test.describe('axe-core — mobile (390 × 844)', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  for (const path of ['/', '/events/summer-festival', '/reservations']) {
    test(`aucune violation sur ${path}`, async ({ page }) => {
      await page.goto(path);
      await expect(page.getByRole('heading', { level: 1 })).toBeVisible();
      await expect(page.getByText(/^Chargement/)).toHaveCount(0);
      await expectNoAxeViolations(page, `mobile ${path}`);
    });
  }
});

test.describe('Navigation clavier', () => {
  test('le premier Tab atteint le lien d’évitement, qui amène le focus sur le contenu', async ({ page }) => {
    await page.goto('/');
    await page.keyboard.press('Tab');
    const skip = page.getByRole('link', { name: 'Aller au contenu principal' });
    await expect(skip).toBeFocused();
    await expect(skip).toBeVisible();
    await page.keyboard.press('Enter');
    await expect(page.locator('#main-content')).toBeFocused();
  });

  test('le focus est visible et contrasté (≥ 3:1, WCAG 1.4.11) sur tous les éléments interactifs', async ({ page }) => {
    await page.goto('/events/summer-festival');
    for (let i = 0; i < 12; i += 1) {
      await page.keyboard.press('Tab');
      const result = await page.evaluate(() => {
        const luminance = (rgb: string): number => {
          const [r, g, b] = (rgb.match(/\d+(\.\d+)?/g) ?? ['0', '0', '0']).slice(0, 3).map((v) => {
            const c = Number(v) / 255;
            return c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
          });
          return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
        };
        /** Premier fond opaque sous l'anneau (l'outline est dessiné à l'extérieur de l'élément). */
        const backgroundBehind = (el: Element | null): string => {
          for (let node = el?.parentElement; node; node = node.parentElement) {
            const bg = getComputedStyle(node).backgroundColor;
            if (bg && !bg.startsWith('rgba(0, 0, 0, 0)') && bg !== 'transparent') return bg;
          }
          return 'rgb(255, 255, 255)';
        };
        const el = document.activeElement as HTMLElement | null;
        if (!el || el === document.body) return { name: 'body', ratio: 99 };
        const style = getComputedStyle(el);
        if (style.outlineStyle === 'none' || style.outlineWidth === '0px') return { name: `${el.tagName}#${el.id}`, ratio: 0 };
        const [a, b] = [luminance(style.outlineColor), luminance(backgroundBehind(el))].sort((x, y) => y - x);
        return { name: `${el.tagName}#${el.id}`, ratio: (a! + 0.05) / (b! + 0.05) };
      });
      expect(result.ratio, `focus n°${i + 1} sur ${result.name}`).toBeGreaterThanOrEqual(3);
    }
  });

  test('réservation complète au clavier uniquement', async ({ page }) => {
    await useCustomer(page, uniqueCustomerId('keyboard'));
    await page.goto('/events/rush-festival');
    await page.getByLabel('Nombre de billets (1 à 5)').focus();
    await page.keyboard.press('ControlOrMeta+A');
    await page.keyboard.type('1');
    await page.keyboard.press('Tab'); // code promo
    await page.keyboard.press('Tab'); // groupe radio paiement
    await expect(page.getByRole('radio', { name: 'Paiement accepté' })).toBeFocused();
    await page.keyboard.press('Tab'); // bouton Réserver
    await expect(page.getByRole('button', { name: 'Réserver', exact: true })).toBeFocused();
    await page.keyboard.press('Enter');
    await expect(page.getByTestId('confirmation')).toBeVisible();
  });
});
