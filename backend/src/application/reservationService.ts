import { randomUUID } from 'node:crypto';
import type { Clock } from '../domain/clock.js';
import { AppError } from '../domain/errors.js';
import { calculateReservationAmounts } from '../domain/pricing.js';
import {
  assertCanCancel,
  assertCustomerLimit,
  assertPaymentAccepted,
  assertPromoCodeValid,
  assertStockAvailable,
} from '../domain/reservationRules.js';
import type { PromoCodeRecord, ReservationDto } from '../domain/types.js';
import {
  validateCancelReservationInput,
  validateCreateReservationInput,
  validateCustomerId,
  validateQuoteInput,
  validateReservationId,
  type CreateReservationInput,
} from '../domain/validation.js';
import type { ReservationStore } from './ports.js';

export type IdGenerator = () => string;

/** Devis indicatif (F02) : montants calculés par le serveur, sans réservation ni contrôle de stock. */
export type ReservationQuote = Pick<
  ReservationDto,
  'eventId' | 'quantity' | 'unitPriceCents' | 'subtotalCents' | 'discountCents' | 'totalCents' | 'promoCode'
>;

type PromoCodeLookup = (code: string) => Promise<PromoCodeRecord | null>;

const NO_DISCOUNT_PERCENT = 0;

/**
 * Cas d'usage réservation / consultation / annulation.
 * Ordre des contrôles (§6.4) — création : validation → événement → promo → limite client → stock → paiement ;
 * annulation : validation → existence/appartenance → état → délai.
 * Les contrôles sensibles à la concurrence s'exécutent dans la transaction, après verrouillage de l'événement.
 */
export class ReservationService {
  constructor(
    private readonly store: ReservationStore,
    private readonly clock: Clock,
    private readonly generateId: IdGenerator = randomUUID,
  ) {}

  async createReservation(rawInput: unknown): Promise<ReservationDto> {
    const input = validateCreateReservationInput(rawInput);
    return this.store.withTransaction(async (tx) => {
      const event = await tx.lockEvent(input.eventId);
      if (!event) {
        throw AppError.of('EVENT_NOT_FOUND', `Événement introuvable : ${input.eventId}.`);
      }
      const discountPercent = await this.discountPercentFor((code) => tx.findPromoCode(code), input.promoCode);
      assertCustomerLimit(await tx.sumConfirmedQuantity(event.id, input.customerId), input.quantity);
      assertStockAvailable(event.availableStock, input.quantity);
      assertPaymentAccepted(input.paymentOutcome);

      const reservation = this.buildReservation(input, event.unitPriceCents, discountPercent);
      await tx.adjustStock(event.id, -input.quantity);
      await tx.insertReservation(reservation);
      return reservation;
    });
  }

  /** Même calcul que la création (événement → code promo → montants), en lecture seule. */
  async quoteReservation(rawInput: unknown): Promise<ReservationQuote> {
    const input = validateQuoteInput(rawInput);
    const event = await this.store.findEvent(input.eventId);
    if (!event) {
      throw AppError.of('EVENT_NOT_FOUND', `Événement introuvable : ${input.eventId}.`);
    }
    const discountPercent = await this.discountPercentFor((code) => this.store.findPromoCode(code), input.promoCode);
    return {
      eventId: event.id,
      quantity: input.quantity,
      ...calculateReservationAmounts(event.unitPriceCents, input.quantity, discountPercent),
      promoCode: input.promoCode ?? null,
    };
  }

  async listReservations(rawCustomerId: unknown): Promise<ReservationDto[]> {
    return this.store.findByCustomer(validateCustomerId(rawCustomerId));
  }

  async cancelReservation(rawReservationId: unknown, rawBody: unknown): Promise<ReservationDto> {
    const reservationId = validateReservationId(rawReservationId);
    const { customerId } = validateCancelReservationInput(rawBody);
    return this.store.withTransaction(async (tx) => {
      const reservation = await tx.lockReservation(reservationId, customerId);
      if (!reservation) {
        throw AppError.of('RESERVATION_NOT_FOUND', `Réservation introuvable : ${reservationId}.`);
      }
      const event = await tx.lockEvent(reservation.eventId);
      if (!event) {
        throw new Error(`Événement ${reservation.eventId} absent pour la réservation ${reservationId}.`);
      }
      assertCanCancel(reservation, event.startsAt, this.clock.now());

      await tx.markCancelled(reservation.id);
      await tx.adjustStock(event.id, reservation.quantity);
      return { ...reservation, status: 'CANCELLED' };
    });
  }

  private async discountPercentFor(findPromoCode: PromoCodeLookup, promoCode: string | undefined): Promise<number> {
    if (promoCode === undefined) {
      return NO_DISCOUNT_PERCENT;
    }
    return assertPromoCodeValid(await findPromoCode(promoCode), this.clock.now());
  }

  private buildReservation(input: CreateReservationInput, unitPriceCents: number, discountPercent: number): ReservationDto {
    return {
      id: this.generateId(),
      eventId: input.eventId,
      customerId: input.customerId,
      quantity: input.quantity,
      ...calculateReservationAmounts(unitPriceCents, input.quantity, discountPercent),
      promoCode: input.promoCode ?? null,
      status: 'CONFIRMED',
    };
  }
}
