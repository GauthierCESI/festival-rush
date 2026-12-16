import cors from 'cors';
import express, { type Express } from 'express';
import type { Clock } from '../domain/clock.js';
import type { EventRepository } from '../domain/types.js';
import { errorHandler } from './errorHandler.js';
import { createEventsRouter } from './routes/events.js';
import { createHealthRouter, type HealthCheck } from './routes/health.js';
import { createReservationsRouter } from './routes/reservations.js';

export interface AppDependencies {
  healthCheck: HealthCheck;
  eventRepository: EventRepository;
  clock: Clock;
}

/** Fabrique l'application Express sans ouvrir de port (testable avec Supertest). */
export function createApp(deps: AppDependencies): Express {
  const app = express();
  app.disable('x-powered-by');
  app.use(cors());
  app.use(express.json());

  app.use('/api/health', createHealthRouter(deps.healthCheck));
  app.use('/api/events', createEventsRouter(deps.eventRepository));
  app.use('/api/reservations', createReservationsRouter({ clock: deps.clock, eventRepository: deps.eventRepository }));

  app.use(errorHandler);
  return app;
}
