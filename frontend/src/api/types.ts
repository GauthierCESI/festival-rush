/** Contrat d'API commun Festival Rush (préfixe /api). Montants en centimes (entiers). */

export interface EventItem {
  id: string
  name: string
  /** Date ISO 8601 UTC */
  startsAt: string
  unitPriceCents: number
  capacity: number
  availableStock: number
}

export type ReservationStatus = 'CONFIRMED' | 'CANCELLED'

export interface Reservation {
  id: string
  eventId: string
  customerId: string
  quantity: number
  unitPriceCents: number
  subtotalCents: number
  discountCents: number
  totalCents: number
  promoCode: string | null
  status: ReservationStatus
}

export interface ApiErrorPayload {
  error: {
    code: string
    message: string
  }
}

export type PaymentOutcome = 'accepted' | 'declined'

export interface CreateReservationRequest {
  eventId: string
  customerId: string
  quantity: number
  promoCode?: string
  paymentOutcome: PaymentOutcome
}

/** Devis indicatif (POST /api/reservations/quote) : aucun effet de bord côté serveur. */
export interface QuoteRequest {
  eventId: string
  quantity: number
  promoCode?: string
}

export type ReservationQuote = Pick<
  Reservation,
  'eventId' | 'quantity' | 'unitPriceCents' | 'subtotalCents' | 'discountCents' | 'totalCents' | 'promoCode'
>
