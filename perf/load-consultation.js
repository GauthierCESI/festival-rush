// k6 — Expérience 1 : charge de CONSULTATION (Mission 10).
// Montée progressive jusqu'à 100 utilisateurs virtuels qui parcourent la liste puis le détail des événements.
// Objectif pédagogique : p(95) < 500 ms et < 1 % d'erreurs techniques à 100 VUs.
// Lancer : npm run test:perf:load   (ou k6 run perf/load-consultation.js)
import http from 'k6/http';
import { check, sleep } from 'k6';

const BASE_URL = __ENV.APP_URL || 'http://localhost:8080';
// Temps de réflexion entre deux pages (secondes) ; THINK=0 transforme le test en stress « boucle fermée ».
const THINK = Number(__ENV.THINK ?? 1);
const PEAK = Number(__ENV.PEAK_VUS || 100);
const EVENT_IDS = ['summer-festival', 'rush-festival', 'sold-out', 'last-minute', 'boundary-48h'];

export const options = {
  scenarios: {
    consultation: {
      executor: 'ramping-vus',
      startVUs: 0,
      stages: [
        { duration: '20s', target: Math.round(PEAK * 0.2) },
        { duration: '20s', target: Math.round(PEAK * 0.5) },
        { duration: '20s', target: PEAK },
        { duration: '60s', target: PEAK }, // palier de référence
        { duration: '10s', target: 0 },
      ],
      gracefulRampDown: '5s',
    },
  },
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<500'],
    'http_req_duration{name:list_events}': ['p(95)<500'],
    'http_req_duration{name:event_detail}': ['p(95)<500'],
    checks: ['rate>0.99'],
  },
  summaryTrendStats: ['avg', 'med', 'p(90)', 'p(95)', 'p(99)', 'max'],
};

export default function () {
  const list = http.get(`${BASE_URL}/api/events`, { tags: { name: 'list_events' } });
  check(list, {
    'liste : 200': (r) => r.status === 200,
    'liste : 5 événements': (r) => Array.isArray(r.json()) && r.json().length === 5,
  });
  sleep(THINK);

  const id = EVENT_IDS[Math.floor(Math.random() * EVENT_IDS.length)];
  const detail = http.get(`${BASE_URL}/api/events/${id}`, { tags: { name: 'event_detail' } });
  check(detail, {
    'détail : 200': (r) => r.status === 200,
    'détail : stock cohérent': (r) => r.json('availableStock') >= 0 && r.json('availableStock') <= r.json('capacity'),
  });
  sleep(THINK);
}
