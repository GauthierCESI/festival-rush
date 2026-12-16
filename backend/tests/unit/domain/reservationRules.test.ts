import { describe, expect, it } from 'vitest';
import { AppError, type ErrorCode } from '../../../src/domain/errors.js';
import {
  assertCanCancel,
  assertCustomerLimit,
  assertPaymentAccepted,
  assertPromoCodeValid,
  assertStockAvailable,
  CANCELLATION_MIN_HOURS,
  MAX_TICKETS_PER_CUSTOMER_EVENT,
} from '../../../src/domain/reservationRules.js';
import type { PromoCodeRecord, ReservationDto } from '../../../src/domain/types.js';

const NOW = new Date('2030-06-01T10:00:00Z');

function expectAppError(fn: () => unknown, code: ErrorCode, status: number): void {
  try {
    fn();
  } catch (error) {
    expect(error).toBeInstanceOf(AppError);
    expect((error as AppError).code).toBe(code);
    expect((error as AppError).statusCode).toBe(status);
    expect((error as AppError).message.length).toBeGreaterThan(0);
    return;
  }
  throw new Error(`AppError ${code} attendue`);
}

describe('constantes métier', () => {
  it('limite de 5 billets et délai de 48 h', () => {
    expect(MAX_TICKETS_PER_CUSTOMER_EVENT).toBe(5);
    expect(CANCELLATION_MIN_HOURS).toBe(48);
  });
});

describe('assertPromoCodeValid — RG03 / RG04', () => {
  const festival10: PromoCodeRecord = {
    code: 'FESTIVAL10',
    discountPercent: 10,
    expiresAt: new Date('2030-06-30T00:00:00Z'),
  };

  it('renvoie le taux de remise d’un code valide', () => {
    expect(assertPromoCodeValid(festival10, NOW)).toBe(10);
  });

  it('code inconnu → 422 INVALID_PROMO_CODE', () => {
    expectAppError(() => assertPromoCodeValid(null, NOW), 'INVALID_PROMO_CODE', 422);
  });

  it('code expiré (EXPIRED10) → 422 INVALID_PROMO_CODE', () => {
    const expired: PromoCodeRecord = { code: 'EXPIRED10', discountPercent: 10, expiresAt: new Date('2030-05-31T23:59:59Z') };
    expectAppError(() => assertPromoCodeValid(expired, NOW), 'INVALID_PROMO_CODE', 422);
  });

  it('horloge exactement à expiresAt → refusé (valide strictement avant)', () => {
    expectAppError(
      () => assertPromoCodeValid(festival10, new Date('2030-06-30T00:00:00Z')),
      'INVALID_PROMO_CODE',
      422,
    );
  });

  it('1 ms avant expiresAt → accepté', () => {
    expect(assertPromoCodeValid(festival10, new Date('2030-06-29T23:59:59.999Z'))).toBe(10);
  });

  it('1 s avant expiresAt → accepté', () => {
    expect(assertPromoCodeValid(festival10, new Date('2030-06-29T23:59:59Z'))).toBe(10);
  });
});

describe('assertCustomerLimit — RG01', () => {
  it.each([
    [0, 5],
    [2, 3],
    [4, 1],
    [0, 1],
  ])('%i déjà confirmés + %i demandés ≤ 5 → accepté', (existing, requested) => {
    expect(() => assertCustomerLimit(existing, requested)).not.toThrow();
  });

  it.each([
    [3, 3],
    [5, 1],
    [1, 5],
  ])('%i déjà confirmés + %i demandés > 5 → 409 CUSTOMER_LIMIT_EXCEEDED', (existing, requested) => {
    expectAppError(() => assertCustomerLimit(existing, requested), 'CUSTOMER_LIMIT_EXCEEDED', 409);
  });
});

describe('assertStockAvailable — RG02', () => {
  it.each([
    [10, 1],
    [1, 1],
    [5, 5],
  ])('stock %i, demande %i → accepté', (stock, requested) => {
    expect(() => assertStockAvailable(stock, requested)).not.toThrow();
  });

  it.each([
    [0, 1],
    [4, 5],
  ])('stock %i, demande %i → 409 INSUFFICIENT_STOCK', (stock, requested) => {
    expectAppError(() => assertStockAvailable(stock, requested), 'INSUFFICIENT_STOCK', 409);
  });
});

describe('assertPaymentAccepted — RG07', () => {
  it('accepted → aucune erreur', () => {
    expect(() => assertPaymentAccepted('accepted')).not.toThrow();
  });

  it('declined → 422 PAYMENT_DECLINED', () => {
    expectAppError(() => assertPaymentAccepted('declined'), 'PAYMENT_DECLINED', 422);
  });
});

describe('assertCanCancel — RG06 / RG08', () => {
  const confirmed: ReservationDto = {
    id: 'r-1',
    eventId: 'boundary-48h',
    customerId: 'alice',
    quantity: 2,
    unitPriceCents: 4000,
    subtotalCents: 8000,
    discountCents: 0,
    totalCents: 8000,
    promoCode: null,
    status: 'CONFIRMED',
  };
  const cancelled: ReservationDto = { ...confirmed, status: 'CANCELLED' };

  it('exactement 48 h avant (boundary-48h) → autorisée', () => {
    expect(() => assertCanCancel(confirmed, '2030-06-03T10:00:00Z', NOW)).not.toThrow();
  });

  it('48 h 00 min 01 s avant → autorisée', () => {
    expect(() => assertCanCancel(confirmed, '2030-06-03T10:00:01Z', NOW)).not.toThrow();
  });

  it('47 h 59 min 59 s avant → 409 CANCELLATION_CLOSED', () => {
    expectAppError(() => assertCanCancel(confirmed, '2030-06-03T09:59:59Z', NOW), 'CANCELLATION_CLOSED', 409);
  });

  it('1 ms de moins que 48 h → 409 CANCELLATION_CLOSED', () => {
    expectAppError(() => assertCanCancel(confirmed, '2030-06-03T09:59:59.999Z', NOW), 'CANCELLATION_CLOSED', 409);
  });

  it('last-minute (47 h) → 409 CANCELLATION_CLOSED', () => {
    expectAppError(() => assertCanCancel(confirmed, '2030-06-03T09:00:00Z', NOW), 'CANCELLATION_CLOSED', 409);
  });

  it('événement passé → 409 CANCELLATION_CLOSED', () => {
    expectAppError(() => assertCanCancel(confirmed, '2030-05-01T10:00:00Z', NOW), 'CANCELLATION_CLOSED', 409);
  });

  it('délai en heures écoulées, pas en jours calendaires (2 jours civils mais 38 h)', () => {
    const now = new Date('2030-06-01T20:00:00Z');
    expectAppError(() => assertCanCancel(confirmed, '2030-06-03T10:00:00Z', now), 'CANCELLATION_CLOSED', 409);
  });

  it('déjà annulée → 409 ALREADY_CANCELLED', () => {
    expectAppError(() => assertCanCancel(cancelled, '2030-06-15T18:00:00Z', NOW), 'ALREADY_CANCELLED', 409);
  });

  it('déjà annulée ET hors délai → ALREADY_CANCELLED contrôlé en premier', () => {
    expectAppError(() => assertCanCancel(cancelled, '2030-06-03T09:00:00Z', NOW), 'ALREADY_CANCELLED', 409);
  });
});
