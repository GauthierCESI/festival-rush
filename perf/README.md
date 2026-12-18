# Tests de performance (k6)

Pré-requis : l'application tourne et la base est fraîche :

```bash
docker compose up --build -d
docker compose exec -T backend npm run db:reset
```

| Script | Rôle |
|---|---|
| `perf/smoke.js` | Fumée en lecture : `GET /api/health` et `GET /api/events` (2 VUs, 15 s). |
| `perf/load-consultation.js` | **Mission 10 — expérience 1** : montée 0 → 100 VUs (liste + détail, 1 s de réflexion) ; `THINK=0` pour la variante stress. |
| `perf/same-customer-concurrency.js` | **Mission 10 — expérience 2b** : 100 demandes simultanées d'un même client → exactement 5 × 201, 95 × 409 `CUSTOMER_LIMIT_EXCEEDED`. |
| `perf/check-invariants.sql` | Contrôle SQL des invariants §5.3 après un tir. |
| `perf/rush-concurrency.js` | Rush concurrent sur `POST /api/reservations` pour `rush-festival` (10 places) : 50 VUs, 200 tentatives d'1 billet, `customerId` unique par VU/itération (`k6user_<run>_<VU>_<ITER>`). |

## k6 installé localement

```bash
k6 run perf/smoke.js
k6 run perf/rush-concurrency.js

# Variables optionnelles
APP_URL=http://localhost:8080 VUS=100 ITERATIONS=500 k6 run perf/rush-concurrency.js
```

Lancer `db:reset` **avant chaque** exécution de `rush-concurrency.js` : une fois les 10 places vendues,
toutes les tentatives suivantes sont des refus 409 et l'invariant « stock épuisé » ne prouve plus rien.

## Via Docker (`grafana/k6`)

```bash
# Linux
docker run --rm -i --network host -e APP_URL=http://localhost:8080 grafana/k6 run - < perf/smoke.js
docker run --rm -i --network host -e APP_URL=http://localhost:8080 grafana/k6 run - < perf/rush-concurrency.js
# 100 clients distincts × 1 billet (consigne Mission 10)
docker run --rm -i -e APP_URL=http://host.docker.internal:8080 -e VUS=100 -e ITERATIONS=100 grafana/k6 run - < perf/rush-concurrency.js
# Windows / macOS (Docker Desktop)
docker run --rm -i -e APP_URL=http://host.docker.internal:8080 grafana/k6 run - < perf/smoke.js
docker run --rm -i -e APP_URL=http://host.docker.internal:8080 grafana/k6 run - < perf/rush-concurrency.js
```

## Refus métier vs erreurs techniques (§6.4)

`rush-concurrency.js` classe chaque réponse de `POST /api/reservations` :

| Réponse | Classement | Métrique |
|---|---|---|
| `201` + `status: "CONFIRMED"` | succès | `reservations_confirmed`, `tickets_sold` |
| `409` + `INSUFFICIENT_STOCK` | refus métier **attendu** | `business_rejections_insufficient_stock` |
| tout le reste (5xx, 400, autre code 409/422, timeout…) | erreur **inattendue** | `unexpected_errors` (Rate), `unexpected_errors_count` |

`http.setResponseCallback(http.expectedStatuses(200, 201, 409))` empêche les 409 attendus de gonfler `http_req_failed`.

## Seuils

| Métrique | Script | Seuil |
|---|---|---|
| `http_req_failed` | les deux | `rate < 0.01` |
| `http_req_duration` | les deux | `p(95) < 500 ms` |
| `checks` | les deux | `rate > 0.99` |
| `unexpected_errors` | rush | `rate < 0.01` |
| `tickets_sold` | rush | `count <= 10` (`MAX_TICKETS`) — aucune survente |

Le `teardown` du rush vérifie aussi via l'API : stock final ≥ 0, ≤ stock initial, et épuisé (= 0).

## Vérification SQL des invariants (après le rush)

```bash
docker compose exec -T db psql -U festival -d festival_rush <<'SQL'
-- 1. Stock = capacité − billets confirmés, jamais négatif (attendu : ok = t pour chaque événement)
SELECT e.id,
       e.capacity,
       e.available_stock,
       COALESCE(SUM(r.quantity) FILTER (WHERE r.status = 'CONFIRMED'), 0) AS confirmed_tickets,
       e.available_stock >= 0
         AND e.available_stock = e.capacity - COALESCE(SUM(r.quantity) FILTER (WHERE r.status = 'CONFIRMED'), 0) AS ok
FROM events e
LEFT JOIN reservations r ON r.event_id = e.id
GROUP BY e.id, e.capacity, e.available_stock
ORDER BY e.id;

-- 2. Aucun client au-delà de 5 billets confirmés par événement (attendu : 0 ligne)
SELECT event_id, customer_id, SUM(quantity) AS tickets
FROM reservations
WHERE status = 'CONFIRMED'
GROUP BY event_id, customer_id
HAVING SUM(quantity) > 5;
SQL
```

Après un rush sur une base fraîche, `rush-festival` doit afficher `available_stock = 0` et `confirmed_tickets = 10`.
