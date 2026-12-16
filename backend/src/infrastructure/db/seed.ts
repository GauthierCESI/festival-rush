import type pg from 'pg';
import { insertFixtures } from './fixtures.js';
import { withPgTransaction } from './pool.js';
import { initSchema } from './schema.js';

// Verrou consultatif partagé : évite que deux processus seedent / réinitialisent en même temps.
const SEED_LOCK_KEY = 20300601;

/** Transaction sérialisée par le verrou consultatif de seed. */
function inTransaction<T>(pool: pg.Pool, work: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  return withPgTransaction(pool, async (client) => {
    await client.query('SELECT pg_advisory_xact_lock($1)', [SEED_LOCK_KEY]);
    return work(client);
  });
}

/**
 * Démarrage normal : crée le schéma si besoin et insère les fixtures
 * UNIQUEMENT si la table `events` est vide. Ne réinitialise jamais une base existante.
 * @returns true si les fixtures ont été insérées.
 */
export async function ensureDatabaseReady(pool: pg.Pool): Promise<boolean> {
  await initSchema(pool);
  return inTransaction(pool, async (client) => {
    const { rows } = await client.query<{ count: number }>('SELECT COUNT(*)::int AS count FROM events');
    if ((rows[0]?.count ?? 0) > 0) {
      return false;
    }
    await insertFixtures(client);
    return true;
  });
}

/** `npm run db:reset` : vide les tables et réinsère les fixtures exactes (jamais exposé en HTTP). */
export async function resetDatabase(pool: pg.Pool): Promise<void> {
  await initSchema(pool);
  await inTransaction(pool, async (client) => {
    await client.query('TRUNCATE TABLE reservations, promo_codes, events');
    await insertFixtures(client);
  });
}
