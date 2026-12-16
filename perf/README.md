# Tests de performance (k6)

Pré-requis : l'application tourne (`docker compose up --build -d` puis `docker compose exec -T backend npm run db:reset`).

## k6 installé localement

```bash
k6 run perf/smoke.js
APP_URL=http://localhost:8080 k6 run perf/smoke.js
```

## Via Docker (`grafana/k6`)

```bash
# Linux
docker run --rm -i --network host -e APP_URL=http://localhost:8080 grafana/k6 run - < perf/smoke.js
# Windows / macOS (Docker Desktop)
docker run --rm -i -e APP_URL=http://host.docker.internal:8080 grafana/k6 run - < perf/smoke.js
```

## Seuils

| Métrique | Seuil |
|---|---|
| `http_req_failed` | `rate < 0.01` |
| `http_req_duration` | `p(95) < 500 ms` |
| `checks` | `rate > 0.99` |

> Les scénarios de charge sur `POST /api/reservations` devront distinguer les refus métier attendus
> (409/422 : `INSUFFICIENT_STOCK`, `CUSTOMER_LIMIT_EXCEEDED`…) des erreurs techniques (5xx) —
> par exemple via `http.setResponseCallback(http.expectedStatuses(201, 409, 422))`.
