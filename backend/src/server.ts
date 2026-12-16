import { createClock } from './domain/clock.js';
import { createApp } from './http/app.js';
import { createPool } from './infrastructure/db/pool.js';
import { ensureDatabaseReady } from './infrastructure/db/seed.js';
import { createPgHealthCheck, PgEventRepository } from './infrastructure/repositories/pgEventRepository.js';

const port = Number(process.env.PORT ?? 3000);
const pool = createPool();
const clock = createClock();

const seeded = await ensureDatabaseReady(pool);
console.log(seeded ? 'Base vide : fixtures insérées.' : 'Base existante conservée (pas de reseed).');

const app = createApp({
  healthCheck: createPgHealthCheck(pool),
  eventRepository: new PgEventRepository(pool),
  clock,
});

const server = app.listen(port, () => {
  console.log(`Festival Rush API sur http://localhost:${port} (FESTIVAL_NOW=${clock.now().toISOString()})`);
});

function shutdown(signal: string): void {
  console.log(`${signal} reçu, arrêt…`);
  server.close(() => {
    void pool.end().finally(() => process.exit(0));
  });
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
