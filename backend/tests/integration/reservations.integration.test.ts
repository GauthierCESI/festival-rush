/**
 * Mission 5 — intégrations réelles : API Express (Supertest) + vrai PostgreSQL (DATABASE_URL).
 * Aucune base mockée. Horloge injectée (FESTIVAL_NOW = 2030-06-01T10:00:00Z par défaut).
 *   npm run test:integration
 */
import type pg from 'pg';
import request from 'supertest';
import { afterAll, beforeEach, describe, expect, it } from 'vitest';
import { createPool } from '../../src/infrastructure/db/pool.js';
import { resetDatabase } from '../../src/infrastructure/db/seed.js';
import {
  assertDbInvariants,
  book,
  cancel,
  createIntegrationApp,
  reservationCount,
  reservationRow,
  stockOf,
} from './support.js';

const pool: pg.Pool = createPool();
const app = createIntegrationApp(pool);

beforeEach(async () => {
  await resetDatabase(pool);
});

afterAll(async () => {
  await pool.end();
});

/** Instantané de l'état persistant utilisé pour prouver l'absence d'effet de bord. */
async function snapshot(eventId: string) {
  return { stock: await stockOf(pool, eventId), reservations: await reservationCount(pool) };
}

function expectError(res: request.Response, status: number, code: string): void {
  expect(res.status).toBe(status);
  expect(res.body).toEqual({ error: { code, message: expect.any(String) } });
}

describe('Persistance et stock (F02/F03/RG02/RG03/RG09)', () => {
  it('RG02 — réservation confirmée sans promo : persistée, stock décrémenté de la quantité exacte', async () => {
    const res = await book(app, { eventId: 'rush-festival', customerId: 'alice', quantity: 3 });

    expect(res.status).toBe(201);
    expect(res.body).toEqual({
      id: expect.any(String),
      eventId: 'rush-festival',
      customerId: 'alice',
      quantity: 3,
      unitPriceCents: 3500,
      subtotalCents: 10500,
      discountCents: 0,
      totalCents: 10500,
      promoCode: null,
      status: 'CONFIRMED',
    });
    expect(await stockOf(pool, 'rush-festival')).toBe(7);
    expect(await reservationRow(pool, res.body.id)).toEqual({
      id: res.body.id,
      event_id: 'rush-festival',
      customer_id: 'alice',
      quantity: 3,
      unit_price_cents: 3500,
      subtotal_cents: 10500,
      discount_cents: 0,
      total_cents: 10500,
      promo_code: null,
      status: 'CONFIRMED',
    });
    await assertDbInvariants(pool);
  });

  it('RG03 — FESTIVAL10 sur summer-festival, quantité 1 : 4995 / 500 / 4495 (arrondi demi-centime supérieur)', async () => {
    const res = await book(app, { eventId: 'summer-festival', customerId: 'alice', quantity: 1, promoCode: 'FESTIVAL10' });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ subtotalCents: 4995, discountCents: 500, totalCents: 4495, promoCode: 'FESTIVAL10' });
    expect(await reservationRow(pool, res.body.id)).toMatchObject({
      subtotal_cents: 4995,
      discount_cents: 500,
      total_cents: 4495,
      promo_code: 'FESTIVAL10',
    });
  });

  it('RG03 — FESTIVAL10 sur summer-festival, quantité 2 : 9990 / 999 / 8991 (un seul arrondi sur le total)', async () => {
    const res = await book(app, { eventId: 'summer-festival', customerId: 'alice', quantity: 2, promoCode: 'FESTIVAL10' });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ subtotalCents: 9990, discountCents: 999, totalCents: 8991 });
    expect(await reservationRow(pool, res.body.id)).toMatchObject({
      unit_price_cents: 4995,
      subtotal_cents: 9990,
      discount_cents: 999,
      total_cents: 8991,
    });
    expect(await stockOf(pool, 'summer-festival')).toBe(498);
  });

  it('RG09 — les champs de prix envoyés par le client sont ignorés : le prix serveur est persisté', async () => {
    const res = await book(app, {
      eventId: 'summer-festival',
      customerId: 'alice',
      quantity: 1,
      unitPriceCents: 1,
      totalCents: 1,
    });

    expect(res.status).toBe(201);
    expect(res.body).toMatchObject({ unitPriceCents: 4995, subtotalCents: 4995, totalCents: 4995 });
    expect(await reservationRow(pool, res.body.id)).toMatchObject({ unit_price_cents: 4995, total_cents: 4995 });
  });

  it('RG09 — un changement ultérieur du prix catalogue ne modifie pas les réservations persistées', async () => {
    const created = await book(app, { eventId: 'summer-festival', customerId: 'alice', quantity: 2, promoCode: 'FESTIVAL10' });
    expect(created.status).toBe(201);

    await pool.query("UPDATE events SET unit_price_cents = 9999 WHERE id = 'summer-festival'");

    const list = await request(app).get('/api/reservations').query({ customerId: 'alice' });
    expect(list.status).toBe(200);
    expect(list.body).toEqual([created.body]);
    expect(list.body[0]).toMatchObject({ unitPriceCents: 4995, subtotalCents: 9990, discountCents: 999, totalCents: 8991 });
  });
});

describe('Absence totale d’effet de bord après un refus (RG01/RG02/RG04/RG07)', () => {
  it('RG07 — 422 PAYMENT_DECLINED : aucune ligne insérée, stock intact', async () => {
    const before = await snapshot('rush-festival');
    const res = await book(app, { eventId: 'rush-festival', customerId: 'alice', quantity: 2, paymentOutcome: 'declined' });

    expectError(res, 422, 'PAYMENT_DECLINED');
    expect(await snapshot('rush-festival')).toEqual(before);
    expect(before).toEqual({ stock: 10, reservations: 0 });
  });

  it.each([
    ['EXPIRED10 (expiré)', 'EXPIRED10'],
    ['code inconnu', 'NOPE'],
    ['casse différente (sensible à la casse)', 'festival10'],
  ])('RG04 — 422 INVALID_PROMO_CODE pour %s : aucune ligne insérée, stock intact', async (_label, promoCode) => {
    const res = await book(app, { eventId: 'summer-festival', customerId: 'alice', quantity: 1, promoCode });

    expectError(res, 422, 'INVALID_PROMO_CODE');
    expect(await snapshot('summer-festival')).toEqual({ stock: 500, reservations: 0 });
  });

  it('RG04 — FESTIVAL10 refusé à l’instant exact de son expiration (now === expiresAt)', async () => {
    const atExpiry = createIntegrationApp(pool, '2030-06-30T00:00:00Z');
    const res = await book(atExpiry, { eventId: 'summer-festival', customerId: 'alice', quantity: 1, promoCode: 'FESTIVAL10' });

    expectError(res, 422, 'INVALID_PROMO_CODE');
    expect(await snapshot('summer-festival')).toEqual({ stock: 500, reservations: 0 });
  });

  it('RG04 — FESTIVAL10 accepté 1 ms avant son expiration', async () => {
    const justBefore = createIntegrationApp(pool, '2030-06-29T23:59:59.999Z');
    const res = await book(justBefore, { eventId: 'summer-festival', customerId: 'alice', quantity: 1, promoCode: 'FESTIVAL10' });

    expect(res.status).toBe(201);
    expect(res.body.discountCents).toBe(500);
  });

  it('RG02 — 409 INSUFFICIENT_STOCK sur sold-out : aucune ligne insérée, stock à 0', async () => {
    const res = await book(app, { eventId: 'sold-out', customerId: 'alice', quantity: 1 });

    expectError(res, 409, 'INSUFFICIENT_STOCK');
    expect(await snapshot('sold-out')).toEqual({ stock: 0, reservations: 0 });
  });

  it('RG02 — 409 INSUFFICIENT_STOCK quand la quantité dépasse le stock restant de rush-festival', async () => {
    expect((await book(app, { eventId: 'rush-festival', customerId: 'alice', quantity: 4 })).status).toBe(201);
    expect((await book(app, { eventId: 'rush-festival', customerId: 'bob', quantity: 4 })).status).toBe(201);
    const before = await snapshot('rush-festival');
    expect(before).toEqual({ stock: 2, reservations: 2 });

    const res = await book(app, { eventId: 'rush-festival', customerId: 'carol', quantity: 3 });

    expectError(res, 409, 'INSUFFICIENT_STOCK');
    expect(await snapshot('rush-festival')).toEqual(before);
    await assertDbInvariants(pool);
  });

  it('RG02 — la dernière place exacte est vendue (stock 2, quantité 2)', async () => {
    await book(app, { eventId: 'rush-festival', customerId: 'alice', quantity: 4 });
    await book(app, { eventId: 'rush-festival', customerId: 'bob', quantity: 4 });

    const res = await book(app, { eventId: 'rush-festival', customerId: 'carol', quantity: 2 });

    expect(res.status).toBe(201);
    expect(await stockOf(pool, 'rush-festival')).toBe(0);
  });

  it('RG01 — 409 CUSTOMER_LIMIT_EXCEEDED : 3 + 2 acceptés, puis +1 refusé sans effet de bord', async () => {
    expect((await book(app, { eventId: 'summer-festival', customerId: 'alice', quantity: 3 })).status).toBe(201);
    expect((await book(app, { eventId: 'summer-festival', customerId: 'alice', quantity: 2 })).status).toBe(201);
    const before = await snapshot('summer-festival');
    expect(before).toEqual({ stock: 495, reservations: 2 });

    const res = await book(app, { eventId: 'summer-festival', customerId: 'alice', quantity: 1 });

    expectError(res, 409, 'CUSTOMER_LIMIT_EXCEEDED');
    expect(await snapshot('summer-festival')).toEqual(before);
    await assertDbInvariants(pool);
  });

  it('RG01 — la limite est par événement : 5 sur summer-festival n’empêchent pas une réservation ailleurs', async () => {
    await book(app, { eventId: 'summer-festival', customerId: 'alice', quantity: 5 });

    const res = await book(app, { eventId: 'rush-festival', customerId: 'alice', quantity: 1 });

    expect(res.status).toBe(201);
  });

  it('404 EVENT_NOT_FOUND : aucune ligne insérée, aucun stock modifié', async () => {
    const { rows: before } = await pool.query('SELECT id, available_stock FROM events ORDER BY id');

    const res = await book(app, { eventId: 'inconnu', customerId: 'alice', quantity: 1 });

    expectError(res, 404, 'EVENT_NOT_FOUND');
    expect(await reservationCount(pool)).toBe(0);
    const { rows: after } = await pool.query('SELECT id, available_stock FROM events ORDER BY id');
    expect(after).toEqual(before);
  });

  it.each([
    ['quantité en chaîne "2"', { quantity: '2' }],
    ['quantité 0', { quantity: 0 }],
    ['quantité 6', { quantity: 6 }],
    ['customerId en majuscules', { customerId: 'Alice' }],
    ['promoCode vide', { promoCode: '' }],
  ])('400 INVALID_INPUT (%s) : aucune ligne insérée, stock intact', async (_label, override) => {
    const res = await book(app, { eventId: 'rush-festival', customerId: 'alice', quantity: 1, ...override });

    expectError(res, 400, 'INVALID_INPUT');
    expect(await snapshot('rush-festival')).toEqual({ stock: 10, reservations: 0 });
  });

  it('400 INVALID_INPUT pour un JSON malformé : aucune ligne insérée, stock intact', async () => {
    const res = await request(app)
      .post('/api/reservations')
      .set('Content-Type', 'application/json')
      .send('{"eventId":"rush-festival","customerId":"alice",');

    expectError(res, 400, 'INVALID_INPUT');
    expect(await snapshot('rush-festival')).toEqual({ stock: 10, reservations: 0 });
  });

  it('400 INVALID_INPUT quantité 5 acceptée mais 6 refusée (bornes 1–5)', async () => {
    expect((await book(app, { eventId: 'summer-festival', customerId: 'alice', quantity: 5 })).status).toBe(201);
    expectError(await book(app, { eventId: 'summer-festival', customerId: 'bob', quantity: 6 }), 400, 'INVALID_INPUT');
    expect(await snapshot('summer-festival')).toEqual({ stock: 495, reservations: 1 });
  });
});

describe('Ordre exact des contrôles de création (§6.4)', () => {
  it('entrée invalide + événement inexistant → 400 INVALID_INPUT', async () => {
    const res = await book(app, { eventId: 'inconnu', customerId: 'alice', quantity: 0 });
    expectError(res, 400, 'INVALID_INPUT');
  });

  it('événement inexistant + code promo invalide → 404 EVENT_NOT_FOUND', async () => {
    const res = await book(app, { eventId: 'inconnu', customerId: 'alice', quantity: 1, promoCode: 'NOPE' });
    expectError(res, 404, 'EVENT_NOT_FOUND');
  });

  it('événement complet + code promo invalide → 422 INVALID_PROMO_CODE', async () => {
    const res = await book(app, { eventId: 'sold-out', customerId: 'alice', quantity: 1, promoCode: 'EXPIRED10' });
    expectError(res, 422, 'INVALID_PROMO_CODE');
  });

  it('client déjà à 5 billets + stock épuisé → 409 CUSTOMER_LIMIT_EXCEEDED', async () => {
    expect((await book(app, { eventId: 'rush-festival', customerId: 'alice', quantity: 5 })).status).toBe(201);
    expect((await book(app, { eventId: 'rush-festival', customerId: 'bob', quantity: 5 })).status).toBe(201);
    expect(await stockOf(pool, 'rush-festival')).toBe(0);

    const res = await book(app, { eventId: 'rush-festival', customerId: 'alice', quantity: 1 });

    expectError(res, 409, 'CUSTOMER_LIMIT_EXCEEDED');
    expect(await snapshot('rush-festival')).toEqual({ stock: 0, reservations: 2 });
  });

  it('événement complet + paiement refusé → 409 INSUFFICIENT_STOCK', async () => {
    const res = await book(app, { eventId: 'sold-out', customerId: 'alice', quantity: 1, paymentOutcome: 'declined' });
    expectError(res, 409, 'INSUFFICIENT_STOCK');
  });
});

describe('Consultation, isolation client et annulation (F04/RG01/RG05/RG06/RG08/RG11)', () => {
  it('RG11 — GET sans réservation → 200 []', async () => {
    const res = await request(app).get('/api/reservations').query({ customerId: 'alice' });
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it('RG11 — GET ne renvoie que les réservations du client, annulées incluses, jamais celles d’un autre', async () => {
    const kept = await book(app, { eventId: 'summer-festival', customerId: 'alice', quantity: 1 });
    const cancelled = await book(app, { eventId: 'boundary-48h', customerId: 'alice', quantity: 2 });
    await book(app, { eventId: 'summer-festival', customerId: 'bob', quantity: 3 });
    expect((await cancel(app, cancelled.body.id, 'alice')).status).toBe(200);

    const res = await request(app).get('/api/reservations').query({ customerId: 'alice' });

    expect(res.status).toBe(200);
    expect(res.body).toHaveLength(2);
    expect(res.body).toEqual(
      expect.arrayContaining([
        { ...kept.body, status: 'CONFIRMED' },
        { ...cancelled.body, status: 'CANCELLED' },
      ]),
    );
    expect(res.body.every((r: { customerId: string }) => r.customerId === 'alice')).toBe(true);
  });

  it('RG08/RG05 — annulation à exactement 48 h : 200 CANCELLED, montants conservés, stock restauré', async () => {
    const created = await book(app, { eventId: 'boundary-48h', customerId: 'alice', quantity: 3, promoCode: 'FESTIVAL10' });
    expect(created.status).toBe(201);
    expect(await stockOf(pool, 'boundary-48h')).toBe(27);

    const res = await cancel(app, created.body.id, 'alice');

    expect(res.status).toBe(200);
    expect(res.body).toEqual({ ...created.body, status: 'CANCELLED' });
    expect(res.body).toMatchObject({ subtotalCents: 12000, discountCents: 1200, totalCents: 10800, promoCode: 'FESTIVAL10' });
    expect(await stockOf(pool, 'boundary-48h')).toBe(30);
    expect(await reservationRow(pool, created.body.id)).toMatchObject({
      status: 'CANCELLED',
      subtotal_cents: 12000,
      discount_cents: 1200,
      total_cents: 10800,
      promo_code: 'FESTIVAL10',
    });
    await assertDbInvariants(pool);
  });

  it('RG01/RG05 — les billets annulés ne comptent plus dans la limite de 5 (5, annule, 5 à nouveau)', async () => {
    const first = await book(app, { eventId: 'boundary-48h', customerId: 'alice', quantity: 5 });
    expect(first.status).toBe(201);
    expect((await cancel(app, first.body.id, 'alice')).status).toBe(200);

    const again = await book(app, { eventId: 'boundary-48h', customerId: 'alice', quantity: 5 });

    expect(again.status).toBe(201);
    expect(await stockOf(pool, 'boundary-48h')).toBe(25);
    await assertDbInvariants(pool);
  });

  it('RG06 — double annulation : 409 ALREADY_CANCELLED, stock restauré une seule fois', async () => {
    const created = await book(app, { eventId: 'boundary-48h', customerId: 'alice', quantity: 2 });
    expect((await cancel(app, created.body.id, 'alice')).status).toBe(200);

    const second = await cancel(app, created.body.id, 'alice');

    expectError(second, 409, 'ALREADY_CANCELLED');
    expect(await stockOf(pool, 'boundary-48h')).toBe(30);
    await assertDbInvariants(pool);
  });

  it('RG08 — annulation de last-minute à 47 h : 409 CANCELLATION_CLOSED, statut et stock inchangés', async () => {
    const created = await book(app, { eventId: 'last-minute', customerId: 'alice', quantity: 2 });
    expect(await stockOf(pool, 'last-minute')).toBe(28);

    const res = await cancel(app, created.body.id, 'alice');

    expectError(res, 409, 'CANCELLATION_CLOSED');
    expect((await reservationRow(pool, created.body.id))?.status).toBe('CONFIRMED');
    expect(await stockOf(pool, 'last-minute')).toBe(28);
  });

  it('RG08 — 1 ms après la borne des 48 h : 409 CANCELLATION_CLOSED', async () => {
    const created = await book(app, { eventId: 'boundary-48h', customerId: 'alice', quantity: 1 });
    const justAfter = createIntegrationApp(pool, '2030-06-01T10:00:00.001Z');

    const res = await cancel(justAfter, created.body.id, 'alice');

    expectError(res, 409, 'CANCELLATION_CLOSED');
    expect(await stockOf(pool, 'boundary-48h')).toBe(29);
  });

  it('RG05 — annuler la réservation d’un autre client : 404 RESERVATION_NOT_FOUND, statut et stock inchangés', async () => {
    const created = await book(app, { eventId: 'boundary-48h', customerId: 'alice', quantity: 2 });

    const res = await cancel(app, created.body.id, 'bob');

    expectError(res, 404, 'RESERVATION_NOT_FOUND');
    expect((await reservationRow(pool, created.body.id))?.status).toBe('CONFIRMED');
    expect(await stockOf(pool, 'boundary-48h')).toBe(28);
  });

  it('RG05 — annuler une réservation inexistante : 404 RESERVATION_NOT_FOUND', async () => {
    const res = await cancel(app, 'inexistante', 'alice');
    expectError(res, 404, 'RESERVATION_NOT_FOUND');
  });

  it('§6.4 — déjà annulée ET hors délai : 409 ALREADY_CANCELLED prime sur CANCELLATION_CLOSED', async () => {
    // Réservation puis annulation à 48 h pile de last-minute (2030-06-03T09:00Z), donc autorisée.
    const earlier = createIntegrationApp(pool, '2030-06-01T09:00:00Z');
    const created = await book(earlier, { eventId: 'last-minute', customerId: 'alice', quantity: 1 });
    expect((await cancel(earlier, created.body.id, 'alice')).status).toBe(200);

    // À FESTIVAL_NOW, last-minute est à 47 h : les deux refus s'appliqueraient.
    const res = await cancel(app, created.body.id, 'alice');

    expectError(res, 409, 'ALREADY_CANCELLED');
    expect(await stockOf(pool, 'last-minute')).toBe(30);
  });

  it('§6.4 — réservation d’un autre client déjà annulée : 404 RESERVATION_NOT_FOUND prime sur ALREADY_CANCELLED', async () => {
    const created = await book(app, { eventId: 'boundary-48h', customerId: 'alice', quantity: 1 });
    expect((await cancel(app, created.body.id, 'alice')).status).toBe(200);

    expectError(await cancel(app, created.body.id, 'bob'), 404, 'RESERVATION_NOT_FOUND');
  });

  it('§6.4 — customerId invalide à l’annulation : 400 INVALID_INPUT avant la recherche', async () => {
    expectError(await cancel(app, 'inexistante', 'Bob'), 400, 'INVALID_INPUT');
  });
});

describe('Devis F02 — POST /api/reservations/quote sur PostgreSQL réel', () => {
  it('calcule le total avec FESTIVAL10 depuis la base, sans créer de réservation ni toucher au stock', async () => {
    const before = await snapshot('summer-festival');
    const res = await request(app)
      .post('/api/reservations/quote')
      .send({ eventId: 'summer-festival', quantity: 2, promoCode: 'FESTIVAL10' });
    expect(res.status).toBe(200);
    expect(res.body).toEqual({
      eventId: 'summer-festival',
      quantity: 2,
      unitPriceCents: 4995,
      subtotalCents: 9990,
      discountCents: 999,
      totalCents: 8991,
      promoCode: 'FESTIVAL10',
    });
    expect(await snapshot('summer-festival')).toEqual(before);
    await assertDbInvariants(pool);
  });

  it('le devis suit le tarif courant ; une réservation confirmée garde le sien (§5.1)', async () => {
    const booked = await book(app, { eventId: 'rush-festival', customerId: 'alice', quantity: 1 });
    await pool.query('UPDATE events SET unit_price_cents = 4000 WHERE id = $1', ['rush-festival']);
    const quote = await request(app).post('/api/reservations/quote').send({ eventId: 'rush-festival', quantity: 1 });
    expect(quote.body.totalCents).toBe(4000);
    expect((await reservationRow(pool, booked.body.id))?.total_cents).toBe(3500);
  });

  it('422 INVALID_PROMO_CODE pour EXPIRED10, sans effet de bord', async () => {
    const before = await snapshot('summer-festival');
    const res = await request(app)
      .post('/api/reservations/quote')
      .send({ eventId: 'summer-festival', quantity: 1, promoCode: 'EXPIRED10' });
    expectError(res, 422, 'INVALID_PROMO_CODE');
    expect(await snapshot('summer-festival')).toEqual(before);
  });
});
