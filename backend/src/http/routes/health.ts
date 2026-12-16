import { Router } from 'express';

/** Résout si la base répond, rejette sinon. */
export type HealthCheck = () => Promise<void>;

export function createHealthRouter(healthCheck: HealthCheck): Router {
  const router = Router();
  router.get('/', async (_req, res) => {
    try {
      await healthCheck();
      res.status(200).json({ status: 'ok' });
    } catch {
      res.status(503).json({ status: 'unavailable' });
    }
  });
  return router;
}
