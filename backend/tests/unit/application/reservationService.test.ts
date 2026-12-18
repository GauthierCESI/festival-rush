import { beforeEach, describe, expect, it } from 'vitest';
import type { ReservationStore } from '../../../src/application/ports.js';
import { ReservationService } from '../../../src/application/reservationService.js';
import { createFixedClock, type Clock } from '../../../src/domain/clock.js';
import { AppError, type ErrorCode } from '../../../src/domain/errors.js';
import { referenceEvents, referencePromoCodes } from '../../helpers/fixtures.js';
import { InMemoryReservationStore } from '../../helpers/inMemoryReservationStore.js';

const NOW = '2030-06-01T10:00:00Z';

let store: InMemoryReservationStore;
let service: ReservationService;
let idCounter: number;

function buildService(clock: Clock = createFixedClock(NOW)): ReservationService {
  return new ReservationService(store, clock, () => `r-${++idCounter}`);
}

beforeEach(() => {
  store = new InMemoryReservationStore(referenceEvents(), referencePromoCodes());
  idCounter = 0;
  service = buildService();
});

function request(overrides: Record<string, unknown> = {}): Record<string, unknown> {
  return { eventId: 'summer-festival', customerId: 'alice', quantity: 2, paymentOutcome: 'accepted', ...overrides };
}

async function expectError(promise: Promise<unknown>, code: ErrorCode): Promise<void> {
  const error = await promise.then(
    () => {
      throw new Error(`AppError ${code} attendue`);
    },
    (caught: unknown) => caught,
  );
  expect(error).toBeInstanceOf(AppError);
  expect((error as AppError).code).toBe(code);
  // §6.4 : le message est libre mais doit rester compréhensible (jamais vide).
  expect((error as AppError).message.trim().length).toBeGreaterThan(10);
}

function expectNoSideEffect(eventId: string, stock: number, reservations = 0): void {
  expect(store.event(eventId)?.availableStock).toBe(stock);
  expect(store.allReservations()).toHaveLength(reservations);
}

describe('createReservation', () => {
  it('crée une réservation confirmée, calcule les montants côté serveur et décrémente le stock', async () => {
    const reservation = await service.createReservation(request());
    expect(reservation).toEqual({
      id: 'r-1',
      eventId: 'summer-festival',
      customerId: 'alice',
      quantity: 2,
      unitPriceCents: 4995,
      subtotalCents: 9990,
      discountCents: 0,
      totalCents: 9990,
      promoCode: null,
      status: 'CONFIRMED',
    });
    expect(store.event('summer-festival')?.availableStock).toBe(498);
    expect(store.allReservations()).toEqual([reservation]);
  });

  it('RG03 — FESTIVAL10 : remise 10 % arrondie une fois (4995 × 2 → 999)', async () => {
    const reservation = await service.createReservation(request({ promoCode: 'FESTIVAL10' }));
    expect(reservation).toMatchObject({ subtotalCents: 9990, discountCents: 999, totalCents: 8991, promoCode: 'FESTIVAL10' });
  });

  it('RG09 — ignore les prix envoyés par le client', async () => {
    const reservation = await service.createReservation(
      request({ unitPriceCents: 1, subtotalCents: 1, discountCents: 1, totalCents: 1 }),
    );
    expect(reservation).toMatchObject({ unitPriceCents: 4995, subtotalCents: 9990, discountCents: 0, totalCents: 9990 });
  });

  it('génère un identifiant unique par réservation (générateur par défaut)', async () => {
    const defaultService = new ReservationService(store, createFixedClock(NOW));
    const first = await defaultService.createReservation(request({ quantity: 1 }));
    const second = await defaultService.createReservation(request({ quantity: 1 }));
    expect(first.id).toEqual(expect.any(String));
    expect(first.id.length).toBeGreaterThan(0);
    expect(second.id).not.toBe(first.id);
  });

  it('RG02 — achat exact du dernier stock (stock → 0)', async () => {
    await service.createReservation(request({ eventId: 'rush-festival', customerId: 'alice', quantity: 5 }));
    await service.createReservation(request({ eventId: 'rush-festival', customerId: 'bob', quantity: 5 }));
    expect(store.event('rush-festival')?.availableStock).toBe(0);
  });

  it('400 INVALID_INPUT sans ouvrir de transaction', async () => {
    await expectError(service.createReservation(request({ quantity: 6 })), 'INVALID_INPUT');
    expect(store.transactionCount).toBe(0);
  });

  it('404 EVENT_NOT_FOUND', async () => {
    await expectError(service.createReservation(request({ eventId: 'inconnu' })), 'EVENT_NOT_FOUND');
  });

  it.each(['NOPE', 'festival10', 'EXPIRED10'])('RG04 — 422 INVALID_PROMO_CODE pour %s, sans effet de bord', async (promoCode) => {
    await expectError(service.createReservation(request({ promoCode })), 'INVALID_PROMO_CODE');
    expectNoSideEffect('summer-festival', 500);
  });

  it('RG04 — FESTIVAL10 refusé quand l’horloge vaut exactement expiresAt', async () => {
    service = buildService(createFixedClock('2030-06-30T00:00:00Z'));
    await expectError(service.createReservation(request({ promoCode: 'FESTIVAL10' })), 'INVALID_PROMO_CODE');
  });

  it('RG01 — cumul 2 + 3 = 5 accepté, puis 1 de plus refusé (409 CUSTOMER_LIMIT_EXCEEDED)', async () => {
    await service.createReservation(request({ quantity: 2 }));
    await service.createReservation(request({ quantity: 3 }));
    await expectError(service.createReservation(request({ quantity: 1 })), 'CUSTOMER_LIMIT_EXCEEDED');
    expectNoSideEffect('summer-festival', 495, 2);
  });

  it('RG01 — la limite est par événement et par client', async () => {
    await service.createReservation(request({ quantity: 5 }));
    await expect(service.createReservation(request({ quantity: 5, eventId: 'rush-festival' }))).resolves.toBeDefined();
    await expect(service.createReservation(request({ quantity: 5, customerId: 'bob' }))).resolves.toBeDefined();
  });

  it('RG01 — les réservations annulées ne comptent plus', async () => {
    await service.createReservation(request({ quantity: 3 }));
    const two = await service.createReservation(request({ quantity: 2 }));
    await service.cancelReservation(two.id, { customerId: 'alice' });
    await expect(service.createReservation(request({ quantity: 2 }))).resolves.toMatchObject({ status: 'CONFIRMED' });
  });

  it('RG02 — 409 INSUFFICIENT_STOCK sur sold-out, sans effet de bord', async () => {
    await expectError(service.createReservation(request({ eventId: 'sold-out', quantity: 1 })), 'INSUFFICIENT_STOCK');
    expectNoSideEffect('sold-out', 0);
  });

  it('RG07 — 422 PAYMENT_DECLINED : aucune réservation, stock inchangé', async () => {
    await expectError(service.createReservation(request({ paymentOutcome: 'declined' })), 'PAYMENT_DECLINED');
    expectNoSideEffect('summer-festival', 500);
  });

  describe('ordre des contrôles (§6.4)', () => {
    it('validation avant événement : quantité invalide sur événement inconnu → INVALID_INPUT', async () => {
      await expectError(service.createReservation(request({ eventId: 'inconnu', quantity: 0 })), 'INVALID_INPUT');
    });

    it('événement avant promo : événement inconnu + code inconnu → EVENT_NOT_FOUND', async () => {
      await expectError(service.createReservation(request({ eventId: 'inconnu', promoCode: 'NOPE' })), 'EVENT_NOT_FOUND');
    });

    it('promo avant limite et stock : sold-out + code expiré → INVALID_PROMO_CODE', async () => {
      await expectError(
        service.createReservation(request({ eventId: 'sold-out', quantity: 1, promoCode: 'EXPIRED10' })),
        'INVALID_PROMO_CODE',
      );
    });

    it('limite avant stock : limite dépassée sur événement épuisé → CUSTOMER_LIMIT_EXCEEDED', async () => {
      await service.createReservation(request({ eventId: 'rush-festival', quantity: 5 }));
      await service.createReservation(request({ eventId: 'rush-festival', customerId: 'bob', quantity: 5 }));
      await expectError(
        service.createReservation(request({ eventId: 'rush-festival', quantity: 1 })),
        'CUSTOMER_LIMIT_EXCEEDED',
      );
    });

    it('stock avant paiement : sold-out + paiement refusé → INSUFFICIENT_STOCK', async () => {
      await expectError(
        service.createReservation(request({ eventId: 'sold-out', quantity: 1, paymentOutcome: 'declined' })),
        'INSUFFICIENT_STOCK',
      );
    });
  });

  it('RG10 — 20 demandes simultanées de 1 billet sur rush-festival (stock 10) : 10 succès, jamais de survente', async () => {
    const results = await Promise.allSettled(
      Array.from({ length: 20 }, (_, index) =>
        service.createReservation(request({ eventId: 'rush-festival', customerId: `client-${index}`, quantity: 1 })),
      ),
    );
    const rejected = results.filter((r): r is PromiseRejectedResult => r.status === 'rejected');
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(10);
    expect(rejected.map((r) => (r.reason as AppError).code)).toEqual(Array(10).fill('INSUFFICIENT_STOCK'));
    expect(store.event('rush-festival')?.availableStock).toBe(0);
  });

  it('RG10 — 10 demandes simultanées de 2 billets du même client : au plus 2 succès', async () => {
    const results = await Promise.allSettled(
      Array.from({ length: 10 }, () => service.createReservation(request({ quantity: 2 }))),
    );
    expect(results.filter((r) => r.status === 'fulfilled')).toHaveLength(2);
    expect(store.event('summer-festival')?.availableStock).toBe(496);
  });
});

describe('listReservations — RG11', () => {
  it('[] si aucune réservation', async () => {
    await expect(service.listReservations('alice')).resolves.toEqual([]);
  });

  it('renvoie uniquement les réservations du client, annulées incluses', async () => {
    const first = await service.createReservation(request({ quantity: 1 }));
    await service.createReservation(request({ customerId: 'bob', quantity: 1 }));
    const second = await service.createReservation(request({ quantity: 2, eventId: 'rush-festival' }));
    await service.cancelReservation(first.id, { customerId: 'alice' });

    const list = await service.listReservations('alice');
    expect(list.map((r) => [r.id, r.status])).toEqual([
      [first.id, 'CANCELLED'],
      [second.id, 'CONFIRMED'],
    ]);
  });

  it.each([undefined, '', 'Alice', ['alice']])('400 INVALID_INPUT pour customerId %j', async (customerId) => {
    await expectError(service.listReservations(customerId), 'INVALID_INPUT');
  });
});

describe('cancelReservation', () => {
  it('RG05 — passe en CANCELLED, conserve les montants et restitue exactement la quantité', async () => {
    const created = await service.createReservation(request({ quantity: 3, promoCode: 'FESTIVAL10' }));
    const cancelled = await service.cancelReservation(created.id, { customerId: 'alice' });
    expect(cancelled).toEqual({ ...created, status: 'CANCELLED' });
    expect(store.event('summer-festival')?.availableStock).toBe(500);
    expect(store.allReservations()).toEqual([cancelled]);
  });

  it('RG08 — autorisée à exactement 48 h (boundary-48h)', async () => {
    const created = await service.createReservation(request({ eventId: 'boundary-48h' }));
    await expect(service.cancelReservation(created.id, { customerId: 'alice' })).resolves.toMatchObject({
      status: 'CANCELLED',
    });
  });

  it('RG08 — 409 CANCELLATION_CLOSED à 47 h (last-minute), stock inchangé', async () => {
    const created = await service.createReservation(request({ eventId: 'last-minute' }));
    await expectError(service.cancelReservation(created.id, { customerId: 'alice' }), 'CANCELLATION_CLOSED');
    expect(store.event('last-minute')?.availableStock).toBe(28);
    expect(store.allReservations()[0]?.status).toBe('CONFIRMED');
  });

  it('RG06 — 2e annulation → 409 ALREADY_CANCELLED, stock restitué une seule fois', async () => {
    const created = await service.createReservation(request({ quantity: 2 }));
    await service.cancelReservation(created.id, { customerId: 'alice' });
    await expectError(service.cancelReservation(created.id, { customerId: 'alice' }), 'ALREADY_CANCELLED');
    expect(store.event('summer-festival')?.availableStock).toBe(500);
  });

  it('RG06 / RG10 — deux annulations simultanées : une seule réussit', async () => {
    const created = await service.createReservation(request({ quantity: 2 }));
    const results = await Promise.allSettled([
      service.cancelReservation(created.id, { customerId: 'alice' }),
      service.cancelReservation(created.id, { customerId: 'alice' }),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual(['fulfilled', 'rejected']);
    expect(store.event('summer-festival')?.availableStock).toBe(500);
  });

  it('RG11 — 404 RESERVATION_NOT_FOUND pour la réservation d’un autre client, sans effet', async () => {
    const created = await service.createReservation(request({ quantity: 2 }));
    await expectError(service.cancelReservation(created.id, { customerId: 'bob' }), 'RESERVATION_NOT_FOUND');
    expect(store.allReservations()[0]?.status).toBe('CONFIRMED');
    expect(store.event('summer-festival')?.availableStock).toBe(498);
  });

  it('404 RESERVATION_NOT_FOUND pour un identifiant inexistant', async () => {
    await expectError(service.cancelReservation('inconnue', { customerId: 'alice' }), 'RESERVATION_NOT_FOUND');
  });

  it('ordre : existence/appartenance avant état (déjà annulée par alice, bob → 404)', async () => {
    const created = await service.createReservation(request());
    await service.cancelReservation(created.id, { customerId: 'alice' });
    await expectError(service.cancelReservation(created.id, { customerId: 'bob' }), 'RESERVATION_NOT_FOUND');
  });

  it('invariant : événement absent pour une réservation → erreur technique (500), pas une AppError', async () => {
    const orphan = { ...(await service.createReservation(request())) };
    const brokenStore: ReservationStore = {
      findEvent: async () => null,
      findPromoCode: async () => null,
      findByCustomer: async () => [],
      withTransaction: (work) =>
        work({
          lockEvent: async () => null,
          findPromoCode: async () => null,
          sumConfirmedQuantity: async () => 0,
          adjustStock: async () => undefined,
          insertReservation: async () => undefined,
          lockReservation: async () => orphan,
          markCancelled: async () => undefined,
        }),
    };
    const error = await new ReservationService(brokenStore, createFixedClock(NOW))
      .cancelReservation(orphan.id, { customerId: 'alice' })
      .catch((caught: unknown) => caught);
    expect(error).toBeInstanceOf(Error);
    expect(error).not.toBeInstanceOf(AppError);
    expect((error as Error).message).toContain(orphan.eventId);
  });

  it.each([
    ['corps absent', 'r-1', undefined],
    ['customerId en majuscules', 'r-1', { customerId: 'Alice' }],
    ['id vide', ' ', { customerId: 'alice' }],
  ])('400 INVALID_INPUT (%s) avant toute recherche', async (_label, id, body) => {
    await expectError(service.cancelReservation(id, body), 'INVALID_INPUT');
    expect(store.transactionCount).toBe(0);
  });
});

describe('quoteReservation — F02 : prix total connu avant confirmation', () => {
  it('RG03 — calcule le devis côté serveur avec FESTIVAL10 (4995 × 2 → remise 999, total 8991)', async () => {
    const quote = await service.quoteReservation({ eventId: 'summer-festival', quantity: 2, promoCode: 'FESTIVAL10' });
    expect(quote).toEqual({
      eventId: 'summer-festival',
      quantity: 2,
      unitPriceCents: 4995,
      subtotalCents: 9990,
      discountCents: 999,
      totalCents: 8991,
      promoCode: 'FESTIVAL10',
    });
  });

  it('sans code : aucune remise et promoCode null', async () => {
    const quote = await service.quoteReservation({ eventId: 'rush-festival', quantity: 3 });
    expect(quote).toMatchObject({ subtotalCents: 10500, discountCents: 0, totalCents: 10500, promoCode: null });
  });

  it('RG07 — un devis ne crée aucune réservation, ne touche pas au stock et n\'ouvre pas de transaction', async () => {
    await service.quoteReservation({ eventId: 'summer-festival', quantity: 5, promoCode: 'FESTIVAL10' });
    expectNoSideEffect('summer-festival', 500);
    expect(store.transactionCount).toBe(0);
  });

  it('404 EVENT_NOT_FOUND pour un événement inconnu', async () => {
    await expectError(service.quoteReservation({ eventId: 'nope', quantity: 1 }), 'EVENT_NOT_FOUND');
  });

  it('RG04 — 422 INVALID_PROMO_CODE pour EXPIRED10 et pour FESTIVAL10 à l\'instant exact de son expiration', async () => {
    await expectError(service.quoteReservation({ eventId: 'summer-festival', quantity: 1, promoCode: 'EXPIRED10' }), 'INVALID_PROMO_CODE');
    const atExpiry = buildService(createFixedClock('2030-06-30T00:00:00Z'));
    await expectError(atExpiry.quoteReservation({ eventId: 'summer-festival', quantity: 1, promoCode: 'FESTIVAL10' }), 'INVALID_PROMO_CODE');
  });

  it('400 INVALID_INPUT est contrôlé avant l\'existence de l\'événement', async () => {
    await expectError(service.quoteReservation({ eventId: 'nope', quantity: 6 }), 'INVALID_INPUT');
  });

  it('le devis est indicatif : il ne vérifie pas le stock (sold-out renvoie quand même un prix)', async () => {
    const quote = await service.quoteReservation({ eventId: 'sold-out', quantity: 1 });
    expect(quote.totalCents).toBe(2500);
  });
});
