import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import {
  ApiClientError,
  cancelReservation,
  createReservation,
  describeError,
  getEvent,
  listEvents,
  listReservations,
  quoteReservation,
} from '../api/client'
import { makeEvent, makeReservation } from './fixtures'

const fetchMock = vi.fn<typeof fetch>()

function respond(status: number, body?: unknown): Response {
  const text = body === undefined ? '' : typeof body === 'string' ? body : JSON.stringify(body)
  return new Response(text || null, { status })
}

function lastCall(): { url: string; init: RequestInit } {
  const [url, init] = fetchMock.mock.calls.at(-1)!
  return { url: String(url), init: init ?? {} }
}

describe('api/client', () => {
  beforeEach(() => {
    fetchMock.mockReset()
    vi.stubGlobal('fetch', fetchMock)
  })

  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('listEvents appelle GET /api/events et renvoie le JSON', async () => {
    const events = [makeEvent()]
    fetchMock.mockResolvedValue(respond(200, events))

    await expect(listEvents()).resolves.toEqual(events)
    const { url, init } = lastCall()
    expect(url).toBe('/api/events')
    expect(init.method).toBeUndefined()
    expect(init.headers).toEqual({ Accept: 'application/json' })
  })

  it('getEvent encode l’identifiant dans l’URL', async () => {
    fetchMock.mockResolvedValue(respond(200, makeEvent()))
    await getEvent('a b/c')
    expect(lastCall().url).toBe('/api/events/a%20b%2Fc')
  })

  it('listReservations passe customerId en paramètre de requête', async () => {
    fetchMock.mockResolvedValue(respond(200, []))
    await expect(listReservations('alice')).resolves.toEqual([])
    expect(lastCall().url).toBe('/api/reservations?customerId=alice')
  })

  it('createReservation envoie un POST JSON avec le payload tel quel', async () => {
    const reservation = makeReservation()
    fetchMock.mockResolvedValue(respond(201, reservation))
    const payload = { eventId: 'summer-festival', customerId: 'alice', quantity: 2, paymentOutcome: 'accepted' as const }

    await expect(createReservation(payload)).resolves.toEqual(reservation)
    const { url, init } = lastCall()
    expect(url).toBe('/api/reservations')
    expect(init.method).toBe('POST')
    expect(init.headers).toEqual({ Accept: 'application/json', 'Content-Type': 'application/json' })
    expect(JSON.parse(String(init.body))).toEqual(payload)
  })

  it('cancelReservation envoie POST /api/reservations/:id/cancel avec customerId', async () => {
    fetchMock.mockResolvedValue(respond(200, makeReservation({ status: 'CANCELLED' })))
    const result = await cancelReservation('res/1', 'bob')
    expect(result.status).toBe('CANCELLED')
    const { url, init } = lastCall()
    expect(url).toBe('/api/reservations/res%2F1/cancel')
    expect(init.method).toBe('POST')
    expect(JSON.parse(String(init.body))).toEqual({ customerId: 'bob' })
  })

  it('quoteReservation envoie POST /api/reservations/quote sans customerId ni prix', async () => {
    const quote = { eventId: 'summer-festival', quantity: 2, unitPriceCents: 4995, subtotalCents: 9990, discountCents: 999, totalCents: 8991, promoCode: 'FESTIVAL10' }
    fetchMock.mockResolvedValue(respond(200, quote))
    await expect(quoteReservation({ eventId: 'summer-festival', quantity: 2, promoCode: 'FESTIVAL10' })).resolves.toEqual(quote)
    const { url, init } = lastCall()
    expect(url).toBe('/api/reservations/quote')
    expect(init.method).toBe('POST')
    expect(JSON.parse(String(init.body))).toEqual({ eventId: 'summer-festival', quantity: 2, promoCode: 'FESTIVAL10' })
  })

  it('renvoie null pour une réponse 2xx sans corps', async () => {
    fetchMock.mockResolvedValue(respond(204))
    await expect(listEvents()).resolves.toBeNull()
  })

  it('lève une ApiClientError typée depuis le payload d’erreur du contrat', async () => {
    fetchMock.mockResolvedValue(respond(409, { error: { code: 'INSUFFICIENT_STOCK', message: 'Stock insuffisant' } }))
    const error = await listEvents().catch((e: unknown) => e)
    expect(error).toBeInstanceOf(ApiClientError)
    expect(error).toMatchObject({ status: 409, code: 'INSUFFICIENT_STOCK', message: 'Stock insuffisant' })
  })

  it.each([
    ['un corps non JSON', '<html>Bad gateway</html>'],
    ['un JSON hors contrat', { error: 'oops' }],
    ['un corps vide', undefined],
  ])('lève HTTP_ERROR pour %s', async (_label, body) => {
    fetchMock.mockResolvedValue(respond(502, body))
    await expect(listEvents()).rejects.toMatchObject({ status: 502, code: 'HTTP_ERROR' })
  })

  it('lève NETWORK_ERROR si fetch échoue', async () => {
    fetchMock.mockRejectedValue(new TypeError('Failed to fetch'))
    await expect(listEvents()).rejects.toMatchObject({ status: 0, code: 'NETWORK_ERROR' })
  })
})

describe('describeError', () => {
  it.each([
    ['PAYMENT_DECLINED', 422, 'paiement a été refusé'],
    ['INVALID_PROMO_CODE', 422, 'Code promo inconnu ou expiré'],
    ['INSUFFICIENT_STOCK', 409, 'pas assez de places'],
    ['CUSTOMER_LIMIT_EXCEEDED', 409, 'Limite de 5 billets'],
    ['CANCELLATION_CLOSED', 409, '48 h'],
    ['ALREADY_CANCELLED', 409, 'déjà annulée'],
    ['INVALID_INPUT', 400, 'invalides'],
  ])('traduit %s en message lisible avec le code', (code, status, expected) => {
    const message = describeError(new ApiClientError(status, code, 'server message'))
    expect(message).toContain(expected)
    expect(message).toContain(`(${code})`)
  })

  it('retombe sur le message serveur pour un code inconnu', () => {
    expect(describeError(new ApiClientError(418, 'TEAPOT', 'Je suis une théière'))).toBe('Je suis une théière (TEAPOT)')
  })

  it('signale explicitement un 501', () => {
    expect(describeError(new ApiClientError(501, 'NOT_IMPLEMENTED', 'todo'))).toContain('501 NOT_IMPLEMENTED')
  })

  it('utilise le message d’une Error quelconque', () => {
    expect(describeError(new Error('boom'))).toBe('boom')
  })

  it('a un message par défaut pour une valeur inconnue', () => {
    expect(describeError('???')).toBe('Une erreur inconnue est survenue.')
  })
})
