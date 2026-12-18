import { describe, expect, it } from 'vitest';
import { AppError } from '../../../src/domain/errors.js';
import {
  validateCancelReservationInput,
  validateCreateReservationInput,
  validateCustomerId,
  validateQuoteInput,
  validateReservationId,
} from '../../../src/domain/validation.js';

function captureError(fn: () => unknown): AppError {
  try {
    fn();
  } catch (error) {
    if (error instanceof AppError) return error;
    throw error;
  }
  throw new Error('Une AppError était attendue');
}

function expectInvalidInput(fn: () => unknown, messagePart?: string): void {
  const error = captureError(fn);
  expect(error.code).toBe('INVALID_INPUT');
  expect(error.statusCode).toBe(400);
  if (messagePart) expect(error.message).toContain(messagePart);
}

const VALID = {
  eventId: 'summer-festival',
  customerId: 'alice',
  quantity: 2,
  paymentOutcome: 'accepted',
} as const;

describe('validateCustomerId — RG11', () => {
  it.each(['alice', 'bob', 'a', '0', 'alice_1', 'alice-1', 'a'.repeat(64), '9-_z'])('accepte "%s"', (value) => {
    expect(validateCustomerId(value)).toBe(value);
  });

  it.each([
    ['majuscule', 'Alice'],
    ['tout en majuscules', 'ALICE'],
    ['vide', ''],
    ['commence par _', '_alice'],
    ['commence par -', '-alice'],
    ['espace', 'ali ce'],
    ['espace en tête', ' alice'],
    ['espace en fin', 'alice '],
    ['retour ligne final', 'alice\n'],
    ['65 caractères', 'a'.repeat(65)],
    ['caractère accentué', 'élise'],
    ['point', 'alice.b'],
  ])('refuse un identifiant invalide (%s)', (_label, value) => {
    expectInvalidInput(() => validateCustomerId(value), 'customerId');
  });

  it.each([undefined, null, 42, true, ['alice'], { id: 'alice' }])('refuse une valeur non chaîne (%j)', (value) => {
    expectInvalidInput(() => validateCustomerId(value), 'customerId');
  });
});

describe('validateReservationId', () => {
  it('accepte un identifiant non vide', () => {
    expect(validateReservationId('r-1')).toBe('r-1');
  });

  it.each([undefined, null, '', '   ', 12])('refuse %j', (value) => {
    expectInvalidInput(() => validateReservationId(value), 'id');
  });
});

describe('validateCreateReservationInput', () => {
  it('extrait les champs valides sans promoCode', () => {
    expect(validateCreateReservationInput({ ...VALID })).toEqual({
      eventId: 'summer-festival',
      customerId: 'alice',
      quantity: 2,
      paymentOutcome: 'accepted',
      promoCode: undefined,
    });
  });

  it('conserve le promoCode tel quel (sensible à la casse)', () => {
    expect(validateCreateReservationInput({ ...VALID, promoCode: 'festival10' }).promoCode).toBe('festival10');
    expect(validateCreateReservationInput({ ...VALID, promoCode: 'FESTIVAL10' }).promoCode).toBe('FESTIVAL10');
  });

  it('accepte paymentOutcome "declined" (le refus est traité plus tard, après les contrôles métier)', () => {
    expect(validateCreateReservationInput({ ...VALID, paymentOutcome: 'declined' }).paymentOutcome).toBe('declined');
  });

  it('RG09 — ignore les champs de prix envoyés par le client', () => {
    const input = validateCreateReservationInput({
      ...VALID,
      unitPriceCents: 1,
      subtotalCents: 1,
      discountCents: 9999,
      totalCents: 0,
      price: 0,
      status: 'CANCELLED',
    });
    expect(Object.keys(input).sort()).toEqual(['customerId', 'eventId', 'paymentOutcome', 'promoCode', 'quantity']);
  });

  it.each([undefined, null, 'texte', 42, [], [VALID]])('refuse un corps qui n’est pas un objet (%j)', (body) => {
    expectInvalidInput(() => validateCreateReservationInput(body), 'objet');
  });

  describe('eventId', () => {
    it.each([undefined, null, '', '   ', 42, ['summer-festival']])('refuse %j', (eventId) => {
      expectInvalidInput(() => validateCreateReservationInput({ ...VALID, eventId }), 'eventId');
    });
  });

  describe('customerId', () => {
    it.each([undefined, 'Alice', ''])('refuse %j', (customerId) => {
      expectInvalidInput(() => validateCreateReservationInput({ ...VALID, customerId }), 'customerId');
    });
  });

  describe('quantity — RG02', () => {
    it.each([1, 5])('accepte la borne %i', (quantity) => {
      expect(validateCreateReservationInput({ ...VALID, quantity }).quantity).toBe(quantity);
    });

    it.each([0, -1, 6, 1.5, '2', null, undefined, Number.NaN, Number.POSITIVE_INFINITY, true])(
      'refuse %j',
      (quantity) => {
        expectInvalidInput(() => validateCreateReservationInput({ ...VALID, quantity }), 'quantity');
      },
    );
  });

  describe('promoCode — RG04', () => {
    it.each([null, '', '   ', 10, ['FESTIVAL10']])('refuse %j quand la clé est présente', (promoCode) => {
      expectInvalidInput(() => validateCreateReservationInput({ ...VALID, promoCode }), 'promoCode');
    });

    it('traite une clé à undefined comme absente', () => {
      expect(validateCreateReservationInput({ ...VALID, promoCode: undefined }).promoCode).toBeUndefined();
    });
  });

  describe('paymentOutcome — RG07', () => {
    it.each([undefined, null, '', 'ACCEPTED', 'refused', true, 1])('refuse %j', (paymentOutcome) => {
      expectInvalidInput(() => validateCreateReservationInput({ ...VALID, paymentOutcome }), 'paymentOutcome');
    });
  });
});

describe('validateCancelReservationInput — RG11', () => {
  it('extrait le customerId', () => {
    expect(validateCancelReservationInput({ customerId: 'bob', extra: 1 })).toEqual({ customerId: 'bob' });
  });

  it.each([undefined, null, [], 'bob'])('refuse un corps non objet (%j)', (body) => {
    expectInvalidInput(() => validateCancelReservationInput(body), 'objet');
  });

  it.each([{}, { customerId: 'Bob' }, { customerId: '' }])('refuse un customerId invalide (%j)', (body) => {
    expectInvalidInput(() => validateCancelReservationInput(body), 'customerId');
  });
});

describe('validateQuoteInput — devis F02 (prix total avant confirmation)', () => {
  it('extrait eventId, quantity et promoCode sans exiger customerId ni paymentOutcome', () => {
    expect(validateQuoteInput({ eventId: 'summer-festival', quantity: 2, promoCode: 'FESTIVAL10' })).toEqual({
      eventId: 'summer-festival',
      quantity: 2,
      promoCode: 'FESTIVAL10',
    });
  });

  it('promoCode omis → undefined ; champs de prix du client ignorés (RG09)', () => {
    expect(validateQuoteInput({ eventId: 'summer-festival', quantity: 1, totalCents: 1 })).toEqual({
      eventId: 'summer-festival',
      quantity: 1,
      promoCode: undefined,
    });
  });

  it.each([
    ['quantité 0', { eventId: 'summer-festival', quantity: 0 }, 'quantity'],
    ['quantité 6', { eventId: 'summer-festival', quantity: 6 }, 'quantity'],
    ['quantité chaîne', { eventId: 'summer-festival', quantity: '2' }, 'quantity'],
    ['eventId absent', { quantity: 2 }, 'eventId'],
    ['promoCode vide', { eventId: 'summer-festival', quantity: 2, promoCode: '' }, 'promoCode'],
  ])('400 INVALID_INPUT : %s', (_label, body, messagePart) => {
    expectInvalidInput(() => validateQuoteInput(body), messagePart);
  });

  it('400 INVALID_INPUT si le corps n\'est pas un objet', () => {
    expectInvalidInput(() => validateQuoteInput(null));
  });
});
