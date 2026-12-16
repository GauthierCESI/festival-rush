<script setup lang="ts">
import type { EventItem } from '../api/types'
import { formatEventDate, formatPriceCents } from '../utils/format'

defineProps<{ event: EventItem }>()
</script>

<template>
  <dl>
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
</template>
