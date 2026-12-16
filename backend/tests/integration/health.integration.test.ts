/**
 * Tests d'intégration — nécessitent PostgreSQL (DATABASE_URL).
 *   npm run test:integration
 * Exclus de `npm test` (tests unitaires, sans base).
 */
import type pg from 'pg';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createClock } from '../../src/domain/clock.js';
import { createApp } from '../../src/http/app.js';
import { createPool } from '../../src/infrastructure/db/pool.js';
import { ensureDatabaseReady, resetDatabase } from '../../src/infrastructure/db/seed.js';
import { createPgHealthCheck, PgEventRepository } from '../../src/infrastructure/repositories/pgEventRepository.js';
import { PgReservationStore } from '../../src/infrastructure/repositories/pgReservationStore.js';

const pool: pg.Pool = createPool();
const app = createApp({
  healthCheck: createPgHealthCheck(pool),
  eventRepository: new PgEventRepository(pool),
  reservationStore: new PgReservationStore(pool),
  clock: createClock(),
});

beforeEach(async () => {
  await resetDatabase(pool);
});

afterAll(async () => {
  await pool.end();
});

describe('API + PostgreSQL', () => {
  it('GET /api/health → 200 ok', async () => {
    const res = await request(app).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
  });

  it('GET /api/events → les 5 fixtures, dates ISO 8601 UTC', async () => {
    const res = await request(app).get('/api/events');
    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(5);
    expect(res.body).toContainEqual({
      id: 'summer-festival',
      name: 'Summer Music Festival',
      startsAt: '2030-06-15T18:00:00Z',
      unitPriceCents: 4995,
      capacity: 500,
      availableStock: 500,
    });
  });

  it('GET /api/events/:id → 404 EVENT_NOT_FOUND', async () => {
    const res = await request(app).get('/api/events/inconnu');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('EVENT_NOT_FOUND');
  });

  it('le démarrage ne réinitialise pas une base existante', async () => {
    await pool.query("UPDATE events SET available_stock = 7 WHERE id = 'rush-festival'");
    await expect(ensureDatabaseReady(pool)).resolves.toBe(false);
    const res = await request(app).get('/api/events/rush-festival');
    expect(res.body.availableStock).toBe(7);
  });

  it('les contraintes du schéma refusent un stock négatif', async () => {
    await expect(pool.query("UPDATE events SET available_stock = -1 WHERE id = 'rush-festival'")).rejects.toThrow();
  });

  it('les contraintes du schéma refusent une quantité hors 1–5', async () => {
    await expect(
      pool.query(
        `INSERT INTO reservations (id, event_id, customer_id, quantity, unit_price_cents, subtotal_cents,
           discount_cents, total_cents, promo_code, status)
         VALUES ('r-x', 'summer-festival', 'alice', 6, 4995, 29970, 0, 29970, NULL, 'CONFIRMED')`,
      ),
    ).rejects.toThrow();
  });
});
