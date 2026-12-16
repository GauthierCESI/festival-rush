import { afterEach, describe, expect, it, vi } from 'vitest';
import { createPool, DEFAULT_DATABASE_URL } from '../../../src/infrastructure/db/pool.js';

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

  it('retombe sur la base locale par défaut', () => {
    vi.stubEnv('DATABASE_URL', '');
    const pool = createPool();
    pools.push(pool);
    expect(pool.options.connectionString).toBe(DEFAULT_DATABASE_URL);
    expect(DEFAULT_DATABASE_URL).toBe('postgres://festival:festival@localhost:5432/festival_rush');
  });
});
