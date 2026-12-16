/**
 * Mission 5 — concurrence réelle sur PostgreSQL (RG10, invariants §5.3).
 * Les requêtes sont lancées simultanément (`Promise.all`) contre la vraie base : aucun mock.
 *   npm run test:integration
 */
import type pg from 'pg';
import type request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createPool } from '../../src/infrastructure/db/pool.js';
import { resetDatabase } from '../../src/infrastructure/db/seed.js';
import { assertDbInvariants, book, cancel, createIntegrationApp, reservationCount, stockOf } from './support.js';

const pool: pg.Pool = createPool();
const app = createIntegrationApp(pool);

beforeEach(async () => {
  await resetDatabase(pool);
});

afterAll(async () => {
  await pool.end();
});

/** Compte les réponses par « statut code_erreur » (ex. `201`, `409 INSUFFICIENT_STOCK`). */
function tally(responses: request.Response[]): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const res of responses) {
    const key = res.body?.error?.code ? `${res.status} ${res.body.error.code}` : String(res.status);
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
}

function customers(prefix: string, count: number): string[] {
  return Array.from({ length: count }, (_, i) => `${prefix}-${i + 1}`);
}

describe('Concurrence réelle PostgreSQL (RG10, invariants §5.3)', () => {
  it('RG10 — 25 achats simultanés de 1 billet sur rush-festival (10 places) : exactement 10 × 201, 15 × 409', async () => {
    const responses = await Promise.all(
      customers('fan', 25).map((customerId) => book(app, { eventId: 'rush-festival', customerId, quantity: 1 })),
    );

    expect(tally(responses)).toEqual({ '201': 10, '409 INSUFFICIENT_STOCK': 15 });
    expect(await stockOf(pool, 'rush-festival')).toBe(0);
    expect(await reservationCount(pool)).toBe(10);
    await assertDbInvariants(pool);
  });

  it('RG10 — 10 achats simultanés de 3 billets sur rush-festival : exactement 3 × 201, 7 × 409, stock restant 1', async () => {
    const responses = await Promise.all(
      customers('group', 10).map((customerId) => book(app, { eventId: 'rush-festival', customerId, quantity: 3 })),
    );

    expect(tally(responses)).toEqual({ '201': 3, '409 INSUFFICIENT_STOCK': 7 });
    expect(await stockOf(pool, 'rush-festival')).toBe(1);
    await assertDbInvariants(pool);
  });

  it('RG01 + RG10 — 12 achats simultanés de 2 billets par alice sur summer-festival : 2 × 201 (4 billets), 10 × 409', async () => {
    const responses = await Promise.all(
      Array.from({ length: 12 }, () => book(app, { eventId: 'summer-festival', customerId: 'alice', quantity: 2 })),
    );

    // Contrôles sérialisés par le verrou de l'événement : 2 + 2 = 4 acceptés, 4 + 2 = 6 > 5 refusé.
    expect(tally(responses)).toEqual({ '201': 2, '409 CUSTOMER_LIMIT_EXCEEDED': 10 });
    const { rows } = await pool.query<{ total: number }>(
      `SELECT COALESCE(SUM(quantity), 0)::int AS total FROM reservations
       WHERE event_id = 'summer-festival' AND customer_id = 'alice' AND status = 'CONFIRMED'`,
    );
    expect(rows[0]!.total).toBe(4);
    expect(await stockOf(pool, 'summer-festival')).toBe(496);
    await assertDbInvariants(pool);
  });

  it('RG05 + RG06 + RG10 — 8 annulations simultanées de la même réservation : 1 × 200, 7 × 409, stock restauré une fois', async () => {
    const created = await book(app, { eventId: 'boundary-48h', customerId: 'alice', quantity: 4 });
    expect(created.status).toBe(201);
    expect(await stockOf(pool, 'boundary-48h')).toBe(26);

    const responses = await Promise.all(Array.from({ length: 8 }, () => cancel(app, created.body.id, 'alice')));

    expect(tally(responses)).toEqual({ '200': 1, '409 ALREADY_CANCELLED': 7 });
    expect(await stockOf(pool, 'boundary-48h')).toBe(30);
    await assertDbInvariants(pool);
  });

  it('RG07 + RG10 — réservations acceptées, refusées et annulations simultanées : aucun 500, invariants respectés', async () => {
    const alice = await book(app, { eventId: 'rush-festival', customerId: 'alice', quantity: 2 });
    const bob = await book(app, { eventId: 'rush-festival', customerId: 'bob', quantity: 2 });
    expect([alice.status, bob.status]).toEqual([201, 201]);

    const accepted = customers('buyer', 8).map((customerId) => book(app, { eventId: 'rush-festival', customerId, quantity: 1 }));
    const declined = customers('declined', 6).map((customerId) =>
      book(app, { eventId: 'rush-festival', customerId, quantity: 1, paymentOutcome: 'declined' }),
    );
    const cancellations = [cancel(app, alice.body.id, 'alice'), cancel(app, bob.body.id, 'bob')];

    const [acceptedRes, declinedRes, cancelRes] = await Promise.all([
      Promise.all(accepted),
      Promise.all(declined),
      Promise.all(cancellations),
    ]);

    const all = [...acceptedRes, ...declinedRes, ...cancelRes];
    expect(all.filter((res) => res.status >= 500)).toEqual([]);
    expect(cancelRes.map((res) => res.status)).toEqual([200, 200]);
    for (const res of acceptedRes) {
      expect([201, 409]).toContain(res.status);
      if (res.status === 409) expect(res.body.error.code).toBe('INSUFFICIENT_STOCK');
    }
    for (const res of declinedRes) {
      // Le stock est contrôlé avant le paiement (§6.4) : refus de paiement ou stock épuisé selon l'ordre d'arrivée.
      expect(['422 PAYMENT_DECLINED', '409 INSUFFICIENT_STOCK']).toContain(`${res.status} ${res.body.error.code}`);
    }

    const { rows } = await pool.query<{ count: number }>(
      "SELECT COUNT(*)::int AS count FROM reservations WHERE customer_id LIKE 'declined-%'",
    );
    expect(rows[0]!.count).toBe(0);
    const sold = acceptedRes.filter((res) => res.status === 201).length;
    expect(sold).toBeGreaterThanOrEqual(6);
    expect(await stockOf(pool, 'rush-festival')).toBe(10 - sold);
    await assertDbInvariants(pool);
  });
});
