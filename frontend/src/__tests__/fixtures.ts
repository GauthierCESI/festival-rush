import { flushPromises, mount, type ComponentMountingOptions } from '@vue/test-utils'
import type { Component } from 'vue'
import { createMemoryHistory, createRouter, type Router } from 'vue-router'
import type { EventItem, Reservation } from '../api/types'

export function makeEvent(overrides: Partial<EventItem> = {}): EventItem {
  return {
    id: 'summer-festival',
    name: 'Summer Music Festival',
    startsAt: '2030-06-15T18:00:00Z',
    unitPriceCents: 4995,
    capacity: 500,
    availableStock: 500,
    ...overrides,
  }
}

export function makeReservation(overrides: Partial<Reservation> = {}): Reservation {
  return {
    id: 'res-1',
    eventId: 'summer-festival',
    customerId: 'alice',
    quantity: 2,
    unitPriceCents: 4995,
    subtotalCents: 9990,
    discountCents: 0,
    totalCents: 9990,
    promoCode: null,
    status: 'CONFIRMED',
    ...overrides,
  }
}

const Stub = { template: '<div />' }

export function makeTestRouter(): Router {
  return createRouter({
    history: createMemoryHistory(),
    routes: [
      { path: '/', name: 'events', component: Stub },
      { path: '/events/:id', name: 'event-detail', component: Stub },
      { path: '/reservations', name: 'reservations', component: Stub },
      { path: '/:pathMatch(.*)*', name: 'not-found', component: Stub },
    ],
  })
}

/** Monte un composant avec un routeur mémoire, puis laisse les promesses se résoudre si demandé. */
export async function mountWithRouter<C extends Component>(
  component: C,
  options: ComponentMountingOptions<C> = {},
  { flush = true, path = '/' }: { flush?: boolean; path?: string } = {},
) {
  const router = makeTestRouter()
  await router.push(path)
  await router.isReady()
  const wrapper = mount(component, { ...options, global: { plugins: [router] } } as ComponentMountingOptions<C>)
  if (flush) await flushPromises()
  return { wrapper, router }
}

/** Promesse contrôlable manuellement, pour observer un état « en cours ». */
export function deferred<T>() {
  let resolve!: (value: T) => void
  let reject!: (reason: unknown) => void
  const promise = new Promise<T>((res, rej) => {
    resolve = res
    reject = rej
  })
  return { promise, resolve, reject }
}
