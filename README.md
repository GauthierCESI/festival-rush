# Festival Rush

Application de billetterie (TP « Stratégie de tests et assurance qualité logicielle à l'ère de l'IA »).
Le public consulte des événements, réserve des places (code promo `FESTIVAL10`, paiement simulé)
et peut consulter / annuler ses réservations.

| Composant | Technologie |
|---|---|
| Frontend | Vue 3 / TypeScript (servi par nginx, `/api` proxifié vers le backend) |
| Backend | Node.js / Express / TypeScript |
| Persistance | PostgreSQL 16 |
| Tests | Vitest / Supertest, StrykerJS, Cucumber.js, Playwright, k6 |
| Qualité / CI | ESLint, Sonar, GitHub Actions |

## Prérequis

- Docker + Docker Compose v2
- Node.js ≥ 22 (pour lancer les tests en local)
- Optionnel : [k6](https://grafana.com/docs/k6/latest/set-up/install-k6/) (ou l'image Docker `grafana/k6`)

## Démarrage rapide

```bash
cp .env.example .env                              # optionnel : surcharger APP_PORT, FESTIVAL_NOW…
docker compose up --build -d                      # démarre db, backend, frontend
docker compose exec -T backend npm run db:reset   # (re)charge les fixtures communes
docker compose down                               # arrête (ajouter -v pour supprimer les données)
```

Application : <http://localhost:8080> (frontend à la racine, API sous `/api`). Seul le frontend est exposé.

## Endpoints

| Méthode | Route | Succès |
|---|---|---|
| GET | `/api/health` | 200 `{"status":"ok"}` (503 si base indisponible) |
| GET | `/api/events` | 200 |
| GET | `/api/events/:id` | 200 |
| POST | `/api/reservations` | 201 |
| GET | `/api/reservations?customerId=alice` | 200 |
| POST | `/api/reservations/:id/cancel` | 200 |

Contrat détaillé (formes JSON, codes d'erreur, fixtures) : voir [`CLAUDE.md`](CLAUDE.md).

## Tests

```bash
npm install                 # outils QA racine (Cucumber, Playwright…)
npm run lint                # ESLint backend + frontend
npm test                    # tests unitaires backend + frontend
npm run test:coverage       # couverture
npm run test:mutation       # StrykerJS (backend, périmètre métier)
npm run test:integration    # API + PostgreSQL réel
npm run test:bdd            # Cucumber (application démarrée)
npx playwright install chromium && npm run test:e2e   # Playwright (application démarrée)
k6 run perf/smoke.js        # performance (voir perf/README.md)
```

Stratégie de tests : [`TEST_STRATEGY.md`](TEST_STRATEGY.md).
