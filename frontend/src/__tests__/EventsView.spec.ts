import { flushPromises, mount } from '@vue/test-utils'
import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryHistory, createRouter } from 'vue-router'
import type { EventItem } from '../api/types'
import EventsView from '../views/EventsView.vue'

vi.mock('../api/client', async (importOriginal) => {
  const actual = await importOriginal<typeof import('../api/client')>()
  return { ...actual, listEvents: vi.fn() }
})

import { ApiClientError, listEvents } from '../api/client'

const events: EventItem[] = [
  {
    id: 'evt-rock',
    name: 'Rock Night',
    startsAt: '2030-06-15T18:00:00Z',
    unitPriceCents: 4995,
    capacity: 100,
    availableStock: 42,
  },
  {
    id: 'evt-jazz',
    name: 'Jazz Sunset',
    startsAt: '2030-06-16T19:30:00Z',
    unitPriceCents: 3000,
    capacity: 50,
    availableStock: 0,
  },
]

function makeRouter() {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: 'events', component: EventsView },
      { path: '/events/:id', name: 'event-detail', component: { template: '<div />' } },
    ],
  })
}

async function mountView() {
  const router = makeRouter()
  await router.push('/')
  await router.isReady()
  const wrapper = mount(EventsView, { global: { plugins: [router] } })
  return wrapper
}

describe('EventsView', () => {
  beforeEach(() => {
    vi.mocked(listEvents).mockReset()
  })

  it('affiche un état de chargement puis les événements', async () => {
    vi.mocked(listEvents).mockResolvedValue(events)
    const wrapper = await mountView()
    expect(wrapper.find('[role="status"]').text()).toContain('Chargement')

    await flushPromises()

    const cards = wrapper.findAll('[data-testid="event-card"]')
    expect(cards).toHaveLength(2)
    expect(cards[0]!.text()).toContain('Rock Night')
    expect(cards[0]!.text()).toContain('49,95 €')
    expect(cards[0]!.find('[data-testid="event-stock"]').text()).toBe('42 / 100')
    expect(cards[0]!.find('[data-testid="stock-badge"]').text()).toBe('Disponible')
    expect(cards[0]!.find('a').attributes('href')).toBe('/events/evt-rock')
  })

  it('affiche le badge « Complet » quand le stock est épuisé', async () => {
    vi.mocked(listEvents).mockResolvedValue(events)
    const wrapper = await mountView()
    await flushPromises()

    const jazz = wrapper.findAll('[data-testid="event-card"]')[1]!
    expect(jazz.find('[data-testid="event-stock"]').text()).toBe('0 / 50')
    expect(jazz.find('[data-testid="stock-badge"]').text()).toBe('Complet')
  })

  it('WCAG 2.5.3 — le nom accessible du lien contient son texte visible', async () => {
    vi.mocked(listEvents).mockResolvedValue(events)
    const wrapper = await mountView()
    await flushPromises()

    for (const card of wrapper.findAll('[data-testid="event-card"]')) {
      const link = card.get('a')
      expect(link.attributes('aria-label')).toContain(link.text())
    }
    expect(wrapper.findAll('a')[1]!.attributes('aria-label')).toBe('Voir le détail : Jazz Sunset')
    expect(wrapper.findAll('a')[0]!.attributes('aria-label')).toBe('Voir et réserver : Rock Night')
  })

  it('affiche une alerte accessible en cas d’erreur API', async () => {
    vi.mocked(listEvents).mockRejectedValue(new ApiClientError(500, 'INTERNAL', 'Boom'))
    const wrapper = await mountView()
    await flushPromises()

    const alert = wrapper.find('[role="alert"]')
    expect(alert.exists()).toBe(true)
    expect(alert.text()).toContain('Boom')
    expect(wrapper.findAll('[data-testid="event-card"]')).toHaveLength(0)
  })

  it('affiche un message quand il n’y a aucun événement', async () => {
    vi.mocked(listEvents).mockResolvedValue([])
    const wrapper = await mountView()
    await flushPromises()
    expect(wrapper.text()).toContain('Aucun événement')
  })
})
