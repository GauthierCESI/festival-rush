import type pg from 'pg';
import { describe, expect, it, vi } from 'vitest';
import { EVENT_FIXTURES, PROMO_CODE_FIXTURES } from '../../../src/infrastructure/db/fixtures.js';
import { ensureDatabaseReady, resetDatabase } from '../../../src/infrastructure/db/seed.js';

/** Faux pool qui enregistre le SQL exécuté. */
function fakePool(eventCount: number, options: { failOn?: RegExp } = {}) {
  const statements: string[] = [];
  const run = async (sql: string) => {
    statements.push(sql.trim());
    if (options.failOn?.test(sql)) throw new Error('boom');
    if (/COUNT\(\*\)/.test(sql)) return { rows: [{ count: eventCount }] };
    return { rows: [] };
  };
  const release = vi.fn();
  const pool = { query: run, connect: async () => ({ query: run, release }) } as unknown as pg.Pool;
  return { pool, statements, release };
}

const inserts = (statements: string[], table: string) =>
  statements.filter((sql) => sql.startsWith(`INSERT INTO ${table}`)).length;

describe('ensureDatabaseReady (démarrage)', () => {
  it('crée le schéma puis insère les fixtures si la base est vide', async () => {
    const { pool, statements, release } = fakePool(0);
    await expect(ensureDatabaseReady(pool)).resolves.toBe(true);
    expect(statements[0]).toMatch(/CREATE TABLE IF NOT EXISTS events/);
    expect(inserts(statements, 'events')).toBe(EVENT_FIXTURES.length);
    expect(inserts(statements, 'promo_codes')).toBe(PROMO_CODE_FIXTURES.length);
    expect(statements).toContain('COMMIT');
    expect(statements.some((sql) => sql.startsWith('TRUNCATE'))).toBe(false);
    expect(release).toHaveBeenCalledOnce();
  });

  it('ne touche jamais aux données si des événements existent déjà', async () => {
    const { pool, statements } = fakePool(5);
    await expect(ensureDatabaseReady(pool)).resolves.toBe(false);
    expect(statements.some((sql) => sql.startsWith('INSERT') || sql.startsWith('TRUNCATE'))).toBe(false);
  });
});

describe('resetDatabase (npm run db:reset)', () => {
  it('vide les tables puis réinsère les fixtures dans une transaction', async () => {
    const { pool, statements } = fakePool(5);
    await resetDatabase(pool);
    const begin = statements.indexOf('BEGIN');
    const truncate = statements.findIndex((sql) => sql.startsWith('TRUNCATE TABLE reservations, promo_codes, events'));
    const commit = statements.indexOf('COMMIT');
    expect(begin).toBeGreaterThan(-1);
    expect(truncate).toBeGreaterThan(begin);
    expect(commit).toBeGreaterThan(truncate);
    expect(inserts(statements, 'events')).toBe(5);
    expect(inserts(statements, 'promo_codes')).toBe(2);
  });

  it('annule la transaction en cas d\'erreur', async () => {
    const { pool, statements, release } = fakePool(5, { failOn: /INSERT INTO promo_codes/ });
    await expect(resetDatabase(pool)).rejects.toThrow('boom');
    expect(statements).toContain('ROLLBACK');
    expect(statements).not.toContain('COMMIT');
    expect(release).toHaveBeenCalledOnce();
  });
});

describe('fixtures', () => {
  it('correspondent au jeu de données commun du TP', () => {
    expect(EVENT_FIXTURES.map((e) => [e.id, e.startsAt, e.unitPriceCents, e.capacity])).toEqual([
      ['summer-festival', '2030-06-15T18:00:00Z', 4995, 500],
      ['rush-festival', '2030-06-20T18:00:00Z', 3500, 10],
      ['sold-out', '2030-06-12T20:00:00Z', 2500, 0],
      ['last-minute', '2030-06-03T09:00:00Z', 3000, 30],
      ['boundary-48h', '2030-06-03T10:00:00Z', 4000, 30],
    ]);
    expect(PROMO_CODE_FIXTURES).toEqual([
      { code: 'FESTIVAL10', discountPercent: 10, expiresAt: '2030-06-30T00:00:00Z' },
      { code: 'EXPIRED10', discountPercent: 10, expiresAt: '2030-05-31T23:59:59Z' },
    ]);
  });
});
