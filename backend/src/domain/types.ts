/** Types partagés du domaine Festival Rush (aucune logique ici : fichier exclu de la mutation). */

export type ReservationStatus = 'CONFIRMED' | 'CANCELLED';

export type PaymentOutcome = 'accepted' | 'declined';

/** Représentation JSON d'un événement. `startsAt` : ISO 8601 UTC, ex. `2030-06-15T18:00:00Z`. */
export interface EventDto {
  id: string;
  name: string;
  startsAt: string;
  unitPriceCents: number;
  capacity: number;
  availableStock: number;
}

/** Représentation JSON d'une réservation. Tous les montants sont en centimes (entiers). */
export interface ReservationDto {
  id: string;
  eventId: string;
  customerId: string;
  quantity: number;
  unitPriceCents: number;
  subtotalCents: number;
  discountCents: number;
  totalCents: number;
  promoCode: string | null;
  status: ReservationStatus;
}

export interface PromoCodeRecord {
  code: string;
  discountPercent: number;
  expiresAt: Date;
}

/** Port de lecture des événements (implémenté en PostgreSQL dans src/infrastructure). */
export interface EventRepository {
  findAll(): Promise<EventDto[]>;
  findById(id: string): Promise<EventDto | null>;
}
