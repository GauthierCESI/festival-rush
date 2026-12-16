<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { describeError, listEvents } from '../api/client'
import type { EventItem } from '../api/types'
import StockBadge from '../components/StockBadge.vue'
import { formatEventDate, formatPriceCents } from '../utils/format'

const events = ref<EventItem[]>([])
const loading = ref(true)
const errorMessage = ref('')

async function load(): Promise<void> {
  loading.value = true
  errorMessage.value = ''
  try {
    events.value = await listEvents()
  } catch (error) {
    errorMessage.value = describeError(error)
  } finally {
    loading.value = false
  }
}

onMounted(load)
</script>

<template>
  <section aria-labelledby="events-title">
    <h1 id="events-title">Événements</h1>
    <p class="lead">Choisissez un concert et réservez jusqu'à 5 billets.</p>

    <p v-if="loading" class="status" role="status" aria-live="polite">Chargement des événements…</p>

    <div v-else-if="errorMessage" class="alert alert--error" role="alert">
      <p>Impossible de charger les événements : {{ errorMessage }}</p>
      <button type="button" class="btn btn--small" @click="load">Réessayer</button>
    </div>

    <p v-else-if="events.length === 0" class="status" role="status">Aucun événement pour le moment.</p>

    <ul v-else class="grid" aria-label="Liste des événements">
      <li v-for="event in events" :key="event.id" class="card" data-testid="event-card">
        <article :aria-labelledby="`event-${event.id}-title`">
          <header class="card__header">
            <h2 :id="`event-${event.id}-title`" class="card__title">{{ event.name }}</h2>
            <StockBadge :available-stock="event.availableStock" />
          </header>
          <dl class="card__meta">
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
          <RouterLink
            :to="{ name: 'event-detail', params: { id: event.id } }"
            class="btn card__cta"
            :aria-label="`${event.availableStock === 0 ? 'Voir' : 'Voir et réserver'} : ${event.name}`"
          >
            {{ event.availableStock === 0 ? 'Voir le détail' : 'Voir et réserver' }}
          </RouterLink>
        </article>
      </li>
    </ul>
  </section>
</template>
