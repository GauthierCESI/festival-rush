import pg from 'pg';

/** Aucun identifiant n'est codé en dur (Sonar S6698) : la connexion vient toujours de l'environnement. */
function databaseUrlFromEnv(): string {
  const url = process.env.DATABASE_URL?.trim();
  if (!url) {
    throw new Error('DATABASE_URL est obligatoire (ex. postgres://user:password@host:5432/base).');
  }
  return url;
}

export function createPool(connectionString: string = databaseUrlFromEnv()): pg.Pool {
  return new pg.Pool({ connectionString, max: 20, idleTimeoutMillis: 30_000, connectionTimeoutMillis: 10_000 });
}

/**
 * Exécute `work` dans une transaction sur une connexion dédiée du pool :
 * `BEGIN` → travail → `COMMIT`, ou `ROLLBACK` (erreur relancée) ; la connexion est toujours libérée.
 */
export async function withPgTransaction<T>(pool: pg.Pool, work: (client: pg.PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    const result = await work(client);
    await client.query('COMMIT');
    return result;
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

/** Sous-ensemble de `pg.Pool` / `pg.PoolClient` utilisé pour exécuter des requêtes. */
export type Queryable = Pick<pg.Pool, 'query'>;
