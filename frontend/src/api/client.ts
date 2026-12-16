import type {
  ApiErrorPayload,
  CreateReservationRequest,
  EventItem,
  Reservation,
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

export function cancelReservation(id: string, customerId: string): Promise<Reservation> {
  return request<Reservation>(`/reservations/${encodeURIComponent(id)}/cancel`, {
    method: 'POST',
    body: JSON.stringify({ customerId }),
  })
}

/** Message lisible pour l'utilisateur, y compris le 501 du starter. */
export function describeError(error: unknown): string {
  if (error instanceof ApiClientError) {
    if (error.status === 501 || error.code === 'NOT_IMPLEMENTED') {
      return `Fonctionnalité pas encore implémentée côté serveur (501 NOT_IMPLEMENTED). ${error.message}`.trim()
    }
    return `${error.message} (${error.code})`
  }
  if (error instanceof Error) return error.message
  return 'Une erreur inconnue est survenue.'
}
