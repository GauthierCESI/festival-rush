/**
 * Node >= 22 expose un `localStorage` global expérimental (non initialisé sans --localstorage-file)
 * qui masque celui de jsdom. On réinstalle les stockages Web de jsdom pour des tests fiables.
 */
declare const jsdom: { window: Window } | undefined

if (typeof jsdom !== 'undefined') {
  for (const key of ['localStorage', 'sessionStorage'] as const) {
    Object.defineProperty(globalThis, key, {
      configurable: true,
      enumerable: true,
      get: () => jsdom!.window[key],
    })
  }
}

/**
 * Isolation entre tests : chaque composant monté est démonté après le test. Sans cela, un composant
 * resté monté gardait un minuteur de devis (300 ms) actif qui appelait le mock `quoteReservation`
 * pendant le test suivant (échec instable observé en CI sous Node 22).
 */
import { enableAutoUnmount } from '@vue/test-utils'
import { afterEach } from 'vitest'

enableAutoUnmount(afterEach)
