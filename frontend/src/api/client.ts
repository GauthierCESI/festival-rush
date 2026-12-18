import type {
  ApiErrorPayload,
  CreateReservationRequest,
  EventItem,
  QuoteRequest,
  Reservation,
  ReservationQuote,
} from './types'

const API_BASE = '/api'

/** Erreur typée levée par le client pour toute réponse non 2xx ou erreur réseau. */
export class ApiClientError extends Error {
  readonly status: number
  readonly code: string

  constructor(status: number, code: string, message: string) {
    super(message)
    this.name = 'ApiClientError'
    this.status = status
    this.code = code
  }
}

function isApiErrorPayload(value: unknown): value is ApiErrorPayload {
  if (typeof value !== 'object' || value === null || !('error' in value)) return false
  const error = (value as { error: unknown }).error
  return (
    typeof error === 'object' &&
    error !== null &&
    typeof (error as { code?: unknown }).code === 'string' &&
    typeof (error as { message?: unknown }).message === 'string'
  )
}

async function request<T>(path: string, init: RequestInit = {}): Promise<T> {
  const headers: Record<string, string> = { Accept: 'application/json' }
  if (init.body !== undefined) headers['Content-Type'] = 'application/json'

  let response: Response
  try {
    response = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers: { ...headers, ...(init.headers as Record<string, string> | undefined) },
    })
  } catch {
    throw new ApiClientError(0, 'NETWORK_ERROR', 'Impossible de joindre le serveur. Vérifiez votre connexion.')
  }

  const text = await response.text()
  let body: unknown = null
  if (text) {
    try {
      body = JSON.parse(text)
    } catch {
      body = null
    }
  }

  if (!response.ok) {
    if (isApiErrorPayload(body)) {
      throw new ApiClientError(response.status, body.error.code, body.error.message)
    }
    throw new ApiClientError(
      response.status,
      'HTTP_ERROR',
      `Erreur inattendue du serveur (HTTP ${response.status}).`,
    )
  }

  return body as T
}

export function listEvents(): Promise<EventItem[]> {
  return request<EventItem[]>('/events')
}

export function getEvent(id: string): Promise<EventItem> {
  return request<EventItem>(`/events/${encodeURIComponent(id)}`)
}

export function listReservations(customerId: string): Promise<Reservation[]> {
  const query = new URLSearchParams({ customerId })
  return request<Reservation[]>(`/reservations?${query.toString()}`)
}

export function createReservation(payload: CreateReservationRequest): Promise<Reservation> {
  return request<Reservation>('/reservations', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function quoteReservation(payload: QuoteRequest): Promise<ReservationQuote> {
  return request<ReservationQuote>('/reservations/quote', {
    method: 'POST',
    body: JSON.stringify(payload),
  })
}

export function cancelReservation(id: string, customerId: string): Promise<Reservation> {
  return request<Reservation>(`/reservations/${encodeURIComponent(id)}/cancel`, {
    method: 'POST',
    body: JSON.stringify({ customerId }),
  })
}

/** Messages en français pour les codes d'erreur métier du contrat (§6.4). */
const ERROR_MESSAGES: Readonly<Record<string, string>> = {
  INVALID_INPUT: 'Les données saisies sont invalides.',
  EVENT_NOT_FOUND: "Cet événement n'existe pas.",
  RESERVATION_NOT_FOUND: 'Réservation introuvable pour ce client.',
  INSUFFICIENT_STOCK: "Il ne reste pas assez de places pour cette quantité.",
  CUSTOMER_LIMIT_EXCEEDED: 'Limite de 5 billets par client et par événement dépassée.',
  ALREADY_CANCELLED: 'Cette réservation est déjà annulée.',
  CANCELLATION_CLOSED: "L'annulation n'est plus possible à moins de 48 h de l'événement.",
  INVALID_PROMO_CODE: 'Code promo inconnu ou expiré.',
  PAYMENT_DECLINED: "Le paiement a été refusé : aucune place n'a été réservée.",
  INTERNAL_ERROR: 'Une erreur interne est survenue. Réessayez plus tard.',
}

/** Message lisible pour l'utilisateur (codes métier traduits, 501 géré en filet de sécurité). */
export function describeError(error: unknown): string {
  if (error instanceof ApiClientError) {
    if (error.status === 501 || error.code === 'NOT_IMPLEMENTED') {
      return `Fonctionnalité pas encore implémentée côté serveur (501 NOT_IMPLEMENTED). ${error.message}`.trim()
    }
    return `${ERROR_MESSAGES[error.code] ?? error.message} (${error.code})`
  }
  if (error instanceof Error) return error.message
  return 'Une erreur inconnue est survenue.'
}
