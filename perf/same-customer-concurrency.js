// k6 — Expérience 2b : demandes SIMULTANÉES d'un MÊME client (RG01 + RG10).
// 100 VUs envoient en même temps 1 billet pour le même customerId sur summer-festival (stock 500) :
// exactement 5 doivent être confirmées, toutes les autres refusées en 409 CUSTOMER_LIMIT_EXCEEDED.
// Pré-requis : db:reset. Lancer : k6 run perf/same-customer-concurrency.js
import http from 'k6/http';
import { check } from 'k6';
import { Counter, Rate } from 'k6/metrics';

const BASE_URL = __ENV.APP_URL || 'http://localhost:8080';
const EVENT_ID = __ENV.EVENT_ID || 'summer-festival';
const REQUESTS = Number(__ENV.REQUESTS || 100);
const CUSTOMER_LIMIT = 5;

http.setResponseCallback(http.expectedStatuses(200, 201, 409));

const confirmed = new Counter('reservations_confirmed');
const limitRejections = new Counter('business_rejections_customer_limit');
const unexpected = new Rate('unexpected_errors');

export const options = {
  scenarios: {
    burst: { executor: 'per-vu-iterations', vus: REQUESTS, iterations: 1, maxDuration: '1m' },
  },
  thresholds: {
    unexpected_errors: ['rate==0'],
    reservations_confirmed: [`count==${CUSTOMER_LIMIT}`],
    http_req_failed: ['rate<0.01'],
  },
};

export function setup() {
  return { customerId: `k6-same-${Date.now().toString(36)}` };
}

export default function (data) {
  const res = http.post(
    `${BASE_URL}/api/reservations`,
    JSON.stringify({ eventId: EVENT_ID, customerId: data.customerId, quantity: 1, paymentOutcome: 'accepted' }),
    { headers: { 'Content-Type': 'application/json' }, tags: { name: 'create_reservation' } },
  );
  const code = res.status === 409 ? res.json('error.code') : undefined;
  const ok201 = res.status === 201;
  const limit = code === 'CUSTOMER_LIMIT_EXCEEDED';
  if (ok201) confirmed.add(1);
  if (limit) limitRejections.add(1);
  unexpected.add(!ok201 && !limit);
  check(res, { '201 ou 409 CUSTOMER_LIMIT_EXCEEDED': () => ok201 || limit });
}

export function teardown(data) {
  const res = http.get(`${BASE_URL}/api/reservations?customerId=${data.customerId}`);
  const tickets = res.json().filter((r) => r.status === 'CONFIRMED').reduce((s, r) => s + r.quantity, 0);
  console.log(`Client ${data.customerId} : ${tickets} billets confirmés (limite ${CUSTOMER_LIMIT})`);
  check(res, { 'invariant : ≤ 5 billets confirmés pour le client': () => tickets <= CUSTOMER_LIMIT });
}
