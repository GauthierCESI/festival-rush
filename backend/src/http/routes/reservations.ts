import { Router } from 'express';
import type { ReservationService } from '../../application/reservationService.js';

/** Routes minces : parsing HTTP → cas d'usage → statut. Les règles vivent dans le domaine. */
export function createReservationsRouter(service: ReservationService): Router {
  const router = Router();

  router.post('/', async (req, res) => {
    res.status(201).json(await service.createReservation(req.body));
  });

  router.get('/', async (req, res) => {
    res.status(200).json(await service.listReservations(req.query.customerId));
  });

  router.post('/:id/cancel', async (req, res) => {
    res.status(200).json(await service.cancelReservation(req.params.id, req.body));
  });

  return router;
}
