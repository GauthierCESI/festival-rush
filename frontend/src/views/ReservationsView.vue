<script setup lang="ts">
import { nextTick, onMounted, ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { cancelReservation, describeError, listEvents, listReservations } from '../api/client'
import type { EventItem, Reservation } from '../api/types'
import { useCustomerId } from '../composables/useCustomerId'
import { formatEventDate, formatPriceCents } from '../utils/format'

const { customerId } = useCustomerId()

const reservations = ref<Reservation[]>([])
const loading = ref(true)
const errorMessage = ref('')
const cancellingId = ref<string | null>(null)
const confirmingId = ref<string | null>(null)
const eventsById = ref<ReadonlyMap<string, EventItem>>(new Map())

/** Noms et dates des événements : simple confort d'affichage, un échec n'empêche rien. */
onMounted(async () => {
  try {
    eventsById.value = new Map((await listEvents()).map((event) => [event.id, event]))
  } catch {
    // repli silencieux sur l'identifiant de l'événement
  }
})

function eventName(reservation: Reservation): string {
  return eventsById.value.get(reservation.eventId)?.name ?? reservation.eventId
}

function eventDate(reservation: Reservation): string | null {
  const event = eventsById.value.get(reservation.eventId)
  return event ? formatEventDate(event.startsAt) : null
}

/** Annulation irréversible : on demande une confirmation explicite, focus sur le bouton de confirmation. */
async function askCancel(reservation: Reservation): Promise<void> {
  confirmingId.value = reservation.id
  await nextTick()
  document.getElementById(`confirm-${reservation.id}`)?.focus()
}

function keepReservation(): void {
  confirmingId.value = null
}
const feedback = ref('')
const actionError = ref('')

let loadToken = 0

async function load(): Promise<void> {
  const token = ++loadToken
  loading.value = true
  errorMessage.value = ''
  try {
    const result = await listReservations(customerId.value)
    if (token === loadToken) reservations.value = result
  } catch (error) {
    if (token !== loadToken) return
    reservations.value = []
    errorMessage.value = describeError(error)
  } finally {
    // Une réponse obsolète (client changé entre-temps) ne doit pas écraser la plus récente.
    if (token === loadToken) loading.value = false
  }
}

watch(customerId, () => {
  feedback.value = ''
  actionError.value = ''
  void load()
}, { immediate: true })

async function cancel(reservation: Reservation): Promise<void> {
  if (cancellingId.value) return
  cancellingId.value = reservation.id
  confirmingId.value = null
  feedback.value = ''
  actionError.value = ''
  try {
    const updated = await cancelReservation(reservation.id, customerId.value)
    reservations.value = reservations.value.map((r) => (r.id === updated.id ? updated : r))
    feedback.value = `Réservation ${reservation.id} annulée.`
  } catch (error) {
    actionError.value = describeError(error)
  } finally {
    cancellingId.value = null
  }
}
</script>

<template>
  <section aria-labelledby="reservations-title">
    <h1 id="reservations-title">Mes réservations</h1>
    <p class="lead">Réservations du client <strong>{{ customerId }}</strong>.</p>

    <div role="status" aria-live="polite">
      <p v-if="feedback" class="alert alert--success" data-testid="cancel-feedback">{{ feedback }}</p>
    </div>
    <div v-if="actionError" class="alert alert--error" role="alert" data-testid="cancel-error">
      <p>L'annulation a échoué : {{ actionError }}</p>
    </div>

    <p v-if="loading" class="status" role="status" aria-live="polite">Chargement des réservations…</p>

    <div v-else-if="errorMessage" class="alert alert--error" role="alert">
      <p>Impossible de charger les réservations : {{ errorMessage }}</p>
      <button type="button" class="btn btn--small" @click="load">Réessayer</button>
    </div>

    <div v-else-if="reservations.length === 0" class="empty" role="status">
      <p>Aucune réservation pour ce client.</p>
      <RouterLink to="/" class="btn">Découvrir les événements</RouterLink>
    </div>

    <ul v-else class="reservation-list" aria-label="Liste des réservations">
      <li
        v-for="reservation in reservations"
        :key="reservation.id"
        class="card reservation"
        data-testid="reservation-item"
      >
        <article :aria-labelledby="`res-${reservation.id}-title`">
          <header class="card__header">
            <h2 :id="`res-${reservation.id}-title`" class="card__title">
              {{ eventName(reservation) }}
            </h2>
            <span
              data-testid="reservation-status"
              class="badge"
              :class="reservation.status === 'CONFIRMED' ? 'badge--success' : 'badge--muted'"
            >
              {{ reservation.status === 'CONFIRMED' ? 'Confirmée' : 'Annulée' }}
            </span>
          </header>
          <dl class="card__meta">
            <div v-if="eventDate(reservation)">
              <dt>Date</dt>
              <dd>{{ eventDate(reservation) }}</dd>
            </div>
            <div>
              <dt>Référence</dt>
              <dd><code>{{ reservation.id }}</code></dd>
            </div>
            <div><dt>Quantité</dt><dd>{{ reservation.quantity }}</dd></div>
            <div><dt>Prix unitaire</dt><dd>{{ formatPriceCents(reservation.unitPriceCents) }}</dd></div>
            <div><dt>Sous-total</dt><dd>{{ formatPriceCents(reservation.subtotalCents) }}</dd></div>
            <div><dt>Remise</dt><dd>{{ formatPriceCents(reservation.discountCents) }}</dd></div>
            <div><dt>Code promo</dt><dd>{{ reservation.promoCode ?? 'Aucun' }}</dd></div>
            <div><dt>Total</dt><dd><strong data-testid="reservation-total">{{ formatPriceCents(reservation.totalCents) }}</strong></dd></div>
          </dl>
          <RouterLink :to="{ name: 'event-detail', params: { id: reservation.eventId } }">
            Voir l’événement<span class="visually-hidden"> {{ eventName(reservation) }}</span>
          </RouterLink>
          <div
            v-if="confirmingId === reservation.id || cancellingId === reservation.id"
            class="confirm"
            role="group"
            :aria-label="`Confirmer l’annulation de la réservation ${reservation.id}`"
          >
            <p>Annuler cette réservation ? Les places seront restituées ; cette action est définitive.</p>
            <div class="confirm__actions">
              <button
                :id="`confirm-${reservation.id}`"
                type="button"
                class="btn btn--danger"
                data-testid="confirm-cancel"
                :disabled="cancellingId !== null"
                @click="cancel(reservation)"
              >
                {{ cancellingId === reservation.id ? 'Annulation…' : 'Confirmer l’annulation' }}
              </button>
              <button
                type="button"
                class="btn"
                data-testid="keep-reservation"
                :disabled="cancellingId !== null"
                @click="keepReservation"
              >
                Garder la réservation
              </button>
            </div>
          </div>
          <button
            v-else-if="reservation.status === 'CONFIRMED'"
            type="button"
            class="btn btn--danger"
            data-testid="cancel-button"
            :disabled="cancellingId !== null"
            :aria-label="`Annuler la réservation ${reservation.id}`"
            @click="askCancel(reservation)"
          >
            Annuler
          </button>
        </article>
      </li>
    </ul>
  </section>
</template>
