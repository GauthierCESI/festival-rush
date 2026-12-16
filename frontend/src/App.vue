<script setup lang="ts">
import { RouterLink, RouterView } from 'vue-router'
import CustomerIdControl from './components/CustomerIdControl.vue'
</script>

<template>
  <a class="skip-link" href="#main-content">Aller au contenu principal</a>
  <header class="site-header">
    <div class="container site-header__inner">
      <RouterLink to="/" class="brand" aria-label="Festival Rush — accueil">
        <span class="brand__logo" aria-hidden="true">▲</span>
        <span>Festival Rush</span>
      </RouterLink>
      <nav aria-label="Navigation principale" class="site-nav">
        <ul>
          <li><RouterLink to="/" exact-active-class="is-active">Événements</RouterLink></li>
          <li><RouterLink to="/reservations" active-class="is-active">Mes réservations</RouterLink></li>
        </ul>
      </nav>
      <CustomerIdControl />
    </div>
  </header>
  <main id="main-content" class="container site-main" tabindex="-1">
    <RouterView />
  </main>
  <footer class="site-footer">
    <div class="container">Festival Rush — application de démonstration (TP tests &amp; qualité)</div>
  </footer>
</template>
