import { flushPromises } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import type { Reservation } from '../api/types'
import { resetCustomerIdState, useCustomerId } from '../composables/useCustomerId'
import ReservationsView from '../views/ReservationsView.vue'
import { deferred, makeEvent, makeReservation, mountWithRouter } from './fixtures'

vi.mock('../api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/client')>()
  return { ...actual, listReservations: vi.fn(), cancelReservation: vi.fn(), listEvents: vi.fn() }
})

import { ApiClientError, cancelReservation, listEvents, listReservations } from '../api/client'

const confirmed = makeReservation({
  id: 'res-1',
  discountCents: 999,
  totalCents: 8991,
  promoCode: 'FESTIVAL10',
})
const cancelled = makeReservation({ id: 'res-2', eventId: 'rush-festival', quantity: 1, status: 'CANCELLED' })

const mountView = (flush = true) =>
  mountWithRouter(ReservationsView, {}, { flush, path: '/reservations' }).then(({ wrapper }) => wrapper)

type Wrapper = Awaited<ReturnType<typeof mountView>>
const items = (wrapper: Wrapper) => wrapper.findAll('[data-testid="reservation-item"]')
type Item = ReturnType<typeof items>[number]

/** Annulation en deux temps : « Annuler » puis « Confirmer l'annulation ». */
async function requestCancel(item: Item): Promise<void> {
  await item.get('[data-testid="cancel-button"]').trigger('click')
  await item.get('[data-testid="confirm-cancel"]').trigger('click')
}

describe('ReservationsView', () => {
  beforeEach(() => {
    localStorage.clear()
    resetCustomerIdState()
    vi.mocked(listReservations).mockReset().mockResolvedValue([confirmed, cancelled])
    vi.mocked(cancelReservation).mockReset()
    vi.mocked(listEvents).mockReset().mockResolvedValue([makeEvent()])
  })

  it('affiche le chargement puis les réservations du client actif', async () => {
    const pending = deferred<Reservation[]>()
    vi.mocked(listReservations).mockReturnValueOnce(pending.promise)
    const wrapper = await mountView(false)
    expect(wrapper.text()).toContain('Chargement des réservations')

    pending.resolve([confirmed, cancelled])
    await flushPromises()
    expect(listReservations).toHaveBeenCalledWith('alice')
    expect(wrapper.text()).toContain('Réservations du client alice')
    expect(items(wrapper)).toHaveLength(2)
  })

  it('distingue les statuts et affiche les montants enregistrés', async () => {
    const wrapper = await mountView()
    const [first, second] = items(wrapper)

    expect(first!.get('[data-testid="reservation-status"]').text()).toBe('Confirmée')
    expect(first!.get('[data-testid="reservation-status"]').classes()).toContain('badge--success')
    expect(first!.get('[data-testid="reservation-total"]').text()).toBe('89,91 €')
    expect(first!.text()).toContain('FESTIVAL10')
    expect(first!.text()).toContain('9,99 €')
    expect(first!.find('button').exists()).toBe(true)

    expect(second!.get('[data-testid="reservation-status"]').text()).toBe('Annulée')
    expect(second!.get('[data-testid="reservation-status"]').classes()).toContain('badge--muted')
    expect(second!.text()).toContain('rush-festival')
    expect(second!.text()).toContain('Aucun')
    expect(second!.find('button').exists()).toBe(false)
  })

  it('affiche un état vide avec un lien vers les événements', async () => {
    vi.mocked(listReservations).mockResolvedValue([])
    const wrapper = await mountView()
    expect(wrapper.text()).toContain('Aucune réservation pour ce client')
    expect(wrapper.get('.empty a').attributes('href')).toBe('/')
  })

  it('affiche une erreur de chargement et permet de réessayer', async () => {
    vi.mocked(listReservations).mockRejectedValueOnce(new ApiClientError(500, 'INTERNAL_ERROR', 'x'))
    const wrapper = await mountView()
    expect(wrapper.get('[role="alert"]').text()).toContain('Impossible de charger les réservations')

    await wrapper.get('[role="alert"] button').trigger('click')
    await flushPromises()
    expect(items(wrapper)).toHaveLength(2)
  })

  it('annule une réservation confirmée, désactive le bouton pendant la requête et confirme', async () => {
    const pending = deferred<Reservation>()
    vi.mocked(cancelReservation).mockReturnValue(pending.promise)
    const wrapper = await mountView()
    await requestCancel(items(wrapper)[0]!)
    const button = items(wrapper)[0]!.get('[data-testid="confirm-cancel"]')
    expect(cancelReservation).toHaveBeenCalledWith('res-1', 'alice')
    expect(button.text()).toBe('Annulation…')
    expect(button.attributes('disabled')).toBeDefined()

    await button.trigger('click')
    expect(cancelReservation).toHaveBeenCalledTimes(1)

    pending.resolve({ ...confirmed, status: 'CANCELLED' })
    await flushPromises()

    expect(items(wrapper)[0]!.get('[data-testid="reservation-status"]').text()).toBe('Annulée')
    expect(items(wrapper)[0]!.find('button').exists()).toBe(false)
    expect(wrapper.get('[data-testid="cancel-feedback"]').text()).toBe('Réservation res-1 annulée.')
  })

  it.each([
    ['CANCELLATION_CLOSED', '48 h'],
    ['ALREADY_CANCELLED', 'déjà annulée'],
  ])('explique un refus d’annulation %s', async (code, expected) => {
    vi.mocked(cancelReservation).mockRejectedValue(new ApiClientError(409, code, 'refus'))
    const wrapper = await mountView()

    await requestCancel(items(wrapper)[0]!)
    await flushPromises()

    const alert = wrapper.get('[data-testid="cancel-error"]')
    expect(alert.attributes('role')).toBe('alert')
    expect(alert.text()).toContain(expected)
    expect(items(wrapper)[0]!.get('[data-testid="reservation-status"]').text()).toBe('Confirmée')
    expect(items(wrapper)[0]!.get('[data-testid="cancel-button"]').attributes('disabled')).toBeUndefined()
  })

  it('UX — demande une confirmation avant d’annuler (action irréversible) et permet de renoncer', async () => {
    const wrapper = await mountView()
    const item = items(wrapper)[0]!
    await item.get('[data-testid="cancel-button"]').trigger('click')

    expect(cancelReservation).not.toHaveBeenCalled()
    expect(item.text()).toContain('Les places seront restituées')
    expect(item.get('[data-testid="confirm-cancel"]').text()).toBe('Confirmer l’annulation')

    await item.get('[data-testid="keep-reservation"]').trigger('click')
    expect(item.find('[data-testid="confirm-cancel"]').exists()).toBe(false)
    expect(item.find('[data-testid="cancel-button"]').exists()).toBe(true)
    expect(cancelReservation).not.toHaveBeenCalled()
  })

  it('UX — affiche le nom et la date de l’événement plutôt que son identifiant technique', async () => {
    const wrapper = await mountView()
    const [first, second] = items(wrapper)
    expect(listEvents).toHaveBeenCalledTimes(1)
    expect(first!.get('h2').text()).toContain('Summer Music Festival')
    expect(first!.text()).toContain('15 juin 2030')
    // Événement absent de la liste : repli sur l'identifiant, sans erreur.
    expect(second!.get('h2').text()).toContain('rush-festival')
  })

  it('UX — si les événements ne se chargent pas, la liste reste utilisable (repli sur l’identifiant)', async () => {
    vi.mocked(listEvents).mockRejectedValue(new ApiClientError(0, 'NETWORK_ERROR', 'down'))
    const wrapper = await mountView()
    expect(items(wrapper)).toHaveLength(2)
    expect(items(wrapper)[0]!.get('h2').text()).toContain('summer-festival')
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
  })

  it('recharge la liste quand le client actif change et efface les messages', async () => {
    vi.mocked(cancelReservation).mockRejectedValue(new ApiClientError(409, 'CANCELLATION_CLOSED', 'x'))
    const wrapper = await mountView()
    await requestCancel(items(wrapper)[0]!)
    await flushPromises()

    vi.mocked(listReservations).mockResolvedValue([makeReservation({ id: 'res-bob', customerId: 'bob' })])
    useCustomerId().setCustomerId('bob')
    await flushPromises()

    expect(listReservations).toHaveBeenLastCalledWith('bob')
    expect(wrapper.text()).toContain('Réservations du client bob')
    expect(items(wrapper)).toHaveLength(1)
    expect(items(wrapper)[0]!.text()).toContain('res-bob')
    expect(wrapper.find('[data-testid="cancel-error"]').exists()).toBe(false)
  })

  it('ignore une réponse obsolète arrivée après un changement de client', async () => {
    const slowAlice = deferred<Reservation[]>()
    const slowAliceError = deferred<Reservation[]>()
    vi.mocked(listReservations)
      .mockReturnValueOnce(slowAlice.promise)
      .mockReturnValueOnce(slowAliceError.promise)
      .mockResolvedValueOnce([makeReservation({ id: 'res-charlie', customerId: 'charlie' })])
    const wrapper = await mountView(false)

    useCustomerId().setCustomerId('bob')
    await nextTick()
    useCustomerId().setCustomerId('charlie')
    await flushPromises()

    slowAlice.resolve([confirmed])
    slowAliceError.reject(new ApiClientError(500, 'INTERNAL_ERROR', 'late'))
    await flushPromises()

    expect(items(wrapper)).toHaveLength(1)
    expect(items(wrapper)[0]!.text()).toContain('res-charlie')
    expect(wrapper.find('[role="alert"]').exists()).toBe(false)
  })
})
