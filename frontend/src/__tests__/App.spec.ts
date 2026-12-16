import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App.vue'
import { resetCustomerIdState } from '../composables/useCustomerId'
import { router } from '../router'
import NotFoundView from '../views/NotFoundView.vue'
import { mountWithRouter } from './fixtures'

vi.mock('../api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/client')>()
  return { ...actual, listEvents: vi.fn(), listReservations: vi.fn() }
})

import { listEvents, listReservations } from '../api/client'

describe('App', () => {
  beforeEach(() => {
    localStorage.clear()
    resetCustomerIdState()
    vi.mocked(listEvents).mockResolvedValue([])
    vi.mocked(listReservations).mockResolvedValue([])
    // jsdom n'implémente pas scrollTo (utilisé par scrollBehavior du routeur)
    vi.spyOn(window, 'scrollTo').mockImplementation(() => {})
  })

  it('expose les landmarks, le lien d’évitement et la navigation principale', async () => {
    await router.push('/')
    await router.isReady()
    const wrapper = mount(App, { global: { plugins: [router] } })
    await flushPromises()

    expect(wrapper.get('a.skip-link').attributes('href')).toBe('#main-content')
    expect(wrapper.find('header').exists()).toBe(true)
    expect(wrapper.get('main').attributes('id')).toBe('main-content')
    expect(wrapper.find('footer').exists()).toBe(true)

    const nav = wrapper.get('nav[aria-label="Navigation principale"]')
    expect(nav.findAll('a').map((a) => a.attributes('href'))).toEqual(['/', '/reservations'])
    expect(nav.get('a.is-active').text()).toBe('Événements')
    expect(wrapper.find('form[aria-label="Client actif"]').exists()).toBe(true)
    expect(document.title).toBe('Événements · Festival Rush')
  })

  it('navigue vers « Mes réservations » et la page 404', async () => {
    await router.push('/')
    const wrapper = mount(App, { global: { plugins: [router] } })

    await router.push('/reservations')
    await flushPromises()
    expect(wrapper.get('nav a.is-active').text()).toBe('Mes réservations')
    expect(wrapper.get('h1').text()).toBe('Mes réservations')
    expect(document.title).toBe('Mes réservations · Festival Rush')

    await router.push('/nulle-part')
    await flushPromises()
    expect(wrapper.get('h1').text()).toBe('Page introuvable')
  })
})

describe('NotFoundView', () => {
  it('indique que la page est introuvable et propose un retour', async () => {
    const { wrapper } = await mountWithRouter(NotFoundView)
    expect(wrapper.get('h1').text()).toBe('Page introuvable')
    expect(wrapper.get('a').attributes('href')).toBe('/')
  })
})
