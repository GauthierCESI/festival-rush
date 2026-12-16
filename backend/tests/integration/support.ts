/**
 * Outils partagés des tests d'intégration (API réelle + vrai PostgreSQL, jamais de mock).
 * Fichier non collecté par Vitest (ne correspond pas à `*.integration.test.ts`).
 */
import type { Express } from 'express';
import type pg from 'pg';
import request from 'supertest';
import { expect } from 'vitest';
import { createFixedClock, DEFAULT_FESTIVAL_NOW } from '../../src/domain/clock.js';
import { createApp } from '../../src/http/app.js';
import { createPgHealthCheck, PgEventRepository } from '../../src/infrastructure/repositories/pgEventRepository.js';
import { PgReservationStore } from '../../src/infrastructure/repositories/pgReservationStore.js';

export const FESTIVAL_NOW = DEFAULT_FESTIVAL_NOW;

/** Application Express branchée sur le vrai pool PostgreSQL, avec une horloge figée injectée. */
export function createIntegrationApp(pool: pg.Pool, nowIso: string = FESTIVAL_NOW): Express {
  return createApp({
    healthCheck: createPgHealthCheck(pool),
    eventRepository: new PgEventRepository(pool),
    reservationStore: new PgReservationStore(pool),
    clock: createFixedClock(nowIso),
  });
}

export interface BookingRequest {
  eventId: string;
  customerId: string;
  quantity: number;
  paymentOutcome?: 'accepted' | 'declined';
  promoCode?: string;
}

export function book(app: Express, body: BookingRequest | Record<string, unknown>) {
  return request(app)
    .post('/api/reservations')
    .send({ paymentOutcome: 'accepted', ...body });
}

export function cancel(app: Express, reservationId: string, customerId: string) {
  return request(app).post(`/api/reservations/${reservationId}/cancel`).send({ customerId });
}

export async function stockOf(pool: pg.Pool, eventId: string): Promise<number> {
  const { rows } = await pool.query<{ available_stock: number }>(
    'SELECT available_stock FROM events WHERE id = $1',
    [eventId],
  );
  return rows[0]!.available_stock;
}

export async function reservationCount(pool: pg.Pool): Promise<number> {
  const { rows } = await pool.query<{ count: number }>('SELECT COUNT(*)::int AS count FROM reservations');
  return rows[0]!.count;
}

export interface ReservationDbRow {
  id: string;
  event_id: string;
  customer_id: string;
  quantity: number;
  unit_price_cents: number;
  subtotal_cents: number;
  discount_cents: number;
  total_cents: number;
  promo_code: string | null;
  status: string;
}

export async function reservationRow(pool: pg.Pool, id: string): Promise<ReservationDbRow | undefined> {
  const { rows } = await pool.query<ReservationDbRow>(
    `SELECT id, event_id, customer_id, quantity, unit_price_cents, subtotal_cents, discount_cents,
            total_cents, promo_code, status
     FROM reservations WHERE id = $1`,
    [id],
  );
  return rows[0];
}

/**
 * Vérifie directement en SQL les 4 invariants du §5.3 :
 *  1. 0 <= available_stock <= capacity ;
 *  2. available_stock + Σ quantités CONFIRMED = capacity ;
 *  3. aucun couple (événement, client) ne dépasse 5 billets CONFIRMED ;
 *  4. subtotal = prix unitaire × quantité, total = subtotal − remise, total >= 0.
 */
export async function assertDbInvariants(pool: pg.Pool): Promise<void> {
  const stockOutOfBounds = await pool.query(
    'SELECT id FROM events WHERE available_stock < 0 OR available_stock > capacity',
  );
  expect(stockOutOfBounds.rows, 'invariant 1 : 0 <= stock <= capacité').toEqual([]);

  const stockMismatch = await pool.query(
    `SELECT e.id, e.capacity, e.available_stock, COALESCE(SUM(r.quantity), 0)::int AS confirmed
     FROM events e
     LEFT JOIN reservations r ON r.event_id = e.id AND r.status = 'CONFIRMED'
     GROUP BY e.id, e.capacity, e.available_stock
     HAVING e.available_stock + COALESCE(SUM(r.quantity), 0) <> e.capacity`,
  );
  expect(stockMismatch.rows, 'invariant 2 : stock + confirmés = capacité').toEqual([]);

  const overLimit = await pool.query(
    `SELECT event_id, customer_id, SUM(quantity)::int AS total
     FROM reservations WHERE status = 'CONFIRMED'
     GROUP BY event_id, customer_id
     HAVING SUM(quantity) > 5`,
  );
  expect(overLimit.rows, 'invariant 3 : <= 5 billets confirmés par client et événement').toEqual([]);

  const badAmounts = await pool.query(
    `SELECT id FROM reservations
     WHERE subtotal_cents <> unit_price_cents * quantity
        OR total_cents <> subtotal_cents - discount_cents
        OR total_cents < 0`,
  );
  expect(badAmounts.rows, 'invariant 4 : cohérence des montants').toEqual([]);
}
