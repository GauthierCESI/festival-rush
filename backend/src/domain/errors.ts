/**
 * Contrat d'erreur de l'API (section 6.4).
 * Toute erreur métier est levée sous forme d'`AppError` puis sérialisée par le
 * middleware HTTP en `{ "error": { "code": "...", "message": "..." } }`.
 */
export const ERROR_STATUS_BY_CODE = {
  INVALID_INPUT: 400,
  EVENT_NOT_FOUND: 404,
  RESERVATION_NOT_FOUND: 404,
  INSUFFICIENT_STOCK: 409,
  CUSTOMER_LIMIT_EXCEEDED: 409,
  ALREADY_CANCELLED: 409,
  CANCELLATION_CLOSED: 409,
  INVALID_PROMO_CODE: 422,
  PAYMENT_DECLINED: 422,
  INTERNAL_ERROR: 500,
  NOT_IMPLEMENTED: 501,
} as const;

export type ErrorCode = keyof typeof ERROR_STATUS_BY_CODE;

export interface ErrorBody {
  error: { code: ErrorCode; message: string };
}

export class AppError extends Error {
  readonly statusCode: number;
  readonly code: ErrorCode;

  constructor(statusCode: number, code: ErrorCode, message: string) {
    super(message);
    this.name = 'AppError';
    this.statusCode = statusCode;
    this.code = code;
  }

  /** Raccourci : le statut HTTP est déduit du code du contrat. */
  static of(code: ErrorCode, message: string): AppError {
    return new AppError(ERROR_STATUS_BY_CODE[code], code, message);
  }

  toBody(): ErrorBody {
    return { error: { code: this.code, message: this.message } };
  }
}

export function isAppError(value: unknown): value is AppError {
  return value instanceof AppError;
}
