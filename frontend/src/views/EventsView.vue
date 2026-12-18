<script setup lang="ts">
import { onMounted, ref } from 'vue'
import { RouterLink } from 'vue-router'
import { describeError, listEvents } from '../api/client'
import type { EventItem } from '../api/types'
import EventMeta from '../components/EventMeta.vue'
import StockBadge from '../components/StockBadge.vue'

const events = ref<EventItem[]>([])

/** Texte visible du lien ; repris au début du nom accessible (WCAG 2.5.3 « Label in Name »). */
function ctaLabel(event: EventItem): string {
  return event.availableStock === 0 ? 'Voir le détail' : 'Voir et réserver'
}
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
          <EventMeta :event="event" class="card__meta" />
          <RouterLink
            :to="{ name: 'event-detail', params: { id: event.id } }"
            class="btn card__cta"
            :aria-label="`${ctaLabel(event)} : ${event.name}`"
          >
            {{ ctaLabel(event) }}
          </RouterLink>
        </article>
      </li>
    </ul>
  </section>
</template>
