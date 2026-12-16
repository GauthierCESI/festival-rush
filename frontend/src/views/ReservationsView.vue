<script setup lang="ts">
import { ref, watch } from 'vue'
import { RouterLink } from 'vue-router'
import { cancelReservation, describeError, listReservations } from '../api/client'
import type { Reservation } from '../api/types'
import { useCustomerId } from '../composables/useCustomerId'
import { formatPriceCents } from '../utils/format'

const { customerId } = useCustomerId()

const reservations = ref<Reservation[]>([])
const loading = ref(true)
const errorMessage = ref('')
const cancellingId = ref<string | null>(null)
const feedback = ref('')
const actionError = ref('')

async function load(): Promise<void> {
  loading.value = true
  errorMessage.value = ''
  try {
    reservations.value = await listReservations(customerId.value)
  } catch (error) {
    reservations.value = []
    errorMessage.value = describeError(error)
  } finally {
    loading.value = false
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

    <p class="visually-hidden" role="status">{{ feedback }}</p>
    <div v-if="feedback" class="alert alert--success" aria-hidden="true">{{ feedback }}</div>
    <div v-if="actionError" class="alert alert--error" role="alert">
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
              Réservation <code>{{ reservation.id }}</code>
            </h2>
            <span
              class="badge"
              :class="reservation.status === 'CONFIRMED' ? 'badge--success' : 'badge--muted'"
            >
              {{ reservation.status === 'CONFIRMED' ? 'Confirmée' : 'Annulée' }}
            </span>
          </header>
          <dl class="card__meta">
            <div>
              <dt>Événement</dt>
              <dd>
                <RouterLink :to="{ name: 'event-detail', params: { id: reservation.eventId } }">
                  {{ reservation.eventId }}
                </RouterLink>
              </dd>
            </div>
            <div><dt>Quantité</dt><dd>{{ reservation.quantity }}</dd></div>
            <div><dt>Prix unitaire</dt><dd>{{ formatPriceCents(reservation.unitPriceCents) }}</dd></div>
            <div><dt>Sous-total</dt><dd>{{ formatPriceCents(reservation.subtotalCents) }}</dd></div>
            <div><dt>Remise</dt><dd>{{ formatPriceCents(reservation.discountCents) }}</dd></div>
            <div><dt>Total</dt><dd><strong>{{ formatPriceCents(reservation.totalCents) }}</strong></dd></div>
            <div><dt>Code promo</dt><dd>{{ reservation.promoCode ?? 'Aucun' }}</dd></div>
          </dl>
          <button
            v-if="reservation.status === 'CONFIRMED'"
            type="button"
            class="btn btn--danger"
            :disabled="cancellingId !== null"
            :aria-label="`Annuler la réservation ${reservation.id}`"
            @click="cancel(reservation)"
          >
            {{ cancellingId === reservation.id ? 'Annulation…' : 'Annuler' }}
          </button>
        </article>
      </li>
    </ul>
  </section>
</template>
