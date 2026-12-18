# Festival Rush

[![CI](https://github.com/GauthierCESI/festival-rush/actions/workflows/ci.yml/badge.svg)](https://github.com/GauthierCESI/festival-rush/actions/workflows/ci.yml)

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
| POST | `/api/reservations/quote` | 200 — devis (prix total avant confirmation, lecture seule ; ajout équipe, voir `REQUIREMENTS.md`) |

Contrat détaillé (formes JSON, codes d'erreur, fixtures) : voir [`CLAUDE.md`](CLAUDE.md).

## Tests et contrôles qualité

Prérequis communs : `npm install` à la racine **et** dans `backend/` et `frontend/` (`npm --prefix backend ci`, `npm --prefix frontend ci`).

| Commande (racine) | Rôle | Prérequis |
|---|---|---|
| `npm run lint` | ESLint backend + frontend | — |
| `npm run typecheck` | TypeScript : backend, frontend, BDD, E2E | — |
| `npm run build` | Compilation backend + frontend | — |
| `npm run test:unit` | Tests unitaires (Vitest) | — |
| `npm run test:coverage` | Unitaires + LCOV (`backend/coverage`, `frontend/coverage`) | — |
| `npm run test:mutation` | StrykerJS (`backend/reports/mutation/`) | — |
| `npm run db:test:up` puis `npm run test:integration` | API + PostgreSQL réel **isolé** (port 5433, base `*_test` obligatoire) | Docker |
| `npm run test:bdd` | Cucumber (20 scénarios ; `npx cucumber-js --config bdd/cucumber.mjs --tags @BDD01`…) | Application démarrée + `db:reset` |
| `npm run test:e2e` | Playwright, parcours fonctionnels | idem + `npx playwright install chromium` |
| `npm run test:a11y` | axe-core + navigation clavier | idem |
| `npm run test:perf:load` | k6 : charge de consultation (100 VUs) via Docker | Application démarrée |

Autres tirs k6 (concurrence, invariants SQL) : voir [`perf/README.md`](perf/README.md) et [`reports/performance.md`](reports/performance.md).
CI : `.github/workflows/ci.yml` (lint, types, unitaires + couverture, intégration, build, BDD/E2E/a11y, Sonar si `SONAR_TOKEN`)
et `.github/workflows/quality-manual.yml` (mutation + k6, déclenchement manuel).

## Documentation

| Fichier | Contenu |
|---|---|
| [`REQUIREMENTS.md`](REQUIREMENTS.md) | Contrat, exemples, clarifications validées, questions ouvertes au PO |
| [`TEST_STRATEGY.md`](TEST_STRATEGY.md) | Risques, niveaux de tests, traçabilité, CI, critères Go/No-Go |
| [`CLAUDE.md`](CLAUDE.md) | Règles imposées à l'agent IA |
| [`reports/`](reports/) | `tdd`, `mutation`, `quality`, `exploratory`, `ux-accessibility`, `performance`, `bugs/`, `release` |

## Équipe

| Membre | Rôle(s) |
|---|---|
| Gauthier ANTOINE | Développement, tests et qualité |
| Marius ROELLY | Développement, tests et qualité |

## Fonctionnalités / livrables incomplets

- **Mission 2 (TDD manuel)** : à réaliser par l'équipe sans IA (cadre prêt dans `reports/tdd.md`).
- **Phase BREAK** : aucune recette croisée d'autres équipes pour l'instant (`reports/bugs/README.md`).
- **BUG-10** : routes `/api` inconnues renvoyées en HTML, en attente de décision PO.
- Analyse Sonar non branchée en CI (job présent, actif dès qu'un secret `SONAR_TOKEN` et une variable `SONAR_HOST_URL` sont configurés) ; analyse locale documentée dans `reports/quality.md`.
