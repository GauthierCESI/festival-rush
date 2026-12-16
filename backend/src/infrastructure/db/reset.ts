/**
 * CLI : réinitialise la base aux fixtures du TP.
 *   - en conteneur : `npm run db:reset` (JS compilé dans dist/)
 *   - en local     : `npm run db:reset:dev` (tsx)
 */
import { createPool } from './pool.js';
import { resetDatabase } from './seed.js';

const pool = createPool();
try {
  await resetDatabase(pool);
  console.log('Base Festival Rush réinitialisée (5 événements, 2 codes promo, 0 réservation).');
} catch (error) {
  console.error('Échec de la réinitialisation de la base :', error);
  process.exitCode = 1;
} finally {
  await pool.end();
}
