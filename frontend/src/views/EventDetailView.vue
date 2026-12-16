<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { createReservation, describeError, getEvent } from '../api/client'
import type { CreateReservationRequest, EventItem, PaymentOutcome, Reservation } from '../api/types'
import StockBadge from '../components/StockBadge.vue'
import { useCustomerId } from '../composables/useCustomerId'
import { formatEventDate, formatPriceCents } from '../utils/format'

const props = defineProps<{ id: string }>()

const MIN_QUANTITY = 1
const MAX_QUANTITY = 5

const { customerId } = useCustomerId()

const event = ref<EventItem | null>(null)
const loading = ref(true)
const loadError = ref('')

const quantity = ref<number>(1)
const promoCode = ref('')
const paymentOutcome = ref<PaymentOutcome>('accepted')
const submitting = ref(false)
const submitError = ref('')
const confirmation = ref<Reservation | null>(null)

async function load(): Promise<void> {
  loading.value = true
  loadError.value = ''
  try {
    event.value = await getEvent(props.id)
  } catch (error) {
    event.value = null
    loadError.value = describeError(error)
  } finally {
    loading.value = false
  }
}

watch(() => props.id, load, { immediate: true })

const soldOut = computed(() => event.value !== null && event.value.availableStock === 0)
const quantityValid = computed(
  () =>
    Number.isInteger(quantity.value) &&
    quantity.value >= MIN_QUANTITY &&
    quantity.value <= MAX_QUANTITY,
)
const estimatedSubtotal = computed(() =>
  event.value && quantityValid.value ? event.value.unitPriceCents * quantity.value : null,
)
const formDisabled = computed(() => soldOut.value || submitting.value)

async function submit(): Promise<void> {
  if (!event.value || formDisabled.value || !quantityValid.value) return
  submitting.value = true
  submitError.value = ''
  confirmation.value = null

  const payload: CreateReservationRequest = {
    eventId: event.value.id,
    customerId: customerId.value,
    quantity: quantity.value,
    paymentOutcome: paymentOutcome.value,
  }
  const code = promoCode.value.trim()
  if (code) payload.promoCode = code

  try {
    confirmation.value = await createReservation(payload)
    // Rafraîchit le stock affiché après une réservation réussie
    try {
      event.value = await getEvent(props.id)
    } catch {
      // le stock sera rafraîchi au prochain chargement
    }
  } catch (error) {
    submitError.value = describeError(error)
  } finally {
    submitting.value = false
  }
}
</script>

<template>
  <section aria-labelledby="event-title">
    <p><RouterLink to="/" class="back-link">← Retour aux événements</RouterLink></p>

    <p v-if="loading" class="status" role="status" aria-live="polite">Chargement de l'événement…</p>

    <template v-else-if="loadError">
      <h1 id="event-title">Événement indisponible</h1>
      <div class="alert alert--error" role="alert">
        <p>{{ loadError }}</p>
        <button type="button" class="btn btn--small" @click="load">Réessayer</button>
      </div>
    </template>

    <template v-else-if="event">
      <header class="detail__header">
        <h1 id="event-title">{{ event.name }}</h1>
        <StockBadge :available-stock="event.availableStock" />
      </header>

      <div class="detail">
        <dl class="panel detail__info">
          <div>
            <dt>Date</dt>
            <dd><time :datetime="event.startsAt">{{ formatEventDate(event.startsAt) }}</time></dd>
          </div>
          <div>
            <dt>Prix unitaire</dt>
            <dd>{{ formatPriceCents(event.unitPriceCents) }}</dd>
          </div>
          <div>
            <dt>Places restantes</dt>
            <dd data-testid="event-stock">{{ event.availableStock }} / {{ event.capacity }}</dd>
          </div>
        </dl>

        <form class="panel booking" aria-labelledby="booking-title" novalidate @submit.prevent="submit">
          <h2 id="booking-title">Réserver</h2>
          <p class="hint">Réservation au nom de <strong>{{ customerId }}</strong>.</p>

          <p v-if="soldOut" class="alert alert--warning" role="status">
            Cet événement est complet : la réservation est impossible.
          </p>

          <fieldset :disabled="formDisabled" class="booking__fields">
            <legend class="visually-hidden">Détails de la réservation</legend>

            <div class="field">
              <label for="quantity">Nombre de billets (1 à 5)</label>
              <input
                id="quantity"
                v-model.number="quantity"
                class="input"
                type="number"
                inputmode="numeric"
                :min="MIN_QUANTITY"
                :max="MAX_QUANTITY"
                step="1"
                required
                :aria-invalid="!quantityValid"
                aria-describedby="quantity-error"
              />
              <p id="quantity-error" class="field__error" aria-live="polite">
                <template v-if="!quantityValid">La quantité doit être un entier entre 1 et 5.</template>
              </p>
            </div>

            <div class="field">
              <label for="promo-code">Code promo <span class="optional">(facultatif)</span></label>
              <input
                id="promo-code"
                v-model="promoCode"
                class="input"
                type="text"
                autocomplete="off"
                spellcheck="false"
                maxlength="32"
              />
            </div>

            <fieldset class="field">
              <legend>Simulation du paiement</legend>
              <div class="radio-group">
                <label class="radio">
                  <input v-model="paymentOutcome" type="radio" name="payment" value="accepted" />
                  Paiement accepté
                </label>
                <label class="radio">
                  <input v-model="paymentOutcome" type="radio" name="payment" value="declined" />
                  Paiement refusé
                </label>
              </div>
            </fieldset>

            <div class="estimate" aria-live="polite">
              <p>
                Sous-total estimé :
                <strong data-testid="estimated-subtotal">{{
                  estimatedSubtotal === null ? '—' : formatPriceCents(estimatedSubtotal)
                }}</strong>
              </p>
              <p class="hint">
                Indicatif, hors remise : le montant final (code promo inclus) est calculé par le serveur.
              </p>
            </div>

            <button type="submit" class="btn btn--primary" :disabled="formDisabled || !quantityValid">
              {{ submitting ? 'Réservation en cours…' : 'Réserver' }}
            </button>
          </fieldset>
        </form>
      </div>

      <div aria-live="polite" class="feedback">
        <div v-if="confirmation" class="alert alert--success" data-testid="confirmation">
          <h2 class="alert__title">Réservation confirmée</h2>
          <p>
            Référence : <code>{{ confirmation.id }}</code><br />
            {{ confirmation.quantity }} billet(s) — total payé :
            <strong>{{ formatPriceCents(confirmation.totalCents) }}</strong>
            <template v-if="confirmation.discountCents > 0">
              (remise de {{ formatPriceCents(confirmation.discountCents) }})
            </template>
          </p>
          <RouterLink to="/reservations">Voir mes réservations</RouterLink>
        </div>
      </div>
      <div v-if="submitError" class="alert alert--error" role="alert" data-testid="submit-error">
        <p>La réservation a échoué : {{ submitError }}</p>
      </div>
    </template>
  </section>
</template>
