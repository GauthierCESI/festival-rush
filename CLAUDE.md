# CLAUDE.md — Festival Rush

Guide pour les agents IA travaillant sur ce dépôt. Les exigences de référence sont le sujet du TP
(règles RG01–RG11, contrat §6) et `TEST_STRATEGY.md`.

## Structure du projet

```
backend/     API Node.js / Express / TypeScript (Vitest, Supertest, StrykerJS) — package npm indépendant
frontend/    Vue 3 / TypeScript (Vitest), servi par nginx qui proxifie /api — package npm indépendant
bdd/         Cucumber.js : features Gherkin (fr, tags @BDD01…@BDD06 / @RGxx) + step definitions TypeScript (tsx)
e2e/         Playwright (Chromium) : tests/ (parcours, projet "chromium") et accessibility/ (axe + clavier, projet "a11y")
perf/        k6 (consultation, concurrence) + check-invariants.sql
reports/     Rapports Markdown livrables (tdd, mutation, quality, exploratory, ux-accessibility, performance, bugs, release)
.github/     CI GitHub Actions
docker-compose.yml  services db (postgres:16) / backend / frontend (seul exposé : ${APP_PORT:-8080})
```

Pas de workspaces npm : `backend/` et `frontend/` ont chacun leur `package.json` et `node_modules`.
Les scripts racine utilisent `npm --prefix`.

## Commandes

```bash
docker compose up --build -d                       # démarrer
docker compose exec -T backend npm run db:reset    # recharger les fixtures (TP uniquement)
docker compose down                                # arrêter

npm run lint            # ESLint backend + frontend
npm run typecheck       # tsc / vue-tsc : backend, frontend, bdd, e2e
npm run build
npm run test:unit       # unitaires backend + frontend (alias : npm test)
npm run test:coverage
npm run test:mutation   # StrykerJS (backend : src/domain + reservationService)
npm run db:test:up      # PostgreSQL de test isolé (port 5433, profil compose "test")
npm run test:integration  # refuse toute base dont le nom ne finit pas par _test
npm run test:bdd        # application démarrée, APP_URL=http://localhost:8080
npm run test:e2e
npm run test:a11y       # axe-core + clavier
```

## Contrat API (résumé §6.2–6.4)

- JSON partout ; dates ISO 8601 UTC ; prix et quantités = entiers JSON (une chaîne n'est pas valide).
- `customerId` : `^[a-z0-9][a-z0-9_-]{0,63}$` (minuscules, sensible à la casse).
- IDs de réservation : chaînes uniques générées par le serveur.

| Méthode | Route | Succès |
|---|---|---|
| GET | `/api/health` | 200 `{"status":"ok"}` / 503 `{"status":"unavailable"}` |
| GET | `/api/events` | 200 `Event[]` |
| GET | `/api/events/:id` | 200 `Event` |
| POST | `/api/reservations` | 201 `Reservation` |
| GET | `/api/reservations?customerId=…` | 200 `Reservation[]` (annulées incluses, `[]` si aucune) |
| POST | `/api/reservations/:id/cancel` body `{customerId}` | 200 `Reservation` (`status: "CANCELLED"`) |
| POST | `/api/reservations/quote` body `{eventId, quantity, promoCode?}` | 200 devis (ajout équipe, lecture seule — `REQUIREMENTS.md` C1) |

- `Event` : `id, name, startsAt, unitPriceCents, capacity, availableStock`
- Requête création : `eventId, customerId, quantity, paymentOutcome ("accepted"|"declined")`, `promoCode` optionnel
  (omis si absent, sinon chaîne non vide, sensible à la casse). Tout champ de prix client est ignoré ou rejeté.
- `Reservation` : `id, eventId, customerId, quantity, unitPriceCents, subtotalCents, discountCents, totalCents,
  promoCode (null si aucun), status ("CONFIRMED"|"CANCELLED")`
- Calcul : brut = prix × qté ; remise = round_half_up(brut × taux) une seule fois ; total = brut − remise.

Erreurs : `{"error":{"code":"…","message":"…"}}` (pas de trace technique).

| HTTP | code |
|---:|---|
| 400 | `INVALID_INPUT` |
| 404 | `EVENT_NOT_FOUND`, `RESERVATION_NOT_FOUND` (inexistante ou autre client) |
| 409 | `INSUFFICIENT_STOCK`, `CUSTOMER_LIMIT_EXCEEDED`, `ALREADY_CANCELLED`, `CANCELLATION_CLOSED` |
| 422 | `INVALID_PROMO_CODE`, `PAYMENT_DECLINED` |
| 500 | `INTERNAL_ERROR` |

Ordre des contrôles — création : validation → événement → code promo → limite client → stock → paiement.
Annulation : validation → existence/appartenance → état → délai (≥ 48 h, en heures écoulées).
Les contrôles sensibles à la concurrence sont atomiques avec l'écriture (transaction PostgreSQL).

## Données de référence (§6.5)

Horloge métier : `FESTIVAL_NOW` (défaut `2030-06-01T10:00:00Z`), injectable ; jamais l'heure réelle dans les tests.

| ID | Nom | Date UTC | Prix (cts) | Capacité |
|---|---|---|---:|---:|
| `summer-festival` | Summer Music Festival | 2030-06-15T18:00:00Z | 4995 | 500 |
| `rush-festival` | Festival Rush Live | 2030-06-20T18:00:00Z | 3500 | 10 |
| `sold-out` | Concert complet | 2030-06-12T20:00:00Z | 2500 | 0 |
| `last-minute` | Last Minute Show | 2030-06-03T09:00:00Z | 3000 | 30 |
| `boundary-48h` | Boundary Festival | 2030-06-03T10:00:00Z | 4000 | 30 |

| Code | Remise | Expiration UTC |
|---|---:|---|
| `FESTIVAL10` | 10 % | 2030-06-30T00:00:00Z |
| `EXPIRED10` | 10 % | 2030-05-31T23:59:59Z |

Aucune réservation au départ.

## Règles TDD et contraintes agent IA (Mission 3)

Ces règles s'appliquent à toute modification de code faite par un agent IA ou un humain. Elles priment sur
les habitudes par défaut de l'agent.

### 1. Exigences validées uniquement

- Sources de vérité, dans cet ordre : le sujet du TP (règles RG01–RG11, contrat §6), `REQUIREMENTS.md` (clarifications
  validées et questions ouvertes au PO), `TEST_STRATEGY.md`
  (matrice des règles, cas limites, invariants), puis ce fichier.
- Ne jamais inventer une règle, un code d'erreur, un champ, un statut HTTP ou une valeur de fixture. Si une
  exigence est ambiguë ou absente, **s'arrêter et poser la question** au lieu de supposer ; noter la décision
  prise dans le test (nom ou commentaire) et dans `TEST_STRATEGY.md` si elle est validée par l'équipe.
- Les valeurs limites citées par la stratégie (48 h exactes, `now === expiresAt`, quantités 0/1/5/6,
  cumul 5/6, arrondi demi-centime) doivent toutes exister sous forme de test.

### 2. Cycle TDD obligatoire (RED → GREEN → REFACTOR)

1. **RED** : écrire d'abord un test qui exprime **une** règle ou **un** comportement (nommé d'après la règle,
   ex. `RG08 — annulation autorisée à exactement 48 h`), l'exécuter (`npm --prefix backend test -- <fichier>`)
   et **constater l'échec attendu** (assertion en échec ou symbole manquant, pas une erreur de syntaxe sans
   rapport). Un test qui passe dès sa création ne prouve rien : le revoir.
2. **GREEN** : écrire l'implémentation **minimale** qui fait passer ce test, sans anticiper les règles suivantes ;
   relancer et constater la réussite.
3. **REFACTOR** : nettoyer (noms, duplication, découpage) en gardant **toute** la suite verte.
- Aucun code de production sans test qui l'exige. Un défaut trouvé = d'abord un test qui le reproduit (RED),
  puis la correction.
- Dans le compte rendu d'une tâche, indiquer pour chaque incrément le test écrit, l'échec observé et la réussite.

### 3. Intégrité des tests (interdits)

- Ne **jamais** supprimer, commenter, `skip`/`only`, affaiblir (`toBe` → `toBeDefined`, valeur exacte →
  `expect.any`, seuil abaissé) ou réécrire une assertion **pour masquer un défaut** ou faire passer un test.
  Si un test semble faux, l'expliquer et demander validation avant de le modifier.
- Ne jamais modifier la configuration de qualité pour gagner un score : périmètre `mutate` de StrykerJS,
  `coverage.exclude`, seuils, règles ESLint, `// eslint-disable`, `@ts-ignore`, `// Stryker disable`.
- Les tests restent déterministes : horloge injectée (`createFixedClock`, `FESTIVAL_NOW`), jamais `new Date()`
  ni `Date.now()` dans le domaine ou dans une assertion ; pas de dépendance à l'ordre d'exécution.
- Ne jamais mocker PostgreSQL dans les tests d'intégration : le mock (store en mémoire) est réservé aux
  tests unitaires du service et des routes.

### 4. Architecture et code

- Couches du backend, dépendances orientées vers le domaine uniquement :
  - `src/domain/` : règles métier **pures** (validation, prix, règles de réservation/annulation, erreurs,
    horloge). Aucun import d'Express, de `pg` ni de `process.env` (hors `clock.ts`). Cible de StrykerJS.
  - `src/application/` : cas d'usage (`ReservationService`) et ports (interfaces de dépôt / transaction).
    Orchestre l'ordre des contrôles du §6.4, ne contient pas de SQL.
  - `src/infrastructure/` : adaptateurs PostgreSQL (requêtes paramétrées `$1`, transactions,
    `SELECT … FOR UPDATE`) implémentant les ports.
  - `src/http/` : routes Express minces (parsing → service → statut HTTP), sérialisation des erreurs par
    `errorHandler` ; aucune règle métier dans une route.
- Erreurs métier : uniquement `AppError.of('<CODE du contrat>', message)` ; jamais de trace technique renvoyée.
- Montants en **centimes entiers** ; arrondi half-up appliqué **une seule fois** au total ; jamais de prix
  reçu du client.
- Contrôles sensibles à la concurrence (stock, limite de 5) dans la **même transaction** que l'écriture,
  après verrouillage de la ligne `events` (`FOR UPDATE`) ; toute erreur ⇒ `ROLLBACK`, aucun effet de bord.
- SOLID et Clean Code **sans surarchitecture** : fonctions courtes et nommées en langage métier, injection
  des dépendances par constructeur/fabrique, pas d'abstraction sans second usage réel (le store en mémoire
  des tests compte comme second usage d'un port). Respecter ESLint, `strict` TypeScript, ESM (`.js` dans
  les imports), style existant (messages d'erreur en français).
- Périmètre : ne modifier que les fichiers nécessaires à la tâche ; pas de dépendance npm ajoutée sans accord.

### 5. Contrôles après chaque modification

Relancer, et ne déclarer une tâche terminée que si tout est vert (sortie réelle citée, jamais supposée) :

```bash
npm --prefix backend run lint
npm --prefix backend run typecheck
npm --prefix backend run build
npm --prefix backend test                 # régression unitaire complète
npm --prefix backend run test:coverage    # couverture >= 80 % (objectif >= 90 %)
npm --prefix backend run test:mutation    # score de mutation >= 85 % sur src/domain
npm run test:integration                  # base isolée (npm run db:test:up) — RG05–RG07, RG10, RG11
npm run test:bdd && npm run test:e2e && npm run test:a11y   # si l'IHM ou le contrat HTTP change (stack démarrée)
```

- Lire le rapport StrykerJS : tout mutant survivant est analysé, puis tué par un test pertinent ou justifié
  (mutant équivalent) dans `reports/mutation.md`.
- Lire les **notes globales** Sonar (pas seulement le Quality Gate) ; aucun secret ni identifiant en dur dans `src/`.
- Avant de déclarer un constat de recette ou de perf, le **reproduire** (commande citée) : une affirmation sans preuve
  n'est pas retenue.
- Ne jamais committer de secret ; ne pas `git commit` / `push` sans demande explicite.
