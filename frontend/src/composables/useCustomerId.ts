import { ref, watch, type Ref } from 'vue'

export const CUSTOMER_ID_STORAGE_KEY = 'festival-rush.customerId'
export const DEFAULT_CUSTOMER_ID = 'alice'
export const CUSTOMER_ID_PATTERN = /^[a-z0-9][a-z0-9_-]{0,63}$/

export function isValidCustomerId(id: string): boolean {
  return CUSTOMER_ID_PATTERN.test(id)
}

function readStoredCustomerId(): string {
  try {
    const stored = globalThis.localStorage?.getItem(CUSTOMER_ID_STORAGE_KEY)
    if (stored && isValidCustomerId(stored)) return stored
  } catch {
    // localStorage indisponible (navigation privée, SSR…) : on garde la valeur par défaut
  }
  return DEFAULT_CUSTOMER_ID
}

let sharedCustomerId: Ref<string> | null = null

/**
 * Identifiant client actif, partagé par toute l'application et persisté dans localStorage.
 * Seules les valeurs valides sont persistées.
 */
export function useCustomerId(): { customerId: Ref<string>; setCustomerId: (id: string) => boolean } {
  if (!sharedCustomerId) {
    const customerId = ref(readStoredCustomerId())
    watch(customerId, (value) => {
      if (!isValidCustomerId(value)) return
      try {
        globalThis.localStorage?.setItem(CUSTOMER_ID_STORAGE_KEY, value)
      } catch {
        // ignore
      }
    })
    sharedCustomerId = customerId
  }

  const customerId = sharedCustomerId
  function setCustomerId(id: string): boolean {
    if (!isValidCustomerId(id)) return false
    customerId.value = id
    return true
  }
  return { customerId, setCustomerId }
}

/** Réinitialise l'état partagé (utile pour les tests). */
export function resetCustomerIdState(): void {
  sharedCustomerId = null
}
