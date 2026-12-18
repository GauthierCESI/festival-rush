# Festival Rush — backend

API Express + TypeScript (ESM) + PostgreSQL. **Starter** du TP : les règles métier
RG01–RG11 (tarification, codes promo, réservation, annulation, concurrence) sont
à écrire en TDD dans `src/domain/` (voir `src/domain/README.md`).

## Scripts

| Commande                   | Effet                                                                 |
| -------------------------- | --------------------------------------------------------------------- |
| `npm run dev`              | Serveur en watch (tsx), port `3000`.                                  |
| `npm run build` / `start`  | Compile vers `dist/` puis lance `node dist/server.js`.                |
| `npm run db:reset`         | Réinitialise la base aux fixtures (JS compilé, utilisé dans Docker).  |
| `npm run db:reset:dev`     | Idem en local sans build (tsx).                                       |
| `npm run lint`             | ESLint (flat config, typescript-eslint).                              |
| `npm test`                 | Tests unitaires (Vitest + Supertest), **sans base de données**.       |
| `npm run test:coverage`    | Idem + couverture v8 (`coverage/` : text, lcov, html).                |
| `npm run test:integration` | Tests d'intégration contre un vrai PostgreSQL (`DATABASE_URL`).       |
| `npm run test:mutation`    | StrykerJS sur `src/domain/**/*.ts` (rapport `reports/mutation/`).     |

## Variables d'environnement

- `DATABASE_URL` **obligatoire** (aucune valeur par défaut : pas d'identifiant codé en dur, Sonar S6698). Fournie par `docker-compose.yml` ; en local, ex. `DATABASE_URL=postgres://festival:festival@localhost:5433/festival_rush_test`.
- `FESTIVAL_NOW` — horloge métier figée (défaut `2030-06-01T10:00:00Z`)
- `PORT` (défaut `3000`)

## Démarrage et données

Au démarrage, le schéma est créé s'il n'existe pas et les fixtures ne sont insérées
**que si la table `events` est vide** : un redémarrage ne réinitialise jamais la base.
Pour revenir à l'état initial : `npm run db:reset` (jamais exposé en HTTP).

## Arborescence

```
src/
  domain/          clock.ts, errors.ts, types.ts (+ modules métier TDD)
  http/            createApp(deps), routes, middleware d'erreur
  infrastructure/  db/ (pool, schéma, fixtures, seed, reset) + repositories/
  server.ts        bootstrap (pool, seed, listen)
tests/
  unit/            domaine + HTTP (Supertest, repository en mémoire)
  integration/     *.integration.test.ts (PostgreSQL réel)
```
