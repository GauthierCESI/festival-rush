import { describe, expect, it, vi } from 'vitest';
import type { Queryable } from '../../../src/infrastructure/db/pool.js';
import {
  createPgHealthCheck,
  PgEventRepository,
  toEventDto,
  toIsoUtc,
  type EventRow,
} from '../../../src/infrastructure/repositories/pgEventRepository.js';

const ROW: EventRow = {
  id: 'summer-festival',
  name: 'Summer Music Festival',
  starts_at: new Date('2030-06-15T18:00:00Z'),
  unit_price_cents: 4995,
  capacity: 500,
  available_stock: 480,
};

function fakeDb(rows: unknown[]) {
  const query = vi.fn(async () => ({ rows }));
  return { db: { query } as unknown as Queryable, query };
}

describe('toIsoUtc', () => {
  it('formate en ISO 8601 UTC sans millisecondes', () => {
    expect(toIsoUtc(new Date('2030-06-15T18:00:00.000Z'))).toBe('2030-06-15T18:00:00Z');
  });

  it('convertit un fuseau non UTC', () => {
    expect(toIsoUtc(new Date('2030-06-15T20:00:00+02:00'))).toBe('2030-06-15T18:00:00Z');
  });
});

describe('toEventDto', () => {
  it('mappe une ligne SQL vers le DTO JSON', () => {
    expect(toEventDto(ROW)).toEqual({
      id: 'summer-festival',
      name: 'Summer Music Festival',
      startsAt: '2030-06-15T18:00:00Z',
      unitPriceCents: 4995,
      capacity: 500,
      availableStock: 480,
    });
  });
});

describe('PgEventRepository', () => {
  it('findAll renvoie les événements mappés', async () => {
    const { db, query } = fakeDb([ROW]);
    const events = await new PgEventRepository(db).findAll();
    expect(events).toHaveLength(1);
    expect(events[0]?.startsAt).toBe('2030-06-15T18:00:00Z');
    expect(query).toHaveBeenCalledWith(expect.stringMatching(/FROM events ORDER BY starts_at, id/));
  });

  it('findById renvoie l\'événement trouvé', async () => {
    const { db, query } = fakeDb([ROW]);
    expect(await new PgEventRepository(db).findById('summer-festival')).toMatchObject({ id: 'summer-festival' });
    expect(query).toHaveBeenCalledWith(expect.stringMatching(/WHERE id = \$1/), ['summer-festival']);
  });

  it('findById renvoie null si absent', async () => {
    const { db } = fakeDb([]);
    expect(await new PgEventRepository(db).findById('inconnu')).toBeNull();
  });
});

describe('createPgHealthCheck', () => {
  it('exécute SELECT 1', async () => {
    const { db, query } = fakeDb([{ '?column?': 1 }]);
    await expect(createPgHealthCheck(db)()).resolves.toBeUndefined();
    expect(query).toHaveBeenCalledWith('SELECT 1');
  });

  it('propage l\'échec de la base', async () => {
    const db = { query: vi.fn(async () => Promise.reject(new Error('down'))) } as unknown as Queryable;
    await expect(createPgHealthCheck(db)()).rejects.toThrow('down');
  });
});
