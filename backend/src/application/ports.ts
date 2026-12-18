/**
 * Ports de persistance du cas d'usage « réservation ».
 * Implémentés en PostgreSQL (src/infrastructure) et en mémoire (tests unitaires).
 */
import type { EventDto, PromoCodeRecord, ReservationDto } from '../domain/types.js';

/** Opérations disponibles à l'intérieur d'une transaction (toutes atomiques avec le COMMIT final). */
export interface ReservationTransaction {
  /** Lit l'événement en le verrouillant jusqu'à la fin de la transaction (`FOR UPDATE`). */
  lockEvent(eventId: string): Promise<EventDto | null>;
  findPromoCode(code: string): Promise<PromoCodeRecord | null>;
  /** Somme des quantités des réservations CONFIRMED du client pour l'événement. */
  sumConfirmedQuantity(eventId: string, customerId: string): Promise<number>;
  /** Ajoute `delta` (positif ou négatif) au stock disponible de l'événement. */
  adjustStock(eventId: string, delta: number): Promise<void>;
  insertReservation(reservation: ReservationDto): Promise<void>;
  /** Lit et verrouille la réservation **du client** ; `null` si inexistante ou appartenant à un autre client. */
  lockReservation(reservationId: string, customerId: string): Promise<ReservationDto | null>;
  markCancelled(reservationId: string): Promise<void>;
}

export interface ReservationStore {
  /** Exécute `work` dans une transaction : COMMIT si elle réussit, ROLLBACK (aucun effet) si elle lève. */
  withTransaction<T>(work: (tx: ReservationTransaction) => Promise<T>): Promise<T>;
  /** Lecture sans verrou d'un événement (devis indicatif, hors transaction). */
  findEvent(eventId: string): Promise<EventDto | null>;
  /** Lecture sans verrou d'un code promo (devis indicatif, hors transaction). */
  findPromoCode(code: string): Promise<PromoCodeRecord | null>;
  /** Toutes les réservations du client (confirmées et annulées), ordre de création. */
  findByCustomer(customerId: string): Promise<ReservationDto[]>;
}
