import { test, expect, type Locator, type Page } from '@playwright/test';

// Parcours utilisateur F01–F05 contre la stack Docker Compose démarrée
// (APP_URL, FESTIVAL_NOW = 2030-06-01T10:00:00Z, fixtures §6.5).
// Chaque test utilise un customerId unique : les tests sont rejouables sans db:reset
// et les assertions de stock sont relatives à la valeur lue avant l'action.

let sequence = 0;

/** customerId unique conforme à ^[a-z0-9][a-z0-9_-]{0,63}$. */
function uniqueCustomerId(tag: string): string {
  sequence += 1;
  const random = Math.random().toString(36).slice(2, 8);
  return `e2e-${tag}-${Date.now().toString(36)}-${random}-${sequence}`;
}

/** Saisit le client actif via le contrôle de l'en-tête (persisté dans localStorage). */
async function setCustomerId(page: Page, customerId: string): Promise<void> {
  const form = page.getByRole('form', { name: 'Client actif' });
  await form.locator('#customer-id').fill(customerId);
  await form.getByRole('button', { name: 'OK', exact: true }).click();
  await expect(form.locator('#customer-id')).toHaveValue(customerId);
}

/** Ouvre le détail d'un événement depuis la liste de l'accueil (navigation client). */
async function openEventFromHome(page: Page, eventName: string): Promise<void> {
  await page.getByRole('link', { name: new RegExp(`: ${eventName}$`) }).click();
  await expect(page.getByRole('heading', { level: 1, name: eventName })).toBeVisible();
}

function stockLocator(page: Page): Locator {
  return page.getByTestId('event-stock');
}

/** Lit le stock disponible affiché (« 30 / 30 » -> 30). */
async function readStock(page: Page): Promise<number> {
  const text = (await stockLocator(page).innerText()).trim();
  const match = /^(\d+)\s*\/\s*\d+$/.exec(text);
  if (!match?.[1]) throw new Error(`Stock illisible : « ${text} »`);
  return Number(match[1]);
}

interface BookingInput {
  quantity: number;
  promoCode?: string;
  payment: 'accepted' | 'declined';
}

/** Remplit et soumet le formulaire de réservation, puis attend la fin de la soumission. */
async function book(page: Page, input: BookingInput): Promise<void> {
  const form = page.getByRole('form', { name: 'Réserver' });
  await form.getByLabel('Nombre de billets (1 à 5)').fill(String(input.quantity));
  if (input.promoCode !== undefined) {
    await form.getByLabel(/Code promo/).fill(input.promoCode);
  }
  await form
    .getByRole('radio', { name: input.payment === 'accepted' ? 'Paiement accepté' : 'Paiement refusé' })
    .check();
  const submit = form.getByRole('button', { name: 'Réserver', exact: true });
  await submit.click();
  // Le bouton repasse à « Réserver » une fois la réponse reçue ET le stock relu.
  await expect(submit).toBeEnabled();
}

async function goToReservations(page: Page): Promise<void> {
  await page.getByRole('navigation', { name: 'Navigation principale' })
    .getByRole('link', { name: 'Mes réservations' })
    .click();
  await expect(page.getByRole('heading', { level: 1, name: 'Mes réservations' })).toBeVisible();
  await expect(page.getByText('Chargement des réservations…')).toHaveCount(0);
}

function reservationItem(page: Page, reservationId: string): Locator {
  return page.getByTestId('reservation-item').filter({ hasText: reservationId });
}

/** Annulation en deux temps (action irréversible) : « Annuler » puis « Confirmer l’annulation ». */
async function cancelReservationIn(item: Locator, reservationId: string): Promise<void> {
  await item.getByRole('button', { name: `Annuler la réservation ${reservationId}` }).click();
  const confirm = item.getByRole('button', { name: 'Confirmer l’annulation' });
  await expect(confirm).toBeFocused();
  await confirm.click();
}

test.describe('Parcours de réservation (F01–F05)', () => {
  test('F01 — un événement complet affiche « Complet » et interdit la réservation', async ({ page }) => {
    await page.goto('/');
    await openEventFromHome(page, 'Concert complet');

    await expect(page).toHaveURL(/\/events\/sold-out$/);
    await expect(page.getByTestId('stock-badge')).toHaveText('Complet');
    await expect(stockLocator(page)).toHaveText('0 / 0');
    await expect(page.getByText('Cet événement est complet : la réservation est impossible.')).toBeVisible();
    await expect(page.getByRole('button', { name: 'Réserver', exact: true })).toBeDisabled();
  });

  test('F02/F03/F04 — réservation avec FESTIVAL10 puis annulation à exactement 48 h', async ({ page }) => {
    const customerId = uniqueCustomerId('lifecycle');
    await page.goto('/');
    await setCustomerId(page, customerId);
    await openEventFromHome(page, 'Boundary Festival');
    await expect(page).toHaveURL(/\/events\/boundary-48h$/);
    await expect(page.getByText(`Réservation au nom de ${customerId}.`)).toBeVisible();

    const stockBefore = await readStock(page);
    expect(stockBefore).toBeGreaterThanOrEqual(2);

    // F02 — le total à payer (remise incluse, calculé par le serveur) est connu AVANT confirmation.
    const bookingForm = page.getByRole('form', { name: 'Réserver' });
    await bookingForm.getByLabel('Nombre de billets (1 à 5)').fill('2');
    await bookingForm.getByLabel(/Code promo/).fill('FESTIVAL10');
    await expect(page.getByTestId('quote-total')).toHaveText('72,00 €');
    await expect(page.getByTestId('quote-discount')).toContainText('8,00 €');
    await expect(page.getByTestId('confirmation')).toHaveCount(0);

    await book(page, { quantity: 2, promoCode: 'FESTIVAL10', payment: 'accepted' });

    // F03 — confirmation avec l'identifiant serveur et les montants calculés côté serveur.
    const confirmation = page.getByTestId('confirmation');
    await expect(confirmation).toBeVisible();
    await expect(page.getByTestId('submit-error')).toHaveCount(0);
    const reservationId = (await page.getByTestId('confirmation-id').innerText()).trim();
    expect(reservationId).not.toBe('');
    await expect(page.getByTestId('confirmation-subtotal')).toHaveText('80,00 €');
    await expect(page.getByTestId('confirmation-discount')).toContainText('8,00 €');
    await expect(page.getByTestId('confirmation-discount')).toContainText('FESTIVAL10');
    await expect(page.getByTestId('confirmation-total')).toHaveText('72,00 €');
    await expect(stockLocator(page)).toHaveText(`${stockBefore - 2} / 30`);

    // F04 — liste des réservations : le client actif est conservé entre les pages.
    await goToReservations(page);
    await expect(page.locator('#customer-id')).toHaveValue(customerId);
    await expect(page.getByText(`Réservations du client ${customerId}.`)).toBeVisible();

    const item = reservationItem(page, reservationId);
    await expect(item).toHaveCount(1);
    await expect(item.getByTestId('reservation-status')).toHaveText('Confirmée');
    await expect(item.getByTestId('reservation-total')).toHaveText('72,00 €');

    await expect(item.getByRole('heading', { name: 'Boundary Festival' })).toBeVisible();

    // RG08 — annulation autorisée à exactement 48 h du début.
    await cancelReservationIn(item, reservationId);
    await expect(page.getByTestId('cancel-feedback')).toHaveText(`Réservation ${reservationId} annulée.`);
    await expect(page.getByTestId('cancel-error')).toHaveCount(0);
    await expect(item.getByTestId('reservation-status')).toHaveText('Annulée');
    await expect(item.getByRole('button', { name: /Annuler/ })).toHaveCount(0);

    // Le stock est restitué.
    await item.getByRole('link', { name: /Voir l’événement/ }).click();
    await expect(page.getByRole('heading', { level: 1, name: 'Boundary Festival' })).toBeVisible();
    await expect(stockLocator(page)).toHaveText(`${stockBefore} / 30`);
  });

  test('F03 — un paiement refusé n’enregistre rien et ne consomme pas de stock', async ({ page }) => {
    const customerId = uniqueCustomerId('declined');
    await page.goto('/');
    await setCustomerId(page, customerId);
    await openEventFromHome(page, 'Summer Music Festival');
    await expect(page).toHaveURL(/\/events\/summer-festival$/);

    const stockBefore = await readStock(page);

    await book(page, { quantity: 1, payment: 'declined' });

    await expect(page.getByTestId('submit-error')).toBeVisible();
    await expect(page.getByTestId('submit-error')).toContainText('PAYMENT_DECLINED');
    await expect(page.getByTestId('confirmation')).toHaveCount(0);
    await expect(stockLocator(page)).toHaveText(`${stockBefore} / 500`);

    await goToReservations(page);
    await expect(page.getByText('Aucune réservation pour ce client.')).toBeVisible();
    await expect(page.getByTestId('reservation-item')).toHaveCount(0);
  });

  test('F02 — un code promo expiré est signalé avant la soumission et bloque « Réserver »', async ({ page }) => {
    await page.goto('/events/summer-festival');
    const stockBefore = await readStock(page);
    const form = page.getByRole('form', { name: 'Réserver' });
    await form.getByLabel(/Code promo/).fill('EXPIRED10');

    await expect(page.getByTestId('promo-error')).toContainText('Code promo inconnu ou expiré');
    await expect(form.getByLabel(/Code promo/)).toHaveAttribute('aria-invalid', 'true');
    await expect(form.getByRole('button', { name: 'Réserver', exact: true })).toBeDisabled();
    await expect(stockLocator(page)).toHaveText(`${stockBefore} / 500`);

    await form.getByLabel(/Code promo/).fill('');
    await expect(page.getByTestId('promo-error')).toHaveCount(0);
    await expect(form.getByRole('button', { name: 'Réserver', exact: true })).toBeEnabled();
  });

  test('F04 — annulation refusée à moins de 48 h du début', async ({ page }) => {
    const customerId = uniqueCustomerId('late');
    await page.goto('/');
    await setCustomerId(page, customerId);
    await openEventFromHome(page, 'Last Minute Show');
    await expect(page).toHaveURL(/\/events\/last-minute$/);

    await book(page, { quantity: 1, payment: 'accepted' });
    await expect(page.getByTestId('confirmation')).toBeVisible();
    const reservationId = (await page.getByTestId('confirmation-id').innerText()).trim();

    await goToReservations(page);
    const item = reservationItem(page, reservationId);
    await expect(item.getByTestId('reservation-status')).toHaveText('Confirmée');

    await cancelReservationIn(item, reservationId);

    const cancelError = page.getByTestId('cancel-error');
    await expect(cancelError).toBeVisible();
    await expect(cancelError).toContainText('48 h');
    await expect(cancelError).toContainText('CANCELLATION_CLOSED');
    await expect(page.getByTestId('cancel-feedback')).toHaveCount(0);
    await expect(item.getByTestId('reservation-status')).toHaveText('Confirmée');
  });
});

test.describe('F05 — affichage mobile', () => {
  test.use({ viewport: { width: 390, height: 844 } });

  test('l’accueil s’affiche sans débordement horizontal', async ({ page }) => {
    await page.goto('/');

    await expect(page.getByRole('link', { name: 'Festival Rush — accueil' })).toBeVisible();
    await expect(page.getByRole('navigation', { name: 'Navigation principale' })).toBeVisible();
    await expect(page.locator('#customer-id')).toBeVisible();
    const cards = page.getByTestId('event-card');
    await expect(cards).toHaveCount(5);
    for (const card of await cards.all()) {
      await expect(card).toBeVisible();
    }

    const overflow = await page.evaluate(() => ({
      scrollWidth: document.documentElement.scrollWidth,
      clientWidth: document.documentElement.clientWidth,
    }));
    expect(overflow.scrollWidth).toBeLessThanOrEqual(overflow.clientWidth + 1);
  });
});
