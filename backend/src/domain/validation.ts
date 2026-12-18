/**
 * Validation des entrées de l'API (contrat §6.2–6.3) : toute violation lève `400 INVALID_INPUT`.
 * Seuls les champs autorisés sont extraits : les champs de prix envoyés par le client sont ignorés (RG09).
 */
import { AppError } from './errors.js';
import type { PaymentOutcome } from './types.js';

export const CUSTOMER_ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,63}$/;
export const MIN_QUANTITY = 1;
export const MAX_QUANTITY = 5;
const PAYMENT_OUTCOMES: readonly PaymentOutcome[] = ['accepted', 'declined'];

/** Entrées d'un devis (prix total avant confirmation, F02) : aucune réservation n'est créée. */
export interface QuoteInput {
  eventId: string;
  quantity: number;
  promoCode: string | undefined;
}

export interface CreateReservationInput extends QuoteInput {
  customerId: string;
  paymentOutcome: PaymentOutcome;
}

export interface CancelReservationInput {
  customerId: string;
}

function invalidInput(message: string): AppError {
  return AppError.of('INVALID_INPUT', message);
}

function isNonBlankString(value: unknown): value is string {
  return typeof value === 'string' && value.trim().length > 0;
}

function requireObject(body: unknown): Record<string, unknown> {
  if (typeof body !== 'object' || body === null || Array.isArray(body)) {
    throw invalidInput('Le corps de la requête doit être un objet JSON.');
  }
  return body as Record<string, unknown>;
}

export function validateCustomerId(value: unknown): string {
  if (typeof value !== 'string' || !CUSTOMER_ID_PATTERN.test(value)) {
    throw invalidInput('customerId invalide : 1 à 64 caractères [a-z0-9_-], commençant par une lettre minuscule ou un chiffre.');
  }
  return value;
}

export function validateReservationId(value: unknown): string {
  if (!isNonBlankString(value)) {
    throw invalidInput('id de réservation invalide.');
  }
  return value;
}

function validateEventId(value: unknown): string {
  if (!isNonBlankString(value)) {
    throw invalidInput('eventId invalide : chaîne non vide attendue.');
  }
  return value;
}

/** `Number.isInteger` rejette déjà toute valeur non numérique (`"2"`, `true`, `null`…) : il suffit à typer. */
function isInteger(value: unknown): value is number {
  return Number.isInteger(value);
}

function validateQuantity(value: unknown): number {
  if (!isInteger(value) || value < MIN_QUANTITY || value > MAX_QUANTITY) {
    throw invalidInput(`quantity invalide : entier compris entre ${MIN_QUANTITY} et ${MAX_QUANTITY} attendu.`);
  }
  return value;
}

function validatePromoCode(value: unknown): string | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (!isNonBlankString(value)) {
    throw invalidInput('promoCode invalide : chaîne non vide attendue (ou champ omis).');
  }
  return value;
}

function validatePaymentOutcome(value: unknown): PaymentOutcome {
  const outcome = PAYMENT_OUTCOMES.find((candidate) => candidate === value);
  if (!outcome) {
    throw invalidInput('paymentOutcome invalide : "accepted" ou "declined" attendu.');
  }
  return outcome;
}

function extractQuoteFields(fields: Record<string, unknown>): QuoteInput {
  return {
    eventId: validateEventId(fields.eventId),
    quantity: validateQuantity(fields.quantity),
    promoCode: validatePromoCode(fields.promoCode),
  };
}

export function validateQuoteInput(body: unknown): QuoteInput {
  return extractQuoteFields(requireObject(body));
}

export function validateCreateReservationInput(body: unknown): CreateReservationInput {
  const fields = requireObject(body);
  return {
    ...extractQuoteFields(fields),
    customerId: validateCustomerId(fields.customerId),
    paymentOutcome: validatePaymentOutcome(fields.paymentOutcome),
  };
}

export function validateCancelReservationInput(body: unknown): CancelReservationInput {
  const fields = requireObject(body);
  return { customerId: validateCustomerId(fields.customerId) };
}
