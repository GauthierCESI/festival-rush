import type pg from 'pg';
import { describe, expect, it, vi } from 'vitest';
import {
  PgReservationStore,
  toReservationDto,
  type ReservationRow,
} from '../../../src/infrastructure/repositories/pgReservationStore.js';

const ROW: ReservationRow = {
  id: 'r-1',
  event_id: 'summer-festival',
  customer_id: 'alice',
  quantity: 2,
  unit_price_cents: 4995,
  subtotal_cents: 9990,
  discount_cents: 999,
  total_cents: 8991,
  promo_code: 'FESTIVAL10',
  status: 'CONFIRMED',
};

const DTO = {
  id: 'r-1',
  eventId: 'summer-festival',
  customerId: 'alice',
  quantity: 2,
  unitPriceCents: 4995,
  subtotalCents: 9990,
  discountCents: 999,
  totalCents: 8991,
  promoCode: 'FESTIVAL10',
  status: 'CONFIRMED',
} as const;

type Responder = (sql: string, params?: unknown[]) => unknown[];

function fakePool(respond: Responder = () => []) {
  const query = vi.fn(async (sql: string, params?: unknown[]) => ({ rows: respond(sql, params) }));
  const release = vi.fn();
  const client = { query, release };
  const pool = { query, connect: vi.fn(async () => client) } as unknown as pg.Pool;
  const statements = () => query.mock.calls.map(([sql]) => sql.replace(/\s+/g, ' ').trim());
  return { pool, query, release, statements };
}

describe('toReservationDto', () => {
  it('mappe une ligne SQL vers le DTO JSON', () => {
    expect(toReservationDto(ROW)).toEqual(DTO);
  });

  it('promo_code NULL → promoCode null', () => {
    expect(toReservationDto({ ...ROW, promo_code: null }).promoCode).toBeNull();
  });
});

describe('PgReservationStore.withTransaction', () => {
  it('BEGIN … COMMIT et libère la connexion', async () => {
    const { pool, release, statements } = fakePool();
    await expect(new PgReservationStore(pool).withTransaction(async () => 'ok')).resolves.toBe('ok');
    expect(statements()).toEqual(['BEGIN', 'COMMIT']);
    expect(release).toHaveBeenCalledOnce();
  });

  it('ROLLBACK, relance l’erreur et libère la connexion en cas d’échec', async () => {
    const { pool, release, statements } = fakePool();
    const failure = new Error('refus');
    await expect(
      new PgReservationStore(pool).withTransaction(async () => {
        throw failure;
      }),
    ).rejects.toBe(failure);
    expect(statements()).toEqual(['BEGIN', 'ROLLBACK']);
    expect(release).toHaveBeenCalledOnce();
  });
});

describe('PgReservationStore — opérations transactionnelles', () => {
  async function inTx(respond: Responder, work: Parameters<PgReservationStore['withTransaction']>[0]) {
    const fake = fakePool(respond);
    const result = await new PgReservationStore(fake.pool).withTransaction(work);
    return { ...fake, result };
  }

  it('lockEvent verrouille la ligne (FOR UPDATE) et mappe le DTO', async () => {
    const row = {
      id: 'rush-festival',
      name: 'Festival Rush Live',
      starts_at: new Date('2030-06-20T18:00:00Z'),
      unit_price_cents: 3500,
      capacity: 10,
      available_stock: 4,
    };
    const { result, query } = await inTx(
      (sql) => (sql.includes('FROM events') ? [row] : []),
      (tx) => tx.lockEvent('rush-festival'),
    );
    expect(result).toEqual({
      id: 'rush-festival',
      name: 'Festival Rush Live',
      startsAt: '2030-06-20T18:00:00Z',
      unitPriceCents: 3500,
      capacity: 10,
      availableStock: 4,
    });
    expect(query).toHaveBeenCalledWith(expect.stringMatching(/FROM events WHERE id = \$1 FOR UPDATE/), ['rush-festival']);
  });

  it('lockEvent → null si absent', async () => {
    const { result } = await inTx(() => [], (tx) => tx.lockEvent('inconnu'));
    expect(result).toBeNull();
  });

  it('findPromoCode : recherche exacte (sensible à la casse) et mapping', async () => {
    const expiresAt = new Date('2030-06-30T00:00:00Z');
    const { result, query } = await inTx(
      (sql) => (sql.includes('promo_codes') ? [{ code: 'FESTIVAL10', discount_percent: 10, expires_at: expiresAt }] : []),
      (tx) => tx.findPromoCode('FESTIVAL10'),
    );
    expect(result).toEqual({ code: 'FESTIVAL10', discountPercent: 10, expiresAt });
    expect(query).toHaveBeenCalledWith(expect.stringMatching(/FROM promo_codes WHERE code = \$1/), ['FESTIVAL10']);
  });

  it('findPromoCode → null si inconnu', async () => {
    const { result } = await inTx(() => [], (tx) => tx.findPromoCode('NOPE'));
    expect(result).toBeNull();
  });

  it('sumConfirmedQuantity ne compte que les CONFIRMED du couple (événement, client)', async () => {
    const { result, query } = await inTx(
      (sql) => (sql.includes('SUM(quantity)') ? [{ total: 3 }] : []),
      (tx) => tx.sumConfirmedQuantity('summer-festival', 'alice'),
    );
    expect(result).toBe(3);
    expect(query).toHaveBeenCalledWith(
      expect.stringMatching(/WHERE event_id = \$1 AND customer_id = \$2 AND status = 'CONFIRMED'/),
      ['summer-festival', 'alice'],
    );
  });

  it('sumConfirmedQuantity → 0 sans ligne', async () => {
    const { result } = await inTx(() => [], (tx) => tx.sumConfirmedQuantity('summer-festival', 'alice'));
    expect(result).toBe(0);
  });

  it('adjustStock, insertReservation et markCancelled émettent des requêtes paramétrées', async () => {
    const { query } = await inTx(
      () => [],
      async (tx) => {
        await tx.adjustStock('summer-festival', -2);
        await tx.insertReservation(DTO);
        await tx.markCancelled('r-1');
      },
    );
    expect(query).toHaveBeenCalledWith(
      expect.stringMatching(/UPDATE events SET available_stock = available_stock \+ \$1 WHERE id = \$2/),
      [-2, 'summer-festival'],
    );
    expect(query).toHaveBeenCalledWith(expect.stringMatching(/INSERT INTO reservations/), [
      'r-1',
      'summer-festival',
      'alice',
      2,
      4995,
      9990,
      999,
      8991,
      'FESTIVAL10',
      'CONFIRMED',
    ]);
    expect(query).toHaveBeenCalledWith(
      expect.stringMatching(/UPDATE reservations SET status = 'CANCELLED' WHERE id = \$1/),
      ['r-1'],
    );
  });

  it('lockReservation filtre par id ET customerId, avec verrou', async () => {
    const { result, query } = await inTx(
      (sql) => (sql.includes('FROM reservations') ? [ROW] : []),
      (tx) => tx.lockReservation('r-1', 'alice'),
    );
    expect(result).toEqual(DTO);
    expect(query).toHaveBeenCalledWith(
      expect.stringMatching(/FROM reservations WHERE id = \$1 AND customer_id = \$2 FOR UPDATE/),
      ['r-1', 'alice'],
    );
  });

  it('lockReservation → null si absente ou d’un autre client', async () => {
    const { result } = await inTx(() => [], (tx) => tx.lockReservation('r-1', 'bob'));
    expect(result).toBeNull();
  });
});

describe('PgReservationStore.findByCustomer', () => {
  it('renvoie toutes les réservations du client dans l’ordre de création', async () => {
    const { pool, query } = fakePool(() => [ROW, { ...ROW, id: 'r-2', status: 'CANCELLED', promo_code: null }]);
    const list = await new PgReservationStore(pool).findByCustomer('alice');
    expect(list).toEqual([DTO, { ...DTO, id: 'r-2', status: 'CANCELLED', promoCode: null }]);
    expect(query).toHaveBeenCalledWith(expect.stringMatching(/WHERE customer_id = \$1 ORDER BY created_at, id/), ['alice']);
  });
});

describe('PgReservationStore — lectures sans verrou du devis (F02)', () => {
  it('findEvent lit l’événement sans FOR UPDATE ; null si absent', async () => {
    const eventRow = {
      id: 'summer-festival',
      name: 'Summer Music Festival',
      starts_at: new Date('2030-06-15T18:00:00Z'),
      unit_price_cents: 4995,
      capacity: 500,
      available_stock: 500,
    };
    const { pool, query } = fakePool((_sql, params) => (params?.[0] === 'summer-festival' ? [eventRow] : []));
    const store = new PgReservationStore(pool);
    expect(await store.findEvent('summer-festival')).toMatchObject({ id: 'summer-festival', unitPriceCents: 4995 });
    expect(await store.findEvent('nope')).toBeNull();
    expect(query).not.toHaveBeenCalledWith(expect.stringMatching(/FOR UPDATE/), expect.anything());
  });

  it('findPromoCode convertit la ligne ; null si code inconnu (comparaison exacte, sensible à la casse)', async () => {
    const expiresAt = new Date('2030-06-30T00:00:00Z');
    const { pool, query } = fakePool((_sql, params) =>
      params?.[0] === 'FESTIVAL10' ? [{ code: 'FESTIVAL10', discount_percent: 10, expires_at: expiresAt }] : [],
    );
    const store = new PgReservationStore(pool);
    expect(await store.findPromoCode('FESTIVAL10')).toEqual({ code: 'FESTIVAL10', discountPercent: 10, expiresAt });
    expect(await store.findPromoCode('festival10')).toBeNull();
    expect(query).toHaveBeenCalledWith(expect.stringMatching(/WHERE code = \$1/), ['FESTIVAL10']);
  });
});
