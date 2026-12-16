// k6 — Rush concurrent sur `rush-festival` (10 places) — Festival Rush
// Objectif (§6.4, RG02) : sous forte concurrence, jamais de survente ni de stock négatif,
// et séparation stricte entre refus métier attendus (409 INSUFFICIENT_STOCK) et erreurs techniques.
//
// Pré-requis : base fraîche (`docker compose exec -T backend npm run db:reset`).
// Local  : k6 run perf/rush-concurrency.js
// Docker : voir perf/README.md
import http from 'k6/http';
import { check } from 'k6';
import { Counter, Rate } from 'k6/metrics';

const BASE_URL = __ENV.APP_URL || 'http://localhost:8080';
const EVENT_ID = __ENV.EVENT_ID || 'rush-festival';
const VUS = Number(__ENV.VUS || 50);
const ITERATIONS = Number(__ENV.ITERATIONS || 200);
// Capacité de rush-festival après db:reset : aucune survente tolérée au-delà.
const MAX_TICKETS = Number(__ENV.MAX_TICKETS || 10);

// 200 (setup/teardown), 201 (réservation confirmée) et 409 (refus métier stock) sont attendus :
// ils ne comptent pas dans http_req_failed.
http.setResponseCallback(http.expectedStatuses(200, 201, 409));

const reservationsConfirmed = new Counter('reservations_confirmed');
const ticketsSold = new Counter('tickets_sold');
const businessRejections = new Counter('business_rejections_insufficient_stock');
const unexpectedErrors = new Rate('unexpected_errors');
const unexpectedErrorCount = new Counter('unexpected_errors_count');

export const options = {
  scenarios: {
    rush: {
      executor: 'shared-iterations',
      vus: VUS,
      iterations: ITERATIONS,
      maxDuration: '1m',
    },
  },
  thresholds: {
    unexpected_errors: ['rate<0.01'],
    http_req_failed: ['rate<0.01'],
    'http_req_duration{name:create_reservation}': ['p(95)<500'],
    http_req_duration: ['p(95)<500'],
    checks: ['rate>0.99'],
    tickets_sold: [`count<=${MAX_TICKETS}`],
  },
};

function errorCode(res) {
  try {
    return res.json('error.code');
  } catch (_) {
    return undefined;
  }
}

export function setup() {
  const res = http.get(`${BASE_URL}/api/events/${EVENT_ID}`);
  if (res.status !== 200) {
    throw new Error(`Événement ${EVENT_ID} introuvable (HTTP ${res.status}) — application démarrée ?`);
  }
  const initialStock = res.json('availableStock');
  if (initialStock !== res.json('capacity')) {
    console.warn(`Stock initial ${initialStock} ≠ capacité : lancer db:reset avant le test pour un résultat comparable.`);
  }
  return { initialStock, runId: Date.now().toString(36) };
}

export default function (data) {
  // customerId unique par VU et itération : la limite RG01 (5 billets/client) n'interfère pas.
  const customerId = `k6user_${data.runId}_${__VU}_${__ITER}`;
  const payload = JSON.stringify({
    eventId: EVENT_ID,
    customerId,
    quantity: 1,
    paymentOutcome: 'accepted',
  });

  const res = http.post(`${BASE_URL}/api/reservations`, payload, {
    headers: { 'Content-Type': 'application/json', Accept: 'application/json' },
    tags: { name: 'create_reservation' },
  });

  const isConfirmed = res.status === 201 && res.json('status') === 'CONFIRMED';
  const isStockRejection = res.status === 409 && errorCode(res) === 'INSUFFICIENT_STOCK';
  const isUnexpected = !isConfirmed && !isStockRejection;

  if (isConfirmed) {
    reservationsConfirmed.add(1);
    ticketsSold.add(res.json('quantity'));
  } else if (isStockRejection) {
    businessRejections.add(1);
  } else {
    unexpectedErrorCount.add(1, { status: String(res.status), code: String(errorCode(res)) });
    console.error(`Réponse inattendue : HTTP ${res.status} ${res.body}`);
  }
  unexpectedErrors.add(isUnexpected);

  check(res, {
    'réponse attendue (201 ou 409 INSUFFICIENT_STOCK)': () => !isUnexpected,
    'aucune erreur 5xx': (r) => r.status < 500,
  });
}

export function teardown(data) {
  const res = http.get(`${BASE_URL}/api/events/${EVENT_ID}`);
  const finalStock = res.json('availableStock');
  console.log(`Stock ${EVENT_ID} : initial=${data.initialStock}, final=${finalStock}`);
  check(res, {
    'invariant : stock final jamais négatif': () => finalStock >= 0,
    'invariant : stock final ≤ stock initial': () => finalStock <= data.initialStock,
    // Plus de tentatives que de places : le rush doit épuiser exactement le stock.
    'invariant : stock épuisé après le rush': () => ITERATIONS < data.initialStock || finalStock === 0,
  });
}
