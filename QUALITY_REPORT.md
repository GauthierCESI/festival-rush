# Rapport Qualité, Mutation & Revue — Festival Rush (Jour 1)

Ce rapport rassemble les preuves mesurées pour les **Missions 4, 5 et 6** du Jour 1 (BUILD) : couverture de tests, tests de mutation StrykerJS, tests d'intégration et de concurrence sur PostgreSQL réel, revue du code généré par l'IA, déduplication et revue des Security Hotspots / préparation Sonar.

---

## 1. Mission 4 — Couverture et tests de mutation (StrykerJS)

### 1.1. Couverture de code (`npm run test:coverage`, moteur `v8`)

| Périmètre | Tests verts | Statements | Branches | Functions | Lines | Objectif TP |
|---|---:|---:|---:|---:|---:|---|
| **Backend** (`backend/src/`) | 285 / 285 (11 fichiers) | **99,63 %** | **97,83 %** | **100,00 %** | **99,63 %** | >= 80 % |
| **Frontend** (`frontend/src/`) | 87 / 87 (8 fichiers) | **99,68 %** | **97,29 %** | **97,36 %** | **99,68 %** | >= 80 % |

- **Backend à 100 %** : tous les modules `src/domain/*`, `src/application/reservationService.ts`, `src/http/app.ts`, `src/http/routes/*`, `src/infrastructure/db/*` (statements/lines), `src/infrastructure/repositories/*`.
- **Écarts résiduels (non bloquants)** :
  - `backend/src/http/errorHandler.ts` (93,54 % — lignes 39–40 : branche `console.error` désactivée quand `NODE_ENV === 'test'`).
  - `frontend/src/composables/useCustomerId.ts` (94,87 % — blocs `catch` de repli lorsque `localStorage` lève une exception en navigation privée).
  - `frontend/src/router/index.ts` (66,66 % branches — repli de titre de page si `meta.title` est absent).
- **Rapports générés** : `backend/coverage/lcov.info` (`index.html`) et `frontend/coverage/lcov.info` (`index.html`), déclarés dans `sonar-project.properties`.

### 1.2. Tests de mutation StrykerJS (`npm run test:mutation`)

**Périmètre configuré (`backend/stryker.config.mjs`, inchangé) :**
- `mutate: ['src/domain/**/*.ts', '!src/domain/types.ts']`
- **Exclusions explicites** :
  - `src/domain/types.ts` : uniquement des interfaces et alias de types TypeScript (0 code exécutable généré à l'exécution).
  - Couches `application/`, `infrastructure/` et `http/` : exclues de StrykerJS conformément à l'énoncé (qui cible la logique métier : validation, tarification, promotion, règles de réservation et d'annulation) et vérifiées par les tests unitaires + intégration PostgreSQL réel.
- **Limites de l'outil** : StrykerJS vérifie la sensibilité des assertions vis-à-vis du code écrit, mais ne détecte pas une exigence oubliée, ni un défaut de transaction SQL / concurrence réelle ; il peut produire des *mutants équivalents* (voir ci-dessous) ou de rares *timeouts* dépendant de la charge machine.

#### Comparaison Avant / Après

| Exécution | Score de mutation | Tués (`Killed`) | `Timeout` | Survivants (`Survived`) | Total | Objectif TP |
|---|---:|---:|---:|---:|---:|---|
| **Avant** (1er passage) | **99,53 %** | 210 | 1 | **1** | 212 | >= 85 % |
| **Après** refactoring `validation.ts` | **100,00 %** | 207 (205*) | 1 (3*) | **0** | 208 | >= 85 % |

*\* Le nombre exact de `Timeout` (comptés comme détectés par StrykerJS) a varié de 1 à 3 selon la charge CPU entre deux exécutions, sans aucun mutant survivant.*

#### Détail par fichier du domaine (état final)

| Fichier | Mutants | Tués / Détectés | Survivants | Score |
|---|---:|---:|---:|---:|
| `src/domain/clock.ts` | 11 | 11 | 0 | 100 % |
| `src/domain/errors.ts` | 7 | 7 (6 Killed + 1 Timeout) | 0 | 100 % |
| `src/domain/pricing.ts` | 39 | 39 | 0 | 100 % |
| `src/domain/reservationRules.ts` | 55 | 55 | 0 | 100 % |
| `src/domain/validation.ts` | 96 | 96 | 0 | 100 % |
| **Total** | **208** | **208** | **0** | **100,00 %** |

#### Analyse du mutant survivant (avant refactoring) et de 4 mutations critiques détectées

1. **Mutant survivant #176 (équivalent) — `src/domain/validation.ts:62` (`ConditionalExpression`)**
   - **Mutation** : `typeof value !== 'number' || !Number.isInteger(value) || ...` → `false || !Number.isInteger(value) || ...`
   - **Analyse** : mutant **équivalent**. En JavaScript, `Number.isInteger(value)` renvoie déjà `false` pour toute valeur non numérique (`"2"`, `true`, `null`, `undefined`, `NaN`). La garde `typeof value !== 'number'` n'avait aucun effet à l'exécution et ne servait qu'au rétrécissement de type TypeScript.
   - **Action** : extraction d'un type guard concis `function isInteger(value: unknown): value is number { return Number.isInteger(value); }`. Le code devient plus simple, 4 mutants redondants disparaissent (212 → 208) et le score passe de **99,53 % à 100,00 %** sans affaiblir aucun test.

2. **Mutant tué #106 — `src/domain/reservationRules.ts:53` (`EqualityOperator`, RG08)**
   - **Mutation** : `Date.parse(eventStartsAt) - now.getTime() < CANCELLATION_MIN_MS` → `<= CANCELLATION_MIN_MS`.
   - **Pourquoi détecté** : le test de valeur limite exacte `boundary-48h` (`exactement 48 h avant → autorisée`) échoue immédiatement car le mutant refuse une annulation à exactement 48 h 00 min 00 s. La mutation inverse (`>=`) est tuée par les tests `47 h 59 min 59 s` et `1 ms de moins que 48 h`.

3. **Mutant tué #66 — `src/domain/reservationRules.ts:15` (`EqualityOperator`, RG04)**
   - **Mutation** : `now.getTime() >= promo.expiresAt.getTime()` → `now.getTime() > promo.expiresAt.getTime()`.
   - **Pourquoi détecté** : les tests de borne exacte `now === expiresAt` (`2030-06-30T00:00:00Z`) échouent car le mutant accepterait `FESTIVAL10` à l'instant exact de son expiration alors que RG04 impose une validité **strictement avant** expiration.

4. **Mutant tué #28 — `src/domain/pricing.ts:24` (`ArithmeticOperator`, RG03 / RG09)**
   - **Mutation** : `Math.floor((amountCents * percent + HALF_PERCENT_BASE) / PERCENT_BASE)` → `... - HALF_PERCENT_BASE ...`.
   - **Pourquoi détecté** : le test d'arrondi demi-centime (`roundHalfUpPercent(4995, 10) === 500`, où `499,5` doit s'arrondir vers le haut à `500`) obtient `499` avec le mutant et tue immédiatement la mutation.

5. **Mutants tués #75 / stock — `src/domain/reservationRules.ts:23` et `:33` (`EqualityOperator`, RG01 / RG02)**
   - **Mutations** : `>` → `>=` sur le cumul de 5 billets et `<` → `<=` sur le stock restant.
   - **Pourquoi détectés** : les tests aux bornes exactes (`2 + 3 = 5` accepté ; achat de la dernière place amenant `availableStock` à `0`) échouent dès que la borne inclusive est cassée.

---

## 2. Mission 5 — Tests d'intégration réels, concurrence PostgreSQL et charge k6

Exécutés contre une véritable instance **PostgreSQL 16** isolée (`festival_rush_test`, port 5433, distincte de la base Docker Compose `festival_rush`), avec réinitialisation reproductible `resetDatabase(pool)` avant chaque test et **aucun mock de la base**.

| Suite | Résultat | Ce qui est prouvé |
|---|---|---|
| `backend/tests/integration/health.integration.test.ts` | **6 / 6 verts** | `/api/health`, `/api/events`, préservation d'une base existante au démarrage, contraintes SQL `CHECK` |
| `backend/tests/integration/reservations.integration.test.ts` | **41 / 41 verts** | Persistance, calculs `FESTIVAL10`, immutabilité du prix après hausse tarifaire, 0 effet de bord après tout refus, ordre exact des contrôles §6.4, isolation client RG11, annulations `boundary-48h` / `last-minute` / double annulation / libération quota 5 billets |
| `backend/tests/integration/concurrency.integration.test.ts` | **5 / 5 verts** | Requêtes simultanées (`Promise.all`) : 25 achats sur 10 places (`10×201`, `15×409`, stock 0), 10 achats × 3 sur 10 places (`3×201`, `7×409`, stock 1), 12 achats × 2 par `alice` (`2×201`, `10×409`, 4 billets <= 5), 8 annulations simultanées (`1×200`, `7×409`, stock restauré une fois), scénario mixte achats/refus/annulations sans aucun 5xx |
| **Total intégration PG** | **52 / 52 verts** | + vérification directe en SQL des **4 invariants §5.3** (`assertDbInvariants`) |

### Vérification supplémentaire sur la stack complète Docker Compose (`http://localhost:8080`)

| Suite | Résultat | Détails mesurés |
|---|---|---|
| **BDD Cucumber.js** (`npm run test:bdd`) | **14 / 14 scénarios (88 / 88 steps)** | 0,69 s — couvre `/api/health`, `/api/events` et RG01–RG11 via HTTP réel |
| **E2E Playwright** (`npm run test:e2e`) | **6 / 6 tests** | 4,9 s — F01 (`sold-out`), F02/F03/F04 (`boundary-48h` + `FESTIVAL10` + annulation + restitution), F03 refus paiement, F04 refus `< 48h` (`last-minute`), F05 mobile `390×844` sans overflow horizontal |
| **Perf k6 `smoke.js`** (`grafana/k6`) | **100 % checks (120/120)** | `http_req_failed = 0,00 %`, `p(95) = 13,32 ms` (< 500 ms) |
| **Perf k6 `rush-concurrency.js`** (50 VUs, 200 tentatives sur `rush-festival`) | **100 % checks (403/403), 0 % erreur inattendue** | Exactement `10` confirmations (`201`) + `190` refus métier (`409 INSUFFICIENT_STOCK`), `http_req_failed = 0,00 %`, **audit SQL post-rush : 5/5 événements `invariant_ok = t`, `rush-festival` à `available_stock = 0` / `confirmed = 10`, 0 client > 5 billets**. *Note transparence :* `p(95) = 510,6 ms` vs seuil `500 ms` dû à la sérialisation volontaire des 50 VUs sur l'unique verrou ligne `FOR UPDATE` d'un événement à 10 places via le pont Docker Desktop Windows. |

---

## 3. Mission 6 — Revue du code généré par l'IA, refactoring et qualité Sonar

### 3.1. Choix d'architecture (SOLID & Clean Code sans surarchitecture)

- **Séparation des responsabilités (SRP / DIP)** :
  - `backend/src/domain/` : fonctions pures sans aucune dépendance à Express ni `pg` (testables instantanément et mutées à 100 %).
  - `backend/src/application/` : cas d'usage `ReservationService` orchestrant strictement l'ordre §6.4 via le port `ReservationStore` (2 implémentations réelles : `PgReservationStore` et `InMemoryReservationStore`).
  - `backend/src/infrastructure/` : SQL paramétré (`$1`, `$2`…), verrous `SELECT ... FOR UPDATE`, `pg_advisory_xact_lock` pour le seed/reset.
  - `backend/src/http/` : routes Express minces + `errorHandler` centralisé ne renvoyant jamais de stack trace.
- **Pas de surarchitecture** : pas d'ORM lourd, pas de CQRS/médiateur inutile, pas d'abstraction à usage unique.

### 3.2. Axes d'amélioration identifiés, corrigés et re-mesurés

| # | Constat initial (revue + `jscpd`) | Correction appliquée | Mesure Avant → Après |
|---|---|---|---|
| **1. Duplication backend** | Clone TypeScript de 10 lignes détecté par `jscpd` entre `seed.ts` (`inTransaction`) et `pgReservationStore.ts` (`withTransaction`) pour le cycle `connect / BEGIN / COMMIT / ROLLBACK / release`, plus liste `events` dupliquée | Extraction de `withPgTransaction(pool, work)` dans `backend/src/infrastructure/db/pool.ts` et export/réutilisation de `EVENT_COLUMNS` depuis `pgEventRepository.ts` | Clones TypeScript : **1 (10 lignes, 0,69 %) → 0 (0,00 %)** |
| **2. Duplication frontend** | Clone HTML de 15 lignes détecté par `jscpd` entre `EventsView.vue` et `EventDetailView.vue` (bloc `<dl>` Date / Prix unitaire / Places restantes : **6,55 %** de duplication HTML) | Extraction du composant réutilisable `frontend/src/components/EventMeta.vue` | Clones HTML : **1 (15 lignes, 6,55 %) → 0 (0,00 %)** ; total global `backend/src` + `frontend/src` : **1,04 % (2 clones) → 0,00 % (0 clone)** |
| **3. Security Hotspot CORS (`typescript:S5122`)** | `app.use(cors())` autorisait `Access-Control-Allow-Origin: *` sans restriction alors que Nginx sert le frontend (`/`) et l'API (`/api`) sur la même origine | Suppression du CORS générique par défaut (même origine uniquement) ; liste blanche optionnelle via `CORS_ORIGIN` (séparée par virgules) + 2 tests unitaires dédiés | Wildcard `*` éliminé ; `docker compose` (même origine) validé par BDD + E2E |
| **4. Security Hotspot DoS payload JSON** | `express.json()` conservait la limite implicite par défaut (100 ko) alors que les requêtes métier font quelques centaines d'octets | Limite explicite `express.json({ limit: '16kb' })` + test TDD vérifiant qu'un payload valide de 17 ko est rejeté en `400 INVALID_INPUT` | Surface DoS réduite, testé en RED → GREEN |
| **5. Résilience du pool PostgreSQL** | `new pg.Pool({ connectionString })` utilisait les valeurs implicites (`max: 10`, sans timeout de connexion) | Configuration explicite dans `pool.ts` : `max: 20`, `idleTimeoutMillis: 30_000`, `connectionTimeoutMillis: 10_000` + test unitaire | Pool borné et déterministe sous pic k6 |
| **6. Bug détecté en recette BDD live** | `bdd/cucumber.mjs` n'importait pas `bdd/support/world.ts` (seul `import type` était utilisé dans les steps), provoquant `TypeError: this.request is not a function` | Ajout de `'bdd/support/world.ts'` dans `bdd/cucumber.mjs` | BDD live : **0/14 → 14/14 scénarios (88/88 steps) verts** |

### 3.3. Revue des Security Hotspots et conformité Sonar

> **Note environnement :** aucun serveur SonarQube / `sonar-scanner` n'est installé localement sur ce poste ; le fichier [`sonar-project.properties`](sonar-project.properties) est configuré (`backend/src,frontend/src`, exclusions `**/__tests__/**`, rapports `lcov.info`) et toutes les métriques équivalentes ont été mesurées localement. Une revue de sécurité manuelle ne prouve pas l'absence absolue de vulnérabilités, mais couvre les points majeurs suivants :

| Indicateur / Hotspot | Objectif Sonar TP | État mesuré / statut revue |
|---|---|---|
| Lint (ESLint + `typescript-eslint` + `eslint-plugin-vue`) | 0 erreur | **0 erreur, 0 warning** (backend + frontend) |
| Typage strict (`tsc --noEmit`, `vue-tsc --noEmit`) | 0 erreur | **0 erreur** (backend, frontend, BDD, E2E) |
| Couverture (`lcov.info`) | >= 80 % | **99,63 % backend** / **99,68 % frontend** |
| Duplication (`jscpd` sur `backend/src` + `frontend/src`) | <= 3 % | **0,00 %** (0 clone sur 48 fichiers / 2 405 lignes) |
| Hotspot — CORS permissif (`S5122`) | Revu & sécurisé | **Corrigé** : même origine par défaut, `CORS_ORIGIN` en liste blanche explicite |
| Hotspot — Injections SQL (`S3649`) | Revu & sécurisé | **Sûr** : 100 % requêtes paramétrées `$1..$10` via `pg` (aucune interpolation de valeur utilisateur) |
| Hotspot — Fuite d'informations techniques (`X-Powered-By`, stack traces) | Revu & sécurisé | **Sûr** : `app.disable('x-powered-by')` + `errorHandler` renvoie un message générique en 500 |
| Hotspot — Exposition d'un endpoint de reset | Interdit (§6.1) | **Sûr** : `db:reset` existe uniquement en script CLI (`dist/infrastructure/db/reset.js`), aucune route HTTP |
| Hotspot — `customerId` sans authentification réelle | Périmètre TP (§4 / RG11) | **Accepté par conception** (filtrage métier explicitement demandé sans authentification réelle ; documenté hors périmètre dans `TEST_STRATEGY.md`) |
| Hotspot — Déni de service par corps JSON volumineux | Revu & sécurisé | **Corrigé** : `express.json({ limit: '16kb' })` |
