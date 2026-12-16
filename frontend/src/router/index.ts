import { createRouter, createWebHistory, type RouteRecordRaw } from 'vue-router'
import EventsView from '../views/EventsView.vue'

export const routes: RouteRecordRaw[] = [
  { path: '/', name: 'events', component: EventsView, meta: { title: 'Événements' } },
  {
    path: '/events/:id',
    name: 'event-detail',
    component: () => import('../views/EventDetailView.vue'),
    props: true,
    meta: { title: "Détail de l'événement" },
  },
  {
    path: '/reservations',
    name: 'reservations',
    component: () => import('../views/ReservationsView.vue'),
    meta: { title: 'Mes réservations' },
  },
  {
    path: '/:pathMatch(.*)*',
    name: 'not-found',
    component: () => import('../views/NotFoundView.vue'),
    meta: { title: 'Page introuvable' },
  },
]

export const router = createRouter({
  history: createWebHistory(),
  routes,
  scrollBehavior: () => ({ top: 0 }),
})

router.afterEach((to) => {
  const title = typeof to.meta.title === 'string' ? to.meta.title : ''
  document.title = title ? `${title} · Festival Rush` : 'Festival Rush'
})
