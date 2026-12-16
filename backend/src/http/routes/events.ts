import { Router } from 'express';
import { AppError } from '../../domain/errors.js';
import type { EventRepository } from '../../domain/types.js';

export function createEventsRouter(eventRepository: EventRepository): Router {
  const router = Router();

  router.get('/', async (_req, res) => {
    res.status(200).json(await eventRepository.findAll());
  });

  router.get('/:id', async (req, res) => {
    const event = await eventRepository.findById(req.params.id);
    if (!event) {
      throw AppError.of('EVENT_NOT_FOUND', `Événement introuvable : ${req.params.id}.`);
    }
    res.status(200).json(event);
  });

  return router;
}
