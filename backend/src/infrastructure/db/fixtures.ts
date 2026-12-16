import type { Queryable } from './pool.js';

export interface EventFixture {
  id: string;
  name: string;
  startsAt: string;
  unitPriceCents: number;
  capacity: number;
}

export interface PromoCodeFixture {
  code: string;
  discountPercent: number;
  expiresAt: string;
}

/** Jeu de données commun du TP (le stock disponible initial = capacité). */
export const EVENT_FIXTURES: readonly EventFixture[] = [
  { id: 'summer-festival', name: 'Summer Music Festival', startsAt: '2030-06-15T18:00:00Z', unitPriceCents: 4995, capacity: 500 },
  { id: 'rush-festival', name: 'Festival Rush Live', startsAt: '2030-06-20T18:00:00Z', unitPriceCents: 3500, capacity: 10 },
  { id: 'sold-out', name: 'Concert complet', startsAt: '2030-06-12T20:00:00Z', unitPriceCents: 2500, capacity: 0 },
  { id: 'last-minute', name: 'Last Minute Show', startsAt: '2030-06-03T09:00:00Z', unitPriceCents: 3000, capacity: 30 },
  { id: 'boundary-48h', name: 'Boundary Festival', startsAt: '2030-06-03T10:00:00Z', unitPriceCents: 4000, capacity: 30 },
];

export const PROMO_CODE_FIXTURES: readonly PromoCodeFixture[] = [
  { code: 'FESTIVAL10', discountPercent: 10, expiresAt: '2030-06-30T00:00:00Z' },
  { code: 'EXPIRED10', discountPercent: 10, expiresAt: '2030-05-31T23:59:59Z' },
];

/** Insère les fixtures (événements + codes promo). Aucune réservation. */
export async function insertFixtures(db: Queryable): Promise<void> {
  for (const event of EVENT_FIXTURES) {
    await db.query(
      `INSERT INTO events (id, name, starts_at, unit_price_cents, capacity, available_stock)
       VALUES ($1, $2, $3, $4, $5, $5)`,
      [event.id, event.name, event.startsAt, event.unitPriceCents, event.capacity],
    );
  }
  for (const promo of PROMO_CODE_FIXTURES) {
    await db.query(
      `INSERT INTO promo_codes (code, discount_percent, expires_at) VALUES ($1, $2, $3)`,
      [promo.code, promo.discountPercent, promo.expiresAt],
    );
  }
}
