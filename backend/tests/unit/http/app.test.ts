import type { Express } from 'express';
import request from 'supertest';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { createFixedClock } from '../../../src/domain/clock.js';
import { AppError } from '../../../src/domain/errors.js';
import type { EventRepository } from '../../../src/domain/types.js';
import { createApp } from '../../../src/http/app.js';
import { InMemoryEventRepository, SAMPLE_EVENTS } from '../../helpers/inMemoryEventRepository.js';

const clock = createFixedClock('2030-06-01T10:00:00Z');

function buildApp(overrides: { healthCheck?: () => Promise<void>; eventRepository?: EventRepository } = {}): Express {
  return createApp({
    healthCheck: overrides.healthCheck ?? (async () => undefined),
    eventRepository: overrides.eventRepository ?? new InMemoryEventRepository(SAMPLE_EVENTS),
    clock,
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

describe('Routes de réservation (stubs du starter)', () => {
  let app: Express;
  beforeEach(() => {
    app = buildApp();
  });

  it('POST /api/reservations → 501 NOT_IMPLEMENTED', async () => {
    const res = await request(app)
      .post('/api/reservations')
      .send({ eventId: 'summer-festival', customerId: 'alice', quantity: 2 });
    expect(res.status).toBe(501);
    expect(res.body).toEqual({
      error: { code: 'NOT_IMPLEMENTED', message: 'Réservation non implémentée (starter).' },
    });
  });

  it('GET /api/reservations → 501 NOT_IMPLEMENTED', async () => {
    const res = await request(app).get('/api/reservations').query({ customerId: 'alice' });
    expect(res.status).toBe(501);
    expect(res.body).toEqual({
      error: { code: 'NOT_IMPLEMENTED', message: 'Consultation des réservations non implémentée (starter).' },
    });
  });

  it('POST /api/reservations/:id/cancel → 501 NOT_IMPLEMENTED', async () => {
    const res = await request(app).post('/api/reservations/r-1/cancel');
    expect(res.status).toBe(501);
    expect(res.body).toEqual({
      error: { code: 'NOT_IMPLEMENTED', message: 'Annulation non implémentée (starter).' },
    });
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

  it('n\'expose pas l\'en-tête X-Powered-By et autorise CORS', async () => {
    const res = await request(buildApp()).get('/api/health').set('Origin', 'http://localhost:8080');
    expect(res.headers['x-powered-by']).toBeUndefined();
    expect(res.headers['access-control-allow-origin']).toBe('*');
  });
});
