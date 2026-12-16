import { describe, expect, it } from 'vitest';
import { AppError, ERROR_STATUS_BY_CODE, isAppError, type ErrorCode } from '../../../src/domain/errors.js';

describe('ERROR_STATUS_BY_CODE (contrat §6.4)', () => {
  const expected: Array<[ErrorCode, number]> = [
    ['INVALID_INPUT', 400],
    ['EVENT_NOT_FOUND', 404],
    ['RESERVATION_NOT_FOUND', 404],
    ['INSUFFICIENT_STOCK', 409],
    ['CUSTOMER_LIMIT_EXCEEDED', 409],
    ['ALREADY_CANCELLED', 409],
    ['CANCELLATION_CLOSED', 409],
    ['INVALID_PROMO_CODE', 422],
    ['PAYMENT_DECLINED', 422],
    ['INTERNAL_ERROR', 500],
    ['NOT_IMPLEMENTED', 501],
  ];

  it('couvre exactement les codes du contrat', () => {
    expect(Object.keys(ERROR_STATUS_BY_CODE).sort()).toEqual(expected.map(([code]) => code).sort());
  });

  it.each(expected)('%s → HTTP %i', (code, status) => {
    expect(ERROR_STATUS_BY_CODE[code]).toBe(status);
    expect(AppError.of(code, 'msg').statusCode).toBe(status);
  });
});

describe('AppError', () => {
  it('porte statut, code et message', () => {
    const error = new AppError(409, 'INSUFFICIENT_STOCK', 'Stock insuffisant.');
    expect(error).toBeInstanceOf(Error);
    expect(error.name).toBe('AppError');
    expect(error.statusCode).toBe(409);
    expect(error.code).toBe('INSUFFICIENT_STOCK');
    expect(error.message).toBe('Stock insuffisant.');
  });

  it('AppError.of déduit le statut du code', () => {
    const error = AppError.of('EVENT_NOT_FOUND', 'Introuvable.');
    expect(error).toBeInstanceOf(AppError);
    expect(error.statusCode).toBe(404);
    expect(error.code).toBe('EVENT_NOT_FOUND');
    expect(error.message).toBe('Introuvable.');
  });

  it('se sérialise selon le contrat { error: { code, message } }', () => {
    expect(AppError.of('PAYMENT_DECLINED', 'Paiement refusé.').toBody()).toEqual({
      error: { code: 'PAYMENT_DECLINED', message: 'Paiement refusé.' },
    });
  });
});

describe('isAppError', () => {
  it('reconnaît une AppError', () => {
    expect(isAppError(AppError.of('INTERNAL_ERROR', 'x'))).toBe(true);
  });

  it.each([[new Error('x')], [{ code: 'INVALID_INPUT', statusCode: 400 }], [null], ['INVALID_INPUT']])(
    'rejette %j',
    (value) => {
      expect(isAppError(value)).toBe(false);
    },
  );
});
