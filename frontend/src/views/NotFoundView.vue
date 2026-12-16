<script setup lang="ts">
import { RouterLink } from 'vue-router'
</script>

<template>
  <section aria-labelledby="nf-title">
    <h1 id="nf-title">Page introuvable</h1>
    <p>La page demandée n'existe pas.</p>
    <RouterLink to="/" class="btn">Retour aux événements</RouterLink>
  </section>
</template>
