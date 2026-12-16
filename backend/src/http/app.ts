import cors from 'cors';
import express, { type Express } from 'express';
import type { ReservationStore } from '../application/ports.js';
import { ReservationService } from '../application/reservationService.js';
import type { Clock } from '../domain/clock.js';
import type { EventRepository } from '../domain/types.js';
import { errorHandler } from './errorHandler.js';
import { createEventsRouter } from './routes/events.js';
import { createHealthRouter, type HealthCheck } from './routes/health.js';
import { createReservationsRouter } from './routes/reservations.js';

export interface AppDependencies {
  healthCheck: HealthCheck;
  eventRepository: EventRepository;
  reservationStore: ReservationStore;
  clock: Clock;
  /** Origines autorisées en CORS. Vide ou absent : même origine uniquement (nginx sert front et `/api`). */
  corsOrigins?: readonly string[];
}

/** Taille maximale d'un corps JSON (au-delà : `400 INVALID_INPUT`). */
const JSON_BODY_LIMIT = '16kb';

/** Fabrique l'application Express sans ouvrir de port (testable avec Supertest). */
export function createApp(deps: AppDependencies): Express {
  const app = express();
  app.disable('x-powered-by');
  if (deps.corsOrigins && deps.corsOrigins.length > 0) {
    app.use(cors({ origin: [...deps.corsOrigins] }));
  }
  app.use(express.json({ limit: JSON_BODY_LIMIT }));

  app.use('/api/health', createHealthRouter(deps.healthCheck));
  app.use('/api/events', createEventsRouter(deps.eventRepository));
  app.use('/api/reservations', createReservationsRouter(new ReservationService(deps.reservationStore, deps.clock)));

  app.use(errorHandler);
  return app;
}
