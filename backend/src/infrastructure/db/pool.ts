import pg from 'pg';

export const DEFAULT_DATABASE_URL = 'postgres://festival:festival@localhost:5432/festival_rush';

export function createPool(connectionString: string = process.env.DATABASE_URL || DEFAULT_DATABASE_URL): pg.Pool {
  return new pg.Pool({ connectionString });
}

/** Sous-ensemble de `pg.Pool` / `pg.PoolClient` utilisé pour exécuter des requêtes. */
export type Queryable = Pick<pg.Pool, 'query'>;
