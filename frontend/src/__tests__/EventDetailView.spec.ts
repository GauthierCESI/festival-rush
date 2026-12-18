import { flushPromises } from '@vue/test-utils'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { nextTick } from 'vue'
import type { EventItem, Reservation } from '../api/types'
import { resetCustomerIdState, useCustomerId } from '../composables/useCustomerId'
import EventDetailView from '../views/EventDetailView.vue'
import { deferred, makeEvent, makeReservation, mountWithRouter } from './fixtures'

vi.mock('../api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/client')>()
  return { ...actual, getEvent: vi.fn(), createReservation: vi.fn(), quoteReservation: vi.fn() }
})

import { ApiClientError, createReservation, getEvent, quoteReservation } from '../api/client'
import { QUOTE_DEBOUNCE_MS } from '../composables/useReservationQuote'

const mountView = (id = 'summer-festival', flush = true) =>
  mountWithRouter(EventDetailView, { props: { id } }, { flush }).then(({ wrapper }) => wrapper)

type Wrapper = Awaited<ReturnType<typeof mountView>>

async function fillAndSubmit(
  wrapper: Wrapper,
  { quantity = 2, promo = '', payment = 'accepted' }: { quantity?: number; promo?: string; payment?: string } = {},
) {
  await wrapper.get('#quantity').setValue(quantity)
  await wrapper.get('#promo-code').setValue(promo)
  await wrapper.get(`input[name="payment"][value="${payment}"]`).setValue(true)
  await wrapper.get('form.booking').trigger('submit')
}

const submitButton = (wrapper: Wrapper) => wrapper.get('button[type="submit"]')

/**
 * Attend que le devis soit stabilisé (horloge simulée) : on laisse d'abord Vue planifier le minuteur
 * (chargement + watch), puis on exécute tous les minuteurs en attente, jusqu'à ce qu'il n'en reste aucun.
 * Un seul pas fixe de QUOTE_DEBOUNCE_MS était instable sous Node 22 : un minuteur planifié pendant le pas
 * partait en retard et produisait un appel « fantôme » compté dans l'assertion suivante.
 */
async function settleQuote(): Promise<void> {
  for (let round = 0; round < 10; round += 1) {
    await flushPromises()
    if (vi.getTimerCount() === 0) return
    await vi.advanceTimersByTimeAsync(QUOTE_DEBOUNCE_MS)
  }
  throw new Error('Le devis ne se stabilise pas (minuteurs toujours en attente).')
}

describe('EventDetailView', () => {
  beforeEach(() => {
    localStorage.clear()
    resetCustomerIdState()
    vi.mocked(getEvent).mockReset().mockResolvedValue(makeEvent())
    vi.mocked(createReservation).mockReset()
    vi.mocked(quoteReservation).mockReset().mockResolvedValue({
      eventId: 'summer-festival', quantity: 1, unitPriceCents: 4995, subtotalCents: 4995,
      discountCents: 0, totalCents: 4995, promoCode: null,
    })
  })

  it('affiche le chargement puis les informations de l’événement', async () => {
    const pending = deferred<EventItem>()
    vi.mocked(getEvent).mockReturnValueOnce(pending.promise)
    const wrapper = await mountView('summer-festival', false)
    expect(wrapper.get('[role="status"]').text()).toContain('Chargement')

    pending.resolve(makeEvent())
    await flushPromises()
    expect(getEvent).toHaveBeenCalledWith('summer-festival')
    expect(wrapper.get('h1').text()).toBe('Summer Music Festival')
    expect(wrapper.text()).toContain('15 juin 2030')
    expect(wrapper.text()).toContain('UTC')
    expect(wrapper.text()).toContain('49,95 €')
    expect(wrapper.get('[data-testid="event-stock"]').text()).toBe('500 / 500')
    expect(wrapper.get('[data-testid="stock-badge"]').text()).toBe('Disponible')
    expect(wrapper.text()).toContain('Réservation au nom de alice')
  })

  it('affiche une erreur de chargement accessible et permet de réessayer', async () => {
    vi.mocked(getEvent).mockRejectedValueOnce(new ApiClientError(404, 'EVENT_NOT_FOUND', 'not found'))
    const wrapper = await mountView('inconnu')

    expect(wrapper.get('h1').text()).toBe('Événement indisponible')
    expect(wrapper.get('[role="alert"]').text()).toContain('EVENT_NOT_FOUND')

    await wrapper.get('[role="alert"] button').trigger('click')
    await flushPromises()
    expect(wrapper.get('h1').text()).toBe('Summer Music Festival')
  })

  it('désactive le formulaire et affiche « Complet » si le stock est épuisé', async () => {
    vi.mocked(getEvent).mockResolvedValue(makeEvent({ id: 'sold-out', availableStock: 0, capacity: 0 }))
    const wrapper = await mountView('sold-out')

    expect(wrapper.get('[data-testid="stock-badge"]').text()).toBe('Complet')
    expect(wrapper.text()).toContain('Cet événement est complet')
    expect(wrapper.get('fieldset.booking__fields').attributes('disabled')).toBeDefined()
    expect(submitButton(wrapper).attributes('disabled')).toBeDefined()

    await wrapper.get('form.booking').trigger('submit')
    expect(createReservation).not.toHaveBeenCalled()
  })

  it('calcule un sous-total indicatif et précise que le serveur calcule le prix final', async () => {
    const wrapper = await mountView()
    await wrapper.get('#quantity').setValue(3)
    expect(wrapper.get('[data-testid="estimated-subtotal"]').text()).toBe('149,85 €')
    expect(wrapper.text()).toContain('calculé par le serveur')
  })

  it.each([0, 6, 2.5])('refuse la quantité %s', async (quantity) => {
    const wrapper = await mountView()
    await wrapper.get('#quantity').setValue(quantity)

    expect(wrapper.get('#quantity').attributes('aria-invalid')).toBe('true')
    expect(wrapper.get('#quantity-error').text()).toContain('entier entre 1 et 5')
    expect(wrapper.get('[data-testid="estimated-subtotal"]').text()).toBe('—')
    expect(submitButton(wrapper).attributes('disabled')).toBeDefined()

    await wrapper.get('form.booking').trigger('submit')
    expect(createReservation).not.toHaveBeenCalled()
  })

  it('réserve sans code promo : promoCode omis, aucun prix client, montants serveur affichés', async () => {
    vi.mocked(createReservation).mockResolvedValue(makeReservation({ id: 'res-42' }))
    const wrapper = await mountView()
    vi.mocked(getEvent).mockResolvedValue(makeEvent({ availableStock: 498 }))

    await fillAndSubmit(wrapper, { quantity: 2, promo: '   ' })
    await flushPromises()

    const payload = vi.mocked(createReservation).mock.calls[0]![0]
    expect(payload).toEqual({ eventId: 'summer-festival', customerId: 'alice', quantity: 2, paymentOutcome: 'accepted' })
    expect(payload).not.toHaveProperty('promoCode')

    expect(wrapper.get('[data-testid="confirmation-id"]').text()).toBe('res-42')
    expect(wrapper.get('[data-testid="confirmation-subtotal"]').text()).toBe('99,90 €')
    expect(wrapper.get('[data-testid="confirmation-discount"]').text()).toBe('0,00 €')
    expect(wrapper.get('[data-testid="confirmation-total"]').text()).toBe('99,90 €')
    // Stock rafraîchi après la réservation
    expect(wrapper.get('[data-testid="event-stock"]').text()).toBe('498 / 500')
    expect(wrapper.find('[data-testid="submit-error"]').exists()).toBe(false)
  })

  it('réserve avec un code promo : code envoyé tel quel (trim) et remise serveur affichée', async () => {
    const reservation: Reservation = makeReservation({
      quantity: 2,
      discountCents: 999,
      totalCents: 8991,
      promoCode: 'FESTIVAL10',
    })
    vi.mocked(createReservation).mockResolvedValue(reservation)
    const wrapper = await mountView()

    await fillAndSubmit(wrapper, { quantity: 2, promo: ' FESTIVAL10 ' })
    await flushPromises()

    expect(vi.mocked(createReservation).mock.calls[0]![0]).toMatchObject({ promoCode: 'FESTIVAL10' })
    expect(wrapper.get('[data-testid="confirmation-discount"]').text()).toContain('9,99 €')
    expect(wrapper.get('[data-testid="confirmation-discount"]').text()).toContain('FESTIVAL10')
    expect(wrapper.get('[data-testid="confirmation-total"]').text()).toBe('89,91 €')
  })

  it.each([
    ['PAYMENT_DECLINED', 422, 'paiement a été refusé'],
    ['INVALID_PROMO_CODE', 422, 'Code promo inconnu ou expiré'],
    ['INSUFFICIENT_STOCK', 409, 'pas assez de places'],
    ['CUSTOMER_LIMIT_EXCEEDED', 409, 'Limite de 5 billets'],
  ])('affiche une alerte accessible pour %s', async (code, status, expected) => {
    vi.mocked(createReservation).mockRejectedValue(new ApiClientError(status, code, 'msg'))
    const wrapper = await mountView()

    await fillAndSubmit(wrapper, { payment: code === 'PAYMENT_DECLINED' ? 'declined' : 'accepted' })
    await flushPromises()

    const alert = wrapper.get('[data-testid="submit-error"]')
    expect(alert.attributes('role')).toBe('alert')
    expect(alert.text()).toContain(expected)
    expect(wrapper.find('[data-testid="confirmation"]').exists()).toBe(false)
    expect(submitButton(wrapper).attributes('disabled')).toBeUndefined()
  })

  it('transmet le choix « paiement refusé »', async () => {
    vi.mocked(createReservation).mockRejectedValue(new ApiClientError(422, 'PAYMENT_DECLINED', 'declined'))
    const wrapper = await mountView()
    await fillAndSubmit(wrapper, { payment: 'declined' })
    expect(vi.mocked(createReservation).mock.calls[0]![0].paymentOutcome).toBe('declined')
  })

  it('empêche la double soumission pendant la requête', async () => {
    const pending = deferred<Reservation>()
    vi.mocked(createReservation).mockReturnValue(pending.promise)
    const wrapper = await mountView()

    await fillAndSubmit(wrapper)
    expect(submitButton(wrapper).text()).toBe('Réservation en cours…')
    expect(submitButton(wrapper).attributes('disabled')).toBeDefined()
    expect(wrapper.get('fieldset.booking__fields').attributes('disabled')).toBeDefined()

    await wrapper.get('form.booking').trigger('submit')
    expect(createReservation).toHaveBeenCalledTimes(1)

    pending.resolve(makeReservation())
    await flushPromises()
    expect(submitButton(wrapper).text()).toBe('Réserver')
    expect(wrapper.find('[data-testid="confirmation"]').exists()).toBe(true)
  })

  it('conserve le stock affiché si son rafraîchissement échoue', async () => {
    vi.mocked(createReservation).mockResolvedValue(makeReservation())
    const wrapper = await mountView()
    vi.mocked(getEvent).mockRejectedValue(new Error('réseau'))

    await fillAndSubmit(wrapper)
    await flushPromises()
    expect(wrapper.get('[data-testid="event-stock"]').text()).toBe('500 / 500')
    expect(wrapper.find('[data-testid="confirmation"]').exists()).toBe(true)
  })

  it('bloque la réservation si l’identifiant client actif est invalide', async () => {
    const wrapper = await mountView()
    useCustomerId().customerId.value = 'Invalid ID'
    await nextTick()

    expect(wrapper.get('[data-testid="customer-id-error"]').attributes('role')).toBe('alert')
    expect(submitButton(wrapper).attributes('disabled')).toBeDefined()
    await wrapper.get('form.booking').trigger('submit')
    expect(createReservation).not.toHaveBeenCalled()
  })

  describe('F02 — prix total connu avant confirmation (devis serveur)', () => {
    beforeEach(() => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
    })
    afterEach(() => {
      vi.useRealTimers()
    })


    it('affiche le total à payer calculé par le serveur, remise FESTIVAL10 incluse', async () => {
      vi.mocked(quoteReservation).mockResolvedValue({
        eventId: 'summer-festival', quantity: 2, unitPriceCents: 4995, subtotalCents: 9990,
        discountCents: 999, totalCents: 8991, promoCode: 'FESTIVAL10',
      })
      const wrapper = await mountView()
      await wrapper.get('#quantity').setValue(2)
      await wrapper.get('#promo-code').setValue(' FESTIVAL10 ')
      await settleQuote()

      expect(quoteReservation).toHaveBeenLastCalledWith({ eventId: 'summer-festival', quantity: 2, promoCode: 'FESTIVAL10' })
      expect(wrapper.get('[data-testid="quote-discount"]').text()).toContain('9,99 €')
      expect(wrapper.get('[data-testid="quote-total"]').text()).toBe('89,91 €')
      expect(submitButton(wrapper).attributes('disabled')).toBeUndefined()
    })

    it('regroupe les frappes : un seul appel au serveur après la saisie', async () => {
      const wrapper = await mountView()
      await settleQuote()
      vi.mocked(quoteReservation).mockClear()
      await wrapper.get('#promo-code').setValue('F')
      await wrapper.get('#promo-code').setValue('FE')
      await wrapper.get('#promo-code').setValue('FES')
      await settleQuote()
      expect(quoteReservation).toHaveBeenCalledTimes(1)
      expect(quoteReservation).toHaveBeenCalledWith({ eventId: 'summer-festival', quantity: 1, promoCode: 'FES' })
    })

    it('signale un code promo refusé avant la soumission et désactive « Réserver »', async () => {
      vi.mocked(quoteReservation).mockRejectedValue(new ApiClientError(422, 'INVALID_PROMO_CODE', 'Code promo inconnu ou expiré.'))
      const wrapper = await mountView()
      await wrapper.get('#promo-code').setValue('EXPIRED10')
      await settleQuote()

      expect(wrapper.get('#promo-code').attributes('aria-invalid')).toBe('true')
      expect(wrapper.get('[data-testid="promo-error"]').text()).toContain('Code promo inconnu ou expiré')
      expect(wrapper.get('[data-testid="quote-total"]').text()).toBe('—')
      expect(submitButton(wrapper).attributes('disabled')).toBeDefined()
    })

    it('n’interroge pas le serveur pour une quantité invalide', async () => {
      const wrapper = await mountView()
      await settleQuote()
      vi.mocked(quoteReservation).mockClear()
      await wrapper.get('#quantity').setValue(7)
      await settleQuote()
      expect(quoteReservation).not.toHaveBeenCalled()
      expect(wrapper.get('[data-testid="quote-total"]').text()).toBe('—')
    })

    it('une erreur technique du devis n’empêche pas la réservation (le serveur recalcule)', async () => {
      vi.mocked(quoteReservation).mockRejectedValue(new ApiClientError(0, 'NETWORK_ERROR', 'down'))
      const wrapper = await mountView()
      await settleQuote()
      expect(wrapper.get('[data-testid="quote-total"]').text()).toBe('—')
      expect(wrapper.find('[data-testid="promo-error"]').exists()).toBe(false)
      expect(submitButton(wrapper).attributes('disabled')).toBeUndefined()
    })
  })

  describe('UX — gestion du focus et appels réseau après soumission', () => {
    it('WCAG 2.4.3 — après un refus, le focus va sur le message d’erreur (plus de focus perdu)', async () => {
      vi.mocked(createReservation).mockRejectedValue(new ApiClientError(422, 'PAYMENT_DECLINED', 'refusé'))
      const { wrapper } = await mountWithRouter(EventDetailView, { props: { id: 'summer-festival' }, attachTo: document.body })
      await fillAndSubmit(wrapper, { payment: 'declined' })
      await flushPromises()
      expect(document.activeElement).toBe(wrapper.get('[data-testid="submit-error"]').element)
    })

    it('WCAG 2.4.3 — après un succès, le focus va sur la confirmation', async () => {
      vi.mocked(createReservation).mockResolvedValue(makeReservation())
      const { wrapper } = await mountWithRouter(EventDetailView, { props: { id: 'summer-festival' }, attachTo: document.body })
      await fillAndSubmit(wrapper)
      await flushPromises()
      expect(document.activeElement).toBe(wrapper.get('[data-testid="confirmation"]').element)
    })

    it('ne redemande pas de devis quand seul le stock affiché change (même saisie)', async () => {
      vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] })
      try {
        vi.mocked(createReservation).mockResolvedValue(makeReservation())
        vi.mocked(getEvent).mockResolvedValueOnce(makeEvent()).mockResolvedValue(makeEvent({ availableStock: 498 }))
        const wrapper = await mountView()
        await settleQuote()
        const callsBefore = vi.mocked(quoteReservation).mock.calls.length

        await wrapper.get('form.booking').trigger('submit')
        await settleQuote()

        expect(wrapper.get('[data-testid="event-stock"]').text()).toBe('498 / 500')
        expect(vi.mocked(quoteReservation).mock.calls.length).toBe(callsBefore)
        expect(wrapper.get('[data-testid="quote-total"]').text()).not.toBe('Calcul…')
      } finally {
        vi.useRealTimers()
      }
    })
  })
})
