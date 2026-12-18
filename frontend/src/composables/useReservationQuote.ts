import { computed, onScopeDispose, ref, watch, type Ref } from 'vue'
import { ApiClientError, quoteReservation } from '../api/client'
import type { QuoteRequest, ReservationQuote } from '../api/types'

/** Délai de regroupement des frappes avant de demander un devis au serveur. */
export const QUOTE_DEBOUNCE_MS = 300

/**
 * Devis serveur (F02) : le total à payer, remise incluse, est connu avant confirmation.
 * Le serveur reste seul responsable du prix enregistré : il le recalcule à la réservation.
 * `request` vaut `null` tant que la saisie est invalide (aucun appel inutile).
 */
export function useReservationQuote(request: Ref<QuoteRequest | null>) {
  const quote = ref<ReservationQuote | null>(null)
  const pending = ref(false)
  const promoRejected = ref(false)
  let timer: ReturnType<typeof setTimeout> | undefined
  let token = 0

  async function fetchQuote(payload: QuoteRequest, current: number): Promise<void> {
    try {
      const result = await quoteReservation(payload)
      if (current === token) quote.value = result
    } catch (error) {
      if (current !== token) return
      // Seul un refus métier du code bloque la saisie ; une panne technique est ignorée.
      promoRejected.value = error instanceof ApiClientError && error.code === 'INVALID_PROMO_CODE'
    } finally {
      if (current === token) pending.value = false
    }
  }

  // On compare la saisie sérialisée : un nouvel objet identique (ex. stock relu) ne relance pas de devis.
  watch(
    () => JSON.stringify(request.value),
    () => {
      const payload = request.value
      clearTimeout(timer)
      const current = ++token
      quote.value = null
      promoRejected.value = false
      pending.value = payload !== null
      if (payload === null) return
      timer = setTimeout(() => void fetchQuote(payload, current), QUOTE_DEBOUNCE_MS)
    },
    { immediate: true },
  )

  onScopeDispose(() => clearTimeout(timer))

  return { quote, pending: computed(() => pending.value), promoRejected: computed(() => promoRejected.value) }
}
