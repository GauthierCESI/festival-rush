import type pg from 'pg';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createPool, withPgTransaction } from '../../../src/infrastructure/db/pool.js';

const pools: Array<ReturnType<typeof createPool>> = [];
afterEach(async () => {
  await Promise.all(pools.splice(0).map((pool) => pool.end()));
});

describe('createPool', () => {
  it('utilise DATABASE_URL si définie (sans se connecter)', () => {
    vi.stubEnv('DATABASE_URL', 'postgres://u:p@db:5432/x');
    const pool = createPool();
    pools.push(pool);
    expect(pool.options.connectionString).toBe('postgres://u:p@db:5432/x');
  });

  it.each([['absente', undefined], ['vide', ''], ['blanche', '   ']])(
    'Sonar S6698 — refuse de démarrer si DATABASE_URL est %s (aucun identifiant codé en dur)',
    (_label, value) => {
      vi.stubEnv('DATABASE_URL', value as string);
      if (value === undefined) delete process.env.DATABASE_URL;
      expect(() => createPool()).toThrow(/DATABASE_URL/);
    },
  );

  it('borne explicitement le pool (taille, inactivité, délai de connexion)', () => {
    const pool = createPool('postgres://u:p@db:5432/x');
    pools.push(pool);
    expect(pool.options.max).toBe(20);
    expect(pool.options.idleTimeoutMillis).toBe(30_000);
    expect(pool.options.connectionTimeoutMillis).toBe(10_000);
  });
});

/** Faux pool qui enregistre le SQL exécuté sur la connexion empruntée. */
function fakePool() {
  const statements: string[] = [];
  const release = vi.fn();
  const client = {
    query: vi.fn(async (sql: string) => {
      statements.push(sql);
      return { rows: [] };
    }),
    release,
  };
  const pool = { connect: vi.fn(async () => client) } as unknown as pg.Pool;
  return { pool, client, statements, release };
}

describe('withPgTransaction', () => {
  it('BEGIN → travail sur la connexion → COMMIT, renvoie le résultat et libère la connexion', async () => {
    const { pool, client, statements, release } = fakePool();
    const work = vi.fn(async (c: pg.PoolClient) => {
      await c.query('SELECT 1');
      return 42;
    });
    await expect(withPgTransaction(pool, work)).resolves.toBe(42);
    expect(work).toHaveBeenCalledWith(client);
    expect(statements).toEqual(['BEGIN', 'SELECT 1', 'COMMIT']);
    expect(release).toHaveBeenCalledOnce();
  });

  it('ROLLBACK, relance l’erreur d’origine et libère la connexion en cas d’échec', async () => {
    const { pool, statements, release } = fakePool();
    const failure = new Error('boom');
    await expect(
      withPgTransaction(pool, async () => {
        throw failure;
      }),
    ).rejects.toBe(failure);
    expect(statements).toEqual(['BEGIN', 'ROLLBACK']);
    expect(release).toHaveBeenCalledOnce();
  });
});
