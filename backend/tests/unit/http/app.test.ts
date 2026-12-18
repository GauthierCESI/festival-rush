import type { Express } from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createFixedClock } from '../../../src/domain/clock.js';
import { AppError } from '../../../src/domain/errors.js';
import type { ReservationStore } from '../../../src/application/ports.js';
import type { EventRepository } from '../../../src/domain/types.js';
import { createApp } from '../../../src/http/app.js';
import { referenceEvents, referencePromoCodes } from '../../helpers/fixtures.js';
import { InMemoryEventRepository, SAMPLE_EVENTS } from '../../helpers/inMemoryEventRepository.js';
import { InMemoryReservationStore } from '../../helpers/inMemoryReservationStore.js';

const clock = createFixedClock('2030-06-01T10:00:00Z');

function buildApp(
  overrides: {
    healthCheck?: () => Promise<void>;
    eventRepository?: EventRepository;
    reservationStore?: ReservationStore;
    corsOrigins?: readonly string[];
  } = {},
): Express {
  return createApp({
    healthCheck: overrides.healthCheck ?? (async () => undefined),
    eventRepository: overrides.eventRepository ?? new InMemoryEventRepository(SAMPLE_EVENTS),
    reservationStore: overrides.reservationStore ?? new InMemoryReservationStore(referenceEvents(), referencePromoCodes()),
    clock,
    corsOrigins: overrides.corsOrigins,
  });
}

describe('GET /api/health', () => {
  it('200 { status: "ok" } quand la base répond', async () => {
    const healthCheck = vi.fn(async () => undefined);
    const res = await request(buildApp({ healthCheck })).get('/api/health');
    expect(res.status).toBe(200);
    expect(res.body).toEqual({ status: 'ok' });
    expect(healthCheck).toHaveBeenCalledOnce();
  });

  it('503 { status: "unavailable" } quand la base ne répond pas', async () => {
    const res = await request(buildApp({ healthCheck: async () => Promise.reject(new Error('ECONNREFUSED')) })).get(
      '/api/health',
    );
    expect(res.status).toBe(503);
    expect(res.body).toEqual({ status: 'unavailable' });
  });
});

describe('GET /api/events', () => {
  it('200 avec la liste des événements', async () => {
    const res = await request(buildApp()).get('/api/events');
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/application\/json/);
    expect(res.body).toEqual(SAMPLE_EVENTS);
  });

  it('200 avec un tableau vide si aucun événement', async () => {
    const res = await request(buildApp({ eventRepository: new InMemoryEventRepository([]) })).get('/api/events');
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it('500 INTERNAL_ERROR sans fuite de détails si le repository échoue', async () => {
    const failing: EventRepository = {
      findAll: async () => Promise.reject(new Error('secret: connexion perdue')),
      findById: async () => null,
    };
    const res = await request(buildApp({ eventRepository: failing })).get('/api/events');
    expect(res.status).toBe(500);
    expect(res.body).toEqual({ error: { code: 'INTERNAL_ERROR', message: 'Une erreur interne est survenue.' } });
    expect(JSON.stringify(res.body)).not.toContain('secret');
  });
});

describe('GET /api/events/:id', () => {
  it('200 avec l\'événement demandé', async () => {
    const res = await request(buildApp()).get('/api/events/summer-festival');
    expect(res.status).toBe(200);
    expect(res.body).toEqual(SAMPLE_EVENTS[0]);
  });

  it('404 EVENT_NOT_FOUND si l\'événement n\'existe pas', async () => {
    const res = await request(buildApp()).get('/api/events/inconnu');
    expect(res.status).toBe(404);
    expect(res.body.error.code).toBe('EVENT_NOT_FOUND');
    expect(res.body.error.message).toEqual(expect.any(String));
    expect(res.body.error.message).toContain('inconnu');
  });
});

describe('Corps JSON', () => {
  it('400 INVALID_INPUT pour un JSON malformé', async () => {
    const res = await request(buildApp())
      .post('/api/reservations')
      .set('Content-Type', 'application/json')
      .send('{"eventId": "summer-festival",');
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: { code: 'INVALID_INPUT', message: 'Corps de requête JSON invalide.' } });
  });

  it('400 INVALID_INPUT pour un charset non supporté', async () => {
    const res = await request(buildApp())
      .post('/api/reservations')
      .set('Content-Type', 'application/json; charset=klingon')
      .send('{}');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_INPUT');
  });
});

const RESERVATION_KEYS = [
  'customerId',
  'discountCents',
  'eventId',
  'id',
  'promoCode',
  'quantity',
  'status',
  'subtotalCents',
  'totalCents',
  'unitPriceCents',
];

describe('POST /api/reservations', () => {
  let app: Express;
  let store: InMemoryReservationStore;
  beforeEach(() => {
    store = new InMemoryReservationStore(referenceEvents(), referencePromoCodes());
    app = buildApp({ reservationStore: store });
  });

  const body = (overrides: Record<string, unknown> = {}) => ({
    eventId: 'summer-festival',
    customerId: 'alice',
    quantity: 2,
    paymentOutcome: 'accepted',
    ...overrides,
  });

  it('201 avec la réservation (schéma exact, montants entiers calculés côté serveur)', async () => {
    const res = await request(app).post('/api/reservations').send(body({ promoCode: 'FESTIVAL10', totalCents: 1 }));
    expect(res.status).toBe(201);
    expect(res.headers['content-type']).toMatch(/application\/json/);
    expect(Object.keys(res.body).sort()).toEqual(RESERVATION_KEYS);
    expect(res.body).toEqual({
      id: expect.any(String),
      eventId: 'summer-festival',
      customerId: 'alice',
      quantity: 2,
      unitPriceCents: 4995,
      subtotalCents: 9990,
      discountCents: 999,
      totalCents: 8991,
      promoCode: 'FESTIVAL10',
      status: 'CONFIRMED',
    });
    expect(res.body.id.length).toBeGreaterThan(0);
  });

  it('201 sans code promo : promoCode null', async () => {
    const res = await request(app).post('/api/reservations').send(body());
    expect(res.status).toBe(201);
    expect(res.body.promoCode).toBeNull();
    expect(res.body.discountCents).toBe(0);
  });

  it.each([
    ['quantité chaîne', body({ quantity: '2' }), 400, 'INVALID_INPUT'],
    ['quantité 6', body({ quantity: 6 }), 400, 'INVALID_INPUT'],
    ['customerId majuscule', body({ customerId: 'Alice' }), 400, 'INVALID_INPUT'],
    ['promoCode vide', body({ promoCode: '' }), 400, 'INVALID_INPUT'],
    ['paymentOutcome invalide', body({ paymentOutcome: 'ok' }), 400, 'INVALID_INPUT'],
    ['événement inconnu', body({ eventId: 'inconnu' }), 404, 'EVENT_NOT_FOUND'],
    ['code expiré', body({ promoCode: 'EXPIRED10' }), 422, 'INVALID_PROMO_CODE'],
    ['code mauvaise casse', body({ promoCode: 'festival10' }), 422, 'INVALID_PROMO_CODE'],
    ['stock épuisé', body({ eventId: 'sold-out', quantity: 1 }), 409, 'INSUFFICIENT_STOCK'],
    ['paiement refusé', body({ paymentOutcome: 'declined' }), 422, 'PAYMENT_DECLINED'],
    ['priorité validation > événement', body({ eventId: 'inconnu', quantity: 0 }), 400, 'INVALID_INPUT'],
    ['priorité événement > promo', body({ eventId: 'inconnu', promoCode: 'NOPE' }), 404, 'EVENT_NOT_FOUND'],
    ['priorité promo > stock', body({ eventId: 'sold-out', quantity: 1, promoCode: 'NOPE' }), 422, 'INVALID_PROMO_CODE'],
    ['priorité stock > paiement', body({ eventId: 'sold-out', quantity: 1, paymentOutcome: 'declined' }), 409, 'INSUFFICIENT_STOCK'],
  ])('%s → %i %s', async (_label, payload, status, code) => {
    const res = await request(app).post('/api/reservations').send(payload);
    expect(res.status).toBe(status);
    expect(res.body).toEqual({ error: { code, message: expect.any(String) } });
  });

  it('409 CUSTOMER_LIMIT_EXCEEDED au-delà de 5 billets cumulés', async () => {
    await request(app).post('/api/reservations').send(body({ quantity: 3 })).expect(201);
    const res = await request(app).post('/api/reservations').send(body({ quantity: 3 }));
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CUSTOMER_LIMIT_EXCEEDED');
  });

  it('400 INVALID_INPUT pour un corps tableau ou absent', async () => {
    expect((await request(app).post('/api/reservations').send([body()])).body.error.code).toBe('INVALID_INPUT');
    const res = await request(app).post('/api/reservations');
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_INPUT');
  });

  it('RG07 — paiement refusé : aucun effet de bord', async () => {
    await request(app).post('/api/reservations').send(body({ paymentOutcome: 'declined' })).expect(422);
    expect(store.allReservations()).toEqual([]);
    expect(store.event('summer-festival')?.availableStock).toBe(500);
  });
});

describe('POST /api/reservations/quote — devis F02', () => {
  let app: Express;
  let store: InMemoryReservationStore;
  beforeEach(() => {
    store = new InMemoryReservationStore(referenceEvents(), referencePromoCodes());
    app = buildApp({ reservationStore: store });
  });

  it('200 avec le devis calculé par le serveur (prix client ignoré), sans effet de bord', async () => {
    const res = await request(app)
      .post('/api/reservations/quote')
      .send({ eventId: 'summer-festival', quantity: 1, promoCode: 'FESTIVAL10', totalCents: 1 });
    expect(res.status).toBe(200);
    expect(res.headers['content-type']).toMatch(/application\/json/);
    expect(res.body).toEqual({
      eventId: 'summer-festival',
      quantity: 1,
      unitPriceCents: 4995,
      subtotalCents: 4995,
      discountCents: 500,
      totalCents: 4495,
      promoCode: 'FESTIVAL10',
    });
    expect(store.allReservations()).toHaveLength(0);
    expect(store.event('summer-festival')?.availableStock).toBe(500);
  });

  it('422 INVALID_PROMO_CODE pour un code inconnu ; 404 EVENT_NOT_FOUND ; 400 INVALID_INPUT', async () => {
    const quote = (body: Record<string, unknown>) => request(app).post('/api/reservations/quote').send(body);
    expect((await quote({ eventId: 'summer-festival', quantity: 1, promoCode: 'NOPE' })).body.error.code).toBe('INVALID_PROMO_CODE');
    expect((await quote({ eventId: 'nope', quantity: 1 })).status).toBe(404);
    const invalid = await quote({ eventId: 'summer-festival', quantity: '1' });
    expect(invalid.status).toBe(400);
    expect(invalid.body.error.code).toBe('INVALID_INPUT');
  });
});

describe('GET /api/reservations', () => {
  it('200 [] si aucune réservation', async () => {
    const res = await request(buildApp()).get('/api/reservations').query({ customerId: 'alice' });
    expect(res.status).toBe(200);
    expect(res.body).toEqual([]);
  });

  it('200 avec les réservations du client uniquement, annulées incluses', async () => {
    const app = buildApp();
    const mine = await request(app)
      .post('/api/reservations')
      .send({ eventId: 'summer-festival', customerId: 'alice', quantity: 1, paymentOutcome: 'accepted' });
    await request(app)
      .post('/api/reservations')
      .send({ eventId: 'summer-festival', customerId: 'bob', quantity: 1, paymentOutcome: 'accepted' });
    await request(app).post(`/api/reservations/${mine.body.id}/cancel`).send({ customerId: 'alice' }).expect(200);

    const res = await request(app).get('/api/reservations').query({ customerId: 'alice' });
    expect(res.status).toBe(200);
    expect(res.body).toEqual([{ ...mine.body, status: 'CANCELLED' }]);
  });

  it.each([{}, { customerId: 'Alice' }, { customerId: '' }])('400 INVALID_INPUT pour %j', async (query) => {
    const res = await request(buildApp()).get('/api/reservations').query(query);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_INPUT');
  });

  it('400 INVALID_INPUT si customerId est répété (tableau)', async () => {
    const res = await request(buildApp()).get('/api/reservations?customerId=alice&customerId=bob');
    expect(res.status).toBe(400);
  });
});

describe('POST /api/reservations/:id/cancel', () => {
  let app: Express;
  let store: InMemoryReservationStore;
  beforeEach(() => {
    store = new InMemoryReservationStore(referenceEvents(), referencePromoCodes());
    app = buildApp({ reservationStore: store });
  });

  async function reserve(eventId: string, quantity = 2): Promise<string> {
    const res = await request(app)
      .post('/api/reservations')
      .send({ eventId, customerId: 'alice', quantity, paymentOutcome: 'accepted' })
      .expect(201);
    return res.body.id as string;
  }

  it('200 avec la réservation annulée (tous les champs conservés) et stock restitué', async () => {
    const id = await reserve('boundary-48h', 3);
    const res = await request(app).post(`/api/reservations/${id}/cancel`).send({ customerId: 'alice' });
    expect(res.status).toBe(200);
    expect(Object.keys(res.body).sort()).toEqual(RESERVATION_KEYS);
    expect(res.body).toMatchObject({ id, quantity: 3, status: 'CANCELLED', totalCents: 12000 });
    expect(store.event('boundary-48h')?.availableStock).toBe(30);
  });

  it('409 ALREADY_CANCELLED au second appel', async () => {
    const id = await reserve('summer-festival');
    await request(app).post(`/api/reservations/${id}/cancel`).send({ customerId: 'alice' }).expect(200);
    const res = await request(app).post(`/api/reservations/${id}/cancel`).send({ customerId: 'alice' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('ALREADY_CANCELLED');
  });

  it('409 CANCELLATION_CLOSED à moins de 48 h', async () => {
    const id = await reserve('last-minute');
    const res = await request(app).post(`/api/reservations/${id}/cancel`).send({ customerId: 'alice' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('CANCELLATION_CLOSED');
  });

  it('404 RESERVATION_NOT_FOUND pour un autre client ou un id inconnu', async () => {
    const id = await reserve('summer-festival');
    const other = await request(app).post(`/api/reservations/${id}/cancel`).send({ customerId: 'bob' });
    expect(other.status).toBe(404);
    expect(other.body.error.code).toBe('RESERVATION_NOT_FOUND');
    const unknown = await request(app).post('/api/reservations/inconnue/cancel').send({ customerId: 'alice' });
    expect(unknown.status).toBe(404);
    expect(unknown.body.error.code).toBe('RESERVATION_NOT_FOUND');
  });

  it.each([undefined, {}, { customerId: 'Alice' }])('400 INVALID_INPUT pour le corps %j', async (payload) => {
    const res = await request(app).post('/api/reservations/r-1/cancel').send(payload);
    expect(res.status).toBe(400);
    expect(res.body.error.code).toBe('INVALID_INPUT');
  });
});

describe('Middleware d\'erreur', () => {
  it('sérialise une AppError avec son statut', async () => {
    const repo: EventRepository = {
      findAll: async () => Promise.reject(AppError.of('INVALID_INPUT', 'Paramètre invalide.')),
      findById: async () => null,
    };
    const res = await request(buildApp({ eventRepository: repo })).get('/api/events');
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: { code: 'INVALID_INPUT', message: 'Paramètre invalide.' } });
  });

  it('n\'expose pas X-Powered-By ni de CORS générique par défaut (même origine via nginx)', async () => {
    const res = await request(buildApp()).get('/api/health').set('Origin', 'https://evil.example');
    expect(res.status).toBe(200);
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('CORS limité aux origines configurées', async () => {
    const app = buildApp({ corsOrigins: ['http://localhost:8080'] });
    const allowed = await request(app).get('/api/health').set('Origin', 'http://localhost:8080');
    expect(allowed.headers['access-control-allow-origin']).toBe('http://localhost:8080');
    const denied = await request(app).get('/api/health').set('Origin', 'https://evil.example');
    expect(denied.headers['access-control-allow-origin']).toBeUndefined();
  });

  it('400 INVALID_INPUT pour un corps JSON de plus de 16 ko', async () => {
    const res = await request(buildApp())
      .post('/api/reservations')
      .set('Content-Type', 'application/json')
      .send(
        JSON.stringify({
          eventId: 'summer-festival',
          customerId: 'alice',
          quantity: 1,
          paymentOutcome: 'accepted',
          padding: 'x'.repeat(17 * 1024),
        }),
      );
    expect(res.status).toBe(400);
    expect(res.body).toEqual({ error: { code: 'INVALID_INPUT', message: 'Corps de requête invalide.' } });
  });
});
