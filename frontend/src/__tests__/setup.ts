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
