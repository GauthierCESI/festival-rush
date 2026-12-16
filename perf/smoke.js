// k6 smoke test — Festival Rush
// Local  : k6 run perf/smoke.js
// Docker : voir perf/README.md
import http from 'k6/http';
import { check, sleep } from 'k6';

const BASE_URL = __ENV.APP_URL || 'http://localhost:8080';

export const options = {
  vus: 2,
  duration: '15s',
  thresholds: {
    http_req_failed: ['rate<0.01'],
    http_req_duration: ['p(95)<500'],
    checks: ['rate>0.99'],
  },
};

export default function () {
  const health = http.get(`${BASE_URL}/api/health`);
  check(health, {
    'health: status 200': (r) => r.status === 200,
    'health: status ok': (r) => r.json('status') === 'ok',
  });

  const events = http.get(`${BASE_URL}/api/events`);
  check(events, {
    'events: status 200': (r) => r.status === 200,
    'events: tableau non vide': (r) => Array.isArray(r.json()) && r.json().length > 0,
  });

  sleep(1);
}
