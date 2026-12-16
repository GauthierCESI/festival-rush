<script setup lang="ts">
defineProps<{ availableStock: number }>()
</script>

<template>
  <span v-if="availableStock === 0" class="badge badge--danger" data-testid="stock-badge">Complet</span>
  <span v-else class="badge badge--success" data-testid="stock-badge">Disponible</span>
</template>
