# Stratégie de tests — Festival Rush

> Document vivant : il évolue tout au long du TP au fil des nouvelles exigences, des anomalies découvertes et des mesures qualité (voir §6 Journal d'évolution).

**Équipe :** Équipe Festival Rush (2 développeurs)  
**Version :** 2.0 — Jour 2 (Missions 1, 3 à 10 ; Mission 2 — TDD manuel — à réaliser par l'équipe)  
**Date :** 2026-12-18

---

## 1. Contexte et risques critiques

**Festival Rush** est une application de billetterie exposée à des pics de trafic soudains lors de l'ouverture des ventes. Une erreur de calcul, une survente sous concurrence, une réservation perdue ou un stock corrompu entraîne un impact financier, opérationnel et réputationnel immédiat.

L'utilisation d'agents IA accélère la production de code et de tests, mais introduit un risque spécifique : des tests superficiels ou biaisés qui confirment le code généré plutôt que les exigences métier. La stratégie repose donc sur des **preuves indépendantes et multi-niveaux** (TDD, tests de mutation, intégration PostgreSQL réelle, BDD, E2E, charge/concurrence, analyse statique).

### Cartographie des risques

| # | Risque | Impact | Probabilité | Criticité | Mesures de test associées |
|---|---|---|---|---|---|
| R1 | **Survente ou stock négatif** lors de requêtes concurrentes sur un événement à stock limité (`rush-festival`) | Critique | Élevée | **Critique** | Contraintes SQL `CHECK`, transaction PostgreSQL verrouillée (`FOR UPDATE`), tests d'intégration concurrents (`Promise.all`), campagne k6 + vérification SQL des invariants |
| R2 | **Erreur de calcul financier** (arrondi demi-centime, application de la remise billet par billet au lieu du total, manipulation du prix par le client) | Critique | Moyenne | **Critique** | Tests unitaires exhaustifs (valeurs limites d'arrondi half-up), tests de mutation StrykerJS sur le domaine de tarification, tests API vérifiant le rejet/l'ignorance de champs de prix client |
| R3 | **Effets de bord sur refus** : paiement refusé (`declined`), code promo invalide ou erreur technique créant une réservation ou diminuant le stock | Élevé | Moyenne | **Élevée** | Tests d'intégration PostgreSQL vérifiant avant/après que `available_stock` et `COUNT(reservations)` sont strictement inchangés ; tests BDD |
| R4 | **Contournement du plafond de 5 billets par client et événement** (en plusieurs réservations, en concurrence, ou mauvais comptage des réservations annulées) | Élevé | Élevée | **Élevée** | Tests unitaires (cumul `3+2=5` vs `3+3=6`, libération après annulation), tests d'intégration séquentiels et concurrents sur le même `(customerId, eventId)` |
| R5 | **Corruption du stock lors des annulations** (double annulation restituant deux fois les places, ou erreur sur le délai exact de 48 heures) | Élevé | Moyenne | **Élevée** | Tests unitaires avec horloge injectable `FESTIVAL_NOW` aux bornes (`48h00m00s` vs `47h59m59s`), tests d'intégration sur double annulation séquentielle et concurrente |
| R6 | **Rupture d'isolation entre clients (`customerId`)** : consultation ou annulation d'une réservation appartenant à un autre client | Moyen | Moyenne | **Moyenne** | Tests API & intégration vérifiant `404 RESERVATION_NOT_FOUND` (sans fuite d'existence) et le filtrage strict de `GET /api/reservations` |
| R7 | **Mauvaise validation des entrées / codes promo** (types JSON invalides comme `"2"`, `customerId` hors regex ou majuscules, code promo expiré/mauvaise casse, ordre des erreurs HTTP non conforme) | Moyen | Élevée | **Élevée** | Tests unitaires de validation, tests Supertest couvrant tous les codes erreur du contrat §6.4 et leur ordre de priorité |
| R8 | **Dégradation IHM / accessibilité / double soumission** : bouton non désactivé pendant l'envoi, événement complet non identifiable, erreurs incompréhensibles sur mobile ou desktop, **prix total inconnu avant confirmation** | Moyen | Moyenne | **Moyenne** | Tests composants Vue (Vitest), tests E2E Playwright (desktop + mobile), `npm run test:a11y` (axe-core + clavier), audit Impeccable |
| R9 | **Saturation de l'infrastructure à l'ouverture des ventes** (proxy, pool, ports) provoquant des erreurs techniques sans lien avec le métier | Élevé | Moyenne | **Élevée** | k6 consultation (palier 100 VUs + variante stress `THINK=0`), suivi CPU/sockets, journaux nginx |
| R10 | **Secrets dans le code** ou configuration non sûre | Élevé | Faible | **Moyenne** | Analyse Sonar réelle (Quality Gate + notes globales), revue |

### Hors périmètre initial

Conformément au sujet (§4 et §6), les éléments suivants sont explicitement hors périmètre et ne font pas l'objet de tests dédiés à ce stade :
- authentification réelle, gestion de mots de passe et comptes utilisateurs persistés ;
- paiement bancaire réel et intégration PSP externe ;
- envoi d'emails, back-office d'administration, architecture microservices, déploiement cloud public ;
- cumul de codes promotionnels, gestion d'événements déjà passés, clé d'idempotence HTTP sur `POST /api/reservations`.

---

## 2. Règles métier sensibles (RG01–RG11) et invariants

### Matrice de couverture des règles métier

| ID | Règle métier (résumé) | Sensibilité | Valeurs limites et cas clés à tester | Niveaux de tests |
|---|---|---|---|---|
| **RG01** | Max 5 billets **confirmés** par `(customerId, eventId)` toutes réservations confondues ; les annulées ne comptent plus | Haute | Cumul `2+3=5` (OK), `3+3=6` (`409 CUSTOMER_LIMIT_EXCEEDED`), `5` puis annulation de `2` puis nouvelle réservation de `2` (OK), même client sur 2 événements différents (5 chacun OK) | Unitaire, Mutation, Intégration PG, BDD |
| **RG02** | Quantité entière dans `[1..5]` et stock restant suffisant | Haute | Quantité `0`, `-1`, `6`, `1.5`, `"2"`, `null`, absente (`400 INVALID_INPUT`) ; quantité `1` et `5` (OK) ; `availableStock = 0` (`sold-out`) ou `quantity > availableStock` (`409 INSUFFICIENT_STOCK`) ; achat exact du dernier billet (`availableStock -> 0`) | Unitaire, Mutation, Intégration PG, BDD, E2E |
| **RG03** | `FESTIVAL10` valide = remise 10 % sur le montant brut ; sans code = 0 % | Haute | Sans `promoCode` (`discountCents = 0`, `promoCode = null`) ; avec `FESTIVAL10` sur `4995 × 1` (`discount = 500`, `total = 4495`) et `4995 × 2 = 9990` (`discount = 999`, `total = 8991`) — arrondi appliqué **une seule fois** sur le total | Unitaire, Mutation, Intégration PG, BDD |
| **RG04** | Code inconnu ou expiré refusé (`422 INVALID_PROMO_CODE`) ; valide **strictement avant** expiration (`now < expiresAt`) ; sensible à la casse ; pas de cumul | Haute | `EXPIRED10`, code inexistant (`NOPE`), mauvaise casse (`festival10`), chaîne vide `""` (`400 INVALID_INPUT`), horloge exactement égale à `expiresAt` (`2030-06-30T00:00:00Z` → refusé), 1 s avant (`2030-06-29T23:59:59Z` → accepté) | Unitaire, Mutation, Intégration PG, BDD |
| **RG05** | Annulation acceptée restitue exactement `quantity` et passe la réservation à `CANCELLED` sans suppression | Haute | Réservation de 3 billets annulée : `status = CANCELLED`, `availableStock` augmente exactement de `3`, tous les montants et `promoCode` conservés dans l'historique `GET /api/reservations` | Intégration PG, BDD, E2E |
| **RG06** | Réservation déjà annulée non annulable une seconde fois (`409 ALREADY_CANCELLED`), stock inchangé | Haute | Double appel `POST /api/reservations/:id/cancel` séquentiel et simultané : 1er = `200`, 2nd = `409 ALREADY_CANCELLED`, stock restitué **une seule fois** | Unitaire, Intégration PG, Concurrence |
| **RG07** | Paiement refusé (`declined`) ou toute réservation rejetée : aucun effet de bord | Critique | `paymentOutcome: "declined"` → `422 PAYMENT_DECLINED`, 0 ligne créée en table `reservations`, `available_stock` inchangé ; idem pour `INSUFFICIENT_STOCK`, `CUSTOMER_LIMIT_EXCEEDED`, `INVALID_PROMO_CODE` ; `paymentOutcome` invalide → `400 INVALID_INPUT` | Intégration PG, BDD, E2E |
| **RG08** | Annulation autorisée si `startsAt - now >= 48h` (en heures écoulées, pas jours calendaires) | Haute | À `FESTIVAL_NOW = 2030-06-01T10:00:00Z` : `boundary-48h` (`2030-06-03T10:00:00Z`, exactement 48h00m00s) → **autorisée** (`200`) ; `last-minute` (`2030-06-03T09:00:00Z`, 47h) → **refusée** (`409 CANCELLATION_CLOSED`) ; borne `47h59m59s` → refusée ; `48h00m01s` → autorisée | Unitaire, Mutation, Intégration PG, BDD |
| **RG09** | Montants calculés côté serveur en centimes entiers, `totalCents >= 0`, le client ne choisit pas le prix | Critique | Présence de `unitPriceCents` / `totalCents` / `discountCents` dans le payload ignorée ou rejetée (jamais reprise dans le calcul) ; tous les champs montants sont des entiers ; montant d'une réservation confirmée figé même si le prix de l'événement change ensuite | Unitaire, Mutation, Intégration PG |
| **RG10** | Concurrence : jamais de survente, de stock négatif ni de dépassement de la limite de 5 billets | Critique | 20 requêtes simultanées de 1 billet sur `rush-festival` (stock 10) → exactement 10 succès (`201`) et 10 `409 INSUFFICIENT_STOCK`, stock final = `0` ; 10 requêtes simultanées de 2 billets par le même client `alice` sur `summer-festival` → au plus 2 succès (4 billets <= 5) | Intégration PG concurrente, Performance k6 |
| **RG11** | Filtrage métier par `customerId` (consultation et annulation) | Moyenne | `alice` consulte ses réservations sans voir celles de `bob` ; `bob` tente d'annuler une réservation de `alice` → `404 RESERVATION_NOT_FOUND`, état et stock inchangés ; `customerId` absent ou majuscule (`Alice`) → `400 INVALID_INPUT` | Unitaire, Intégration PG, BDD |

### Ordre de priorité des contrôles vérifié par les tests API

- **Création (`POST /api/reservations`)** : validation des entrées (`400`) → existence événement (`404`) → code promo (`422`) → limite client (`409`) → stock (`409`) → paiement (`422`).
- **Annulation (`POST /api/reservations/:id/cancel`)** : validation des entrées (`400`) → existence & appartenance client (`404`) → état `ALREADY_CANCELLED` (`409`) → délai `CANCELLATION_CLOSED` (`409`).

### Vérification des invariants métier (§5.3)

| Invariant | Mécanisme de garantie applicatif & BDD | Preuve de test |
|---|---|---|
| `0 <= availableStock <= capacity` | Contrainte PostgreSQL `CHECK (available_stock >= 0 AND available_stock <= capacity)` + mise à jour atomique dans une transaction avec `SELECT ... FOR UPDATE` sur la ligne `events` | Tests d'intégration concurrents + requête SQL de contrôle post-charge k6 |
| `availableStock + Σ(quantity WHERE status = 'CONFIRMED') = capacity` | Décrémentation/incrémentation atomique dans la même transaction que `INSERT`/`UPDATE` de `reservations` | Requête SQL d'audit exécutée après les scénarios d'intégration (créations + refus + annulations + concurrence) et en fin de tir k6 |
| `Σ(quantity WHERE status = 'CONFIRMED') <= 5` par `(customer_id, event_id)` | Contrôle atomique sous verrou (`FOR UPDATE` / verrou transactionnel par événement) avant insertion de la réservation confirmée | Tests concurrents multi-requêtes pour un même `customerId` + requête SQL `GROUP BY event_id, customer_id HAVING SUM(quantity) > 5` devant retourner 0 ligne |
| Cohérence historique du montant de chaque réservation | Stockage immuable de `unit_price_cents`, `subtotal_cents`, `discount_cents`, `total_cents`, `promo_code` à la création | Tests d'intégration vérifiant la conservation des montants après annulation et après modification tarifaire de l'événement |

---

## 3. Niveaux de tests

### Tableau comparatif : ce que chaque famille vérifie et ses limites

| Niveau | Outil | Périmètre | Ce que ça vérifie | Ce que ça ne garantit pas |
|---|---|---|---|---|
| **Unitaire** | Vitest | Fonctions pures du domaine (`backend/src/domain/` : validation, tarification, promotions, règles d'annulation, horloge) et utilitaires/composants isolés (`frontend/src/`) | Exactitude mathématique (arrondis, centimes), valeurs limites, gestion des cas d'erreur métier, régressions rapides (< 3 s), comportement isolé des composants Vue | Ne garantit ni la validité des requêtes SQL, ni les transactions PostgreSQL, ni la concurrence réelle, ni le câblage HTTP/Nginx, ni l'expérience utilisateur réelle |
| **Mutation** | StrykerJS | Logique métier du domaine (`backend/src/domain/**/*.ts`, hors fichiers de types purs) | Pertinence réelle des assertions des tests unitaires (détection des bornes `<` vs `<=`, opérateurs arithmétiques, conditions supprimées), lutte contre les « tests cosmétiques » à forte couverture mais faibles assertions | Ne prouve pas que les spécifications elles-mêmes sont complètes (un besoin oublié n'est pas muté), ne couvre pas la couche PostgreSQL ni les bugs de concurrence ou d'intégration ; certains mutants sont équivalents |
| **Intégration** | Vitest + Supertest + PostgreSQL réel | Routes Express + services applicatifs + repositories + base PostgreSQL réelle (avec `db:reset` / fixtures) | Contrat HTTP complet (§6.2–6.4), codes erreur et leur ordre, persistance réelle, rollbacks sur refus, contraintes SQL, atomicité et concurrence (`Promise.all`) sur un même événement | Ne teste pas le reverse proxy Nginx, le rendu navigateur réel, le parcours visuel Vue, ni la tenue sous charge soutenue multi-VUs |
| **BDD** | Cucumber.js / Gherkin | Scénarios métier clés rédigés en langage naturel (français) exécutés contre l'application démarrée (`APP_URL`) | Alignement entre les règles métier exprimées en langage métier (RG01–RG11) et le comportement observable du système déployé ; documentation vivante compréhensible par le métier | Ne remplace pas la granularité des tests unitaires sur toutes les valeurs limites, n'évalue pas la qualité interne du code, ni la montée en charge |
| **E2E** | Playwright (Chromium) | Parcours complets dans un vrai navigateur sur `http://localhost:8080` (desktop et viewport mobile) | Intégration complète Frontend Vue + Nginx + Backend Express + PostgreSQL, parcours critiques (consultation, événement complet, réservation acceptée/refusée, consultation et annulation), prévention double-clic, états de chargement et messages utilisateur | Trop lent et coûteux pour couvrir toutes les combinaisons de règles métier ; ne prouve pas l'absence de race conditions sous forte charge ni la qualité architecturale du backend |
| **Accessibilité** | axe-core + Playwright (`npm run test:a11y`) | 10 états d'écran desktop/mobile, lien d'évitement, parcours clavier, contraste mesuré de l'anneau de focus | Règles WCAG 2.1 A/AA automatisables, régressions de focus et de contraste | ~30–40 % des critères WCAG seulement ; pas de vrai lecteur d'écran |
| **Performance & Concurrence** | k6 | Endpoints critiques (`/api/health`, `/api/events`, pics d'achat concurrents sur `/api/reservations`) | Temps de réponse (p95/p99), taux d'erreurs techniques (5xx) vs refus métier attendus (409/422), respect des invariants métier en base sous forte concurrence | Ne détecte pas les bugs fonctionnels hors scénarios scriptés, ni les défauts d'accessibilité ou d'IHM ; les résultats dépendent de la machine d'exécution |
| **Qualité statique & Revue** | ESLint, TypeScript (`tsc`/`vue-tsc`), SonarQube, revue humaine | Ensemble du code `backend/src` et `frontend/src` | Typage strict, respect des conventions, absence de code mort, faible duplication (<= 3 %), complexité maîtrisée, détection précoce de bugs statiques et de Security Hotspots | Ne prouve pas que la logique métier implémentée est correcte, ni que l'application est exempte de vulnérabilités métier ou d'anomalies fonctionnelles |

### Choix du niveau pertinent (pyramide de tests)

Nous appliquons une pyramide équilibrée pour maximiser le retour sur investissement et éviter la lenteur d'un « cône de glace » tout-E2E :
1. **Base large — Unitaires + Mutation (TDD)** : toutes les règles déterministes (RG01–RG04, RG08, RG09, validation `customerId`, calculs en centimes, arrondis) sont isolées dans `backend/src/domain/` sans dépendance à Express ni PostgreSQL, testées en TDD puis auditées par StrykerJS.
2. **Couche intermédiaire — Intégration API + PostgreSQL réel** : vérifie le contrat HTTP complet, la persistance, l'absence d'effets de bord (RG05–RG07, RG11) et les accès concurrents (RG10) sans jamais mocker la base de données.
3. **Couche comportementale — BDD (Cucumber.js)** : couvre les scénarios métier principaux en Gherkin pour valider la compréhension commune et la non-régression bout en bout de l'API.
4. **Sommet ciblé — E2E (Playwright) & Charge (k6)** : nombre limité de parcours critiques dans le navigateur (F01–F05, desktop/mobile) et scripts de charge ciblés sur l'ouverture des ventes (`rush-festival`, `summer-festival`).

---

## 4. Stratégie de données et horloge `FESTIVAL_NOW`

- **Horloge métier injectable (`Clock`)** :
  - L'horloge lit `FESTIVAL_NOW` (valeur par défaut : `2030-06-01T10:00:00Z`).
  - Aucun test (unitaire, intégration, BDD ou E2E) ne dépend de l'horloge système réelle du poste.
  - Les tests unitaires injectent `createFixedClock(...)` pour tester les bornes exactes à la seconde près (expiration promo, délai de 48 h).
- **Fixtures communes et réinitialisation** :
  - Rechargées via `docker compose exec -T backend npm run db:reset` (uniquement en CLI de TP, jamais exposé en route HTTP).
  - Le démarrage normal (`npm start`) initialise le schéma si absent et ne réinitialise jamais une base déjà peuplée.
- **Isolation des tests d'intégration** :
  - Base PostgreSQL dédiée et isolée des données de développement (`festival_rush_test` en CI et via `DATABASE_URL` dédié en local).
  - Chaque suite/test d'intégration appelle `resetDatabase(pool)` dans `beforeEach` (transaction + verrou consultatif PostgreSQL) afin d'assurer une exécution déterministe et indépendante de l'ordre des tests.
- **Jeux de données de valeurs limites (fixtures §6.5)** :
  - `summer-festival` (`4995` cts, stock `500`) : cas nominal, arrondi demi-centime (`4995 × 10% = 499,5 → 500`), cumuls client.
  - `rush-festival` (`3500` cts, stock `10`) : épuisement de stock et tests de concurrence / survente (RG10).
  - `sold-out` (`2500` cts, stock `0`) : disponibilité nulle, affichage « Complet » et refus immédiat `INSUFFICIENT_STOCK`.
  - `last-minute` (`2030-06-03T09:00:00Z`, 47 h avant début) : refus d'annulation `CANCELLATION_CLOSED`.
  - `boundary-48h` (`2030-06-03T10:00:00Z`, exactement 48 h) : borne exacte d'annulation autorisée (RG08).
  - `FESTIVAL10` (valide jusqu'au `2030-06-30T00:00:00Z`) et `EXPIRED10` (expiré au `2030-05-31T23:59:59Z`) : validation de promo et expiration stricte (RG03, RG04).

---

## 5. Automatisation CI, seuils qualité et critères de mise en production

Pipeline automatisée : `.github/workflows/ci.yml` (déclenchée sur chaque `push` et `pull_request`).

| Contrôle | Exécution | Seuil / critère bloquant |
|---|---|---|
| Lint (ESLint backend + frontend) | Automatique en CI (`backend` & `frontend`) | **0 erreur** |
| Compilation & typage (`tsc`, `vue-tsc`, Vite build) | Automatique en CI (`backend` & `frontend`) | **Succès (exit 0)** |
| Tests unitaires + couverture (`v8`) | Automatique en CI (`backend` & `frontend`) | **100 % verts**, couverture **>= 80 %** sur le code applicatif évalué |
| Tests de mutation (StrykerJS) | Local à chaque incrément métier + pré-release | **>= 85 %** sur `backend/src/domain/**/*.ts`, analyse documentée des mutants survivants |
| Tests d'intégration PostgreSQL | Automatique en CI (service `postgres:16-alpine` + base `festival_rush_test`) | **100 % verts**, 0 effet de bord, invariants SQL vérifiés |
| Tests BDD (Cucumber.js) | CI job `acceptance` (stack Docker Compose) | **100 % scénarios verts** ; BDD01–BDD06 tagués (`--tags @BDD0x`) |
| Tests E2E (Playwright) | CI job `acceptance` | **100 % parcours critiques verts** (desktop + mobile) |
| Accessibilité (axe-core + clavier) | CI job `acceptance` (`npm run test:a11y`) | **0 violation** WCAG 2.1 A/AA, focus ≥ 3:1 |
| Tests de mutation | Workflow manuel `quality-manual.yml` | ≥ 85 % sur `src/domain` + `reservationService.ts` |
| Tests de performance & concurrence (k6) | Workflow manuel `quality-manual.yml` | **0 % erreur technique**, `p(95) < 500 ms` à 100 VUs, 10/90 et 5/95 sur les tirs de concurrence, **invariants SQL** (`perf/check-invariants.sql`) |
| Analyse Sonar | Job `sonar` (si `SONAR_TOKEN`) ; SonarQube local sinon | **Quality Gate réussi** ET notes globales **A/A/A** (le gate seul ne suffit pas : voir `reports/quality.md`), duplication <= 3 %, hotspots revus |

### Traçabilité des preuves

| Mission | Preuve |
|---|---|
| 2–3 TDD | `reports/tdd.md` |
| 4 Couverture / mutation | `reports/mutation.md` |
| 5 Intégration | `backend/tests/integration/` (55 tests), `npm run test:integration` |
| 6 Qualité / Sonar | `reports/quality.md` |
| 7 BDD / E2E | `bdd/features/*.feature` (tags `@BDD01`…`@BDD06`, `@RGxx`), `e2e/tests/` |
| 8 Recette exploratoire | `reports/exploratory.md` |
| 9 UX / a11y | `reports/ux-accessibility.md`, `e2e/accessibility/` |
| 10 Performance | `reports/performance.md`, `perf/` |
| Anomalies / livraison | `reports/bugs/`, `reports/release.md` |

### Critères de décision Go / No-Go (mise en production)

Une mise en production est **autorisée (GO)** uniquement si l'ensemble des preuves suivantes est réuni sur le commit candidat :
1. **Zéro anomalie bloquante ou majeure ouverte** sur les règles RG01–RG11 et le contrat API §6.
2. **Invariants métier démontrés sous concurrence** (tests d'intégration concurrents + tir k6 suivis de la vérification SQL des 4 invariants).
3. **Qualité de la suite de tests démontrée** : couverture >= 80 %, score de mutation >= 85 % sur le domaine, mutants survivants justifiés (ou éliminés).
4. **Pipeline CI verte** (lint, build, unitaires, intégration PostgreSQL) et **Quality Gate Sonar réussi** (duplication <= 3 %, notes A, hotspots revus).
5. **Parcours utilisateur validés** : BDD + E2E Playwright verts sur la stack Docker Compose fraîchement construite et réinitialisée (`db:reset`).

Tout manquement sur les points 1 ou 2 entraîne un **NO-GO immédiat**. Un écart mineur documenté sur un autre critère nécessite une analyse de risque explicite et un plan de remédiation accepté avant livraison.

---

## 6. Journal d'évolution

| Date | Auteur | Changement | Raison |
|---|---|---|---|
| 2026-12-16 | Starter | Création du gabarit initial (`v0.1`) | Initialisation du dépôt starter |
| 2026-12-16 | Équipe | Rédaction complète de la stratégie de tests (`v1.0` — Mission 1) : risques, matrice RG01–RG11, invariants, limites de chaque niveau de tests, horloge/isolation et critères Go/No-Go | Formaliser la stratégie avant le démarrage du développement TDD |
| 2026-12-16 | Équipe | Complétion de `CLAUDE.md` et implémentation TDD de RG01–RG11 + UI F01–F05 (`v1.1` — Mission 3) | Encadrer les agents IA (RED → GREEN → REFACTOR) et couvrir le périmètre fonctionnel initial |
| 2026-12-16 | Équipe | Audit couverture & mutation StrykerJS (`v1.2` — Mission 4) : couverture >= 99 % backend/frontend, score StrykerJS porté de 99,53 % à 100 % après élimination du mutant équivalent `validation.ts` | Valider la pertinence des assertions au-delà de la simple couverture de lignes |
| 2026-12-16 | Équipe | Ajout des suites d'intégration et concurrence PostgreSQL réel (`v1.3` — Mission 5, 52 tests + contrôle SQL des 4 invariants), BDD (14 scénarios), E2E Playwright (6 parcours) et k6 (`rush-concurrency.js`) | Prouver la persistance, l'absence d'effets de bord et les invariants métier sous concurrence réelle |
| 2026-12-16 | Équipe | Revue qualité, déduplication (`0,00 %` clones) et durcissement sécurité (`CORS_ORIGIN`, limite JSON 16 ko, timeouts pool PG) (`v1.4` — Mission 6, contenu désormais dans `reports/quality.md` et `reports/mutation.md`) | Réinvestir SOLID / Clean Code et anticiper les Security Hotspots Sonar |
| 2026-12-18 | Équipe + IA | `v2.0` : F02 corrigé (devis serveur `POST /api/reservations/quote`, prix total avant confirmation) ; mutation élargie au cas d'usage (3 survivants analysés puis tués) ; BDD01–BDD06 tagués + quantités invalides ; `test:a11y` (axe + clavier) ; recette exploratoire ; Sonar réellement exécuté (S6698 corrigé, sécurité E → A) ; k6 consultation/concurrence + correctif nginx keepalive (26 % → 0 % d'erreurs en stress) ; base de test isolée `db-test` et garde-fou `*_test` ; CI `acceptance`/`sonar` + workflow manuel | Missions 4, 6 à 10 ; preuves dans `reports/` |
