/**
 * Règles métier de réservation et d'annulation (RG01, RG02, RG04, RG06, RG07, RG08).
 * Fonctions pures : l'heure courante est toujours fournie par l'appelant (`Clock`).
 */
import { AppError } from './errors.js';
import type { PaymentOutcome, PromoCodeRecord, ReservationDto } from './types.js';

export const MAX_TICKETS_PER_CUSTOMER_EVENT = 5;
export const CANCELLATION_MIN_HOURS = 48;
const MS_PER_HOUR = 60 * 60 * 1000;
const CANCELLATION_MIN_MS = CANCELLATION_MIN_HOURS * MS_PER_HOUR;

/** RG04 : code connu et `now < expiresAt` (valide strictement avant l'expiration). Renvoie le taux de remise. */
export function assertPromoCodeValid(promo: PromoCodeRecord | null, now: Date): number {
  if (!promo || now.getTime() >= promo.expiresAt.getTime()) {
    throw AppError.of('INVALID_PROMO_CODE', 'Code promo inconnu ou expiré.');
  }
  return promo.discountPercent;
}

/** RG01 : au plus 5 billets confirmés par couple (client, événement). */
export function assertCustomerLimit(confirmedQuantity: number, requestedQuantity: number): void {
  if (confirmedQuantity + requestedQuantity > MAX_TICKETS_PER_CUSTOMER_EVENT) {
    throw AppError.of(
      'CUSTOMER_LIMIT_EXCEEDED',
      `Limite de ${MAX_TICKETS_PER_CUSTOMER_EVENT} billets par client et par événement dépassée.`,
    );
  }
}

/** RG02 : le stock restant doit couvrir la quantité demandée. */
export function assertStockAvailable(availableStock: number, requestedQuantity: number): void {
  if (availableStock < requestedQuantity) {
    throw AppError.of('INSUFFICIENT_STOCK', 'Stock insuffisant pour cet événement.');
  }
}

/** RG07 : un paiement refusé annule la réservation (aucun effet de bord côté appelant). */
export function assertPaymentAccepted(paymentOutcome: PaymentOutcome): void {
  if (paymentOutcome === 'declined') {
    throw AppError.of('PAYMENT_DECLINED', 'Paiement refusé.');
  }
}

/**
 * RG06 puis RG08 : une réservation déjà annulée est refusée ; sinon l'annulation n'est possible
 * que si au moins 48 h **écoulées** séparent `now` du début de l'événement (48 h pile : autorisée).
 */
export function assertCanCancel(reservation: ReservationDto, eventStartsAt: string, now: Date): void {
  if (reservation.status === 'CANCELLED') {
    throw AppError.of('ALREADY_CANCELLED', 'Réservation déjà annulée.');
  }
  if (Date.parse(eventStartsAt) - now.getTime() < CANCELLATION_MIN_MS) {
    throw AppError.of(
      'CANCELLATION_CLOSED',
      `Annulation impossible à moins de ${CANCELLATION_MIN_HOURS} h du début de l'événement.`,
    );
  }
}
