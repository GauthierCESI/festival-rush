<script setup lang="ts">
import { computed, ref, watch } from 'vue'
import { isValidCustomerId, useCustomerId } from '../composables/useCustomerId'

const PRESETS = ['alice', 'bob', 'charlie'] as const

const { customerId, setCustomerId } = useCustomerId()
const draft = ref(customerId.value)
const feedback = ref('')

watch(customerId, (value) => {
  draft.value = value
})

const draftValid = computed(() => isValidCustomerId(draft.value.trim()))

function apply(id: string): void {
  const value = id.trim()
  if (setCustomerId(value)) {
    draft.value = value
    feedback.value = `Client actif : ${value}`
  } else {
    feedback.value = ''
  }
}
</script>

<template>
  <form class="customer" aria-label="Client actif" novalidate @submit.prevent="apply(draft)">
    <label for="customer-id" class="customer__label">Client</label>
    <div class="customer__row">
      <input
        id="customer-id"
        v-model="draft"
        class="input customer__input"
        type="text"
        autocomplete="off"
        spellcheck="false"
        maxlength="64"
        :aria-invalid="!draftValid"
        aria-describedby="customer-id-help customer-id-error"
        @blur="draftValid && apply(draft)"
      />
      <button type="submit" class="btn btn--small" :disabled="!draftValid">OK</button>
    </div>
    <p id="customer-id-help" class="visually-hidden">
      Minuscules, chiffres, tiret ou souligné ; 64 caractères maximum ; commence par une lettre ou un chiffre.
    </p>
    <div class="customer__presets" role="group" aria-label="Clients prédéfinis">
      <button
        v-for="preset in PRESETS"
        :key="preset"
        type="button"
        class="chip"
        :aria-pressed="customerId === preset"
        @click="apply(preset)"
      >
        {{ preset }}
      </button>
    </div>
    <p id="customer-id-error" class="customer__error" aria-live="polite">
      <template v-if="!draftValid">Identifiant invalide (a-z, 0-9, « - », « _ »).</template>
    </p>
    <p class="visually-hidden" role="status">{{ feedback }}</p>
  </form>
</template>
