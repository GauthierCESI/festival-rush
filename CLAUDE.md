# CLAUDE.md — Festival Rush

Guide pour les agents IA travaillant sur ce dépôt. Les exigences de référence sont le sujet du TP
(règles RG01–RG11, contrat §6) et `TEST_STRATEGY.md`.

## Structure du projet

```
backend/     API Node.js / Express / TypeScript (Vitest, Supertest, StrykerJS) — package npm indépendant
frontend/    Vue 3 / TypeScript (Vitest), servi par nginx qui proxifie /api — package npm indépendant
bdd/         Cucumber.js : features Gherkin (fr) + step definitions TypeScript (tsx)
e2e/         Playwright (Chromium)
perf/        k6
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
npm run build
npm test                # unitaires backend + frontend (ou test:backend / test:frontend)
npm run test:coverage
npm run test:mutation   # StrykerJS (backend)
npm run test:integration
npm run test:bdd        # application démarrée, APP_URL=http://localhost:8080
npm run test:e2e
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

## [À compléter — Mission 3 : Règles TDD et contraintes agent IA]

> À rédiger par l'équipe. Points attendus par le sujet :
> - s'appuyer sur les exigences validées plutôt que sur des suppositions ;
> - écrire et exécuter un test pertinent avant d'implémenter une règle ;
> - constater l'échec attendu (RED) puis la réussite (GREEN) ;
> - ne jamais supprimer ou affaiblir une assertion pour masquer un défaut ;
> - respecter conventions, architecture, SOLID et Clean Code sans surarchitecture ;
> - relancer les tests de régression et les contrôles qualité après chaque modification.

[À compléter — Mission 3]
