import { Router } from 'express';
import type { Clock } from '../../domain/clock.js';
import { AppError } from '../../domain/errors.js';
import type { EventRepository } from '../../domain/types.js';

export interface ReservationsRouterDeps {
  clock: Clock;
  eventRepository: EventRepository;
}

/**
 * STARTER — routes volontairement non implémentées (501).
 * Elles seront branchées sur les modules métier écrits en TDD (Missions 2 & 3, RG01–RG11).
 */
export function createReservationsRouter(_deps: ReservationsRouterDeps): Router {
  const router = Router();

  router.post('/', () => {
    throw AppError.of('NOT_IMPLEMENTED', 'Réservation non implémentée (starter).');
  });

  router.get('/', () => {
    throw AppError.of('NOT_IMPLEMENTED', 'Consultation des réservations non implémentée (starter).');
  });

  router.post('/:id/cancel', () => {
    throw AppError.of('NOT_IMPLEMENTED', 'Annulation non implémentée (starter).');
  });

  return router;
}
