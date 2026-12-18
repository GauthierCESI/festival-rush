# Décision de livraison — Festival Rush

| Élément | Valeur |
|---|---|
| Commit évalué | **`73b6a57`** sur `main` — https://github.com/GauthierCESI/festival-rush |
| Environnement | Stack Docker Compose locale reconstruite, `db:reset` (détails : `reports/performance.md` §1) |
| Critères | `TEST_STRATEGY.md` §5 « Critères Go / No-Go » |

## 1. État des contrôles (tous exécutés le 18/12/2026)

| Contrôle | Commande | Résultat |
|---|---|---|
| Lint | `npm run lint` | ✅ 0 erreur, 0 avertissement |
| Types | `npm run typecheck` | ✅ backend, frontend, BDD, E2E |
| Build | `npm run build` | ✅ |
| Unitaires + couverture | `npm run test:coverage` | ✅ 306 + 100 tests ; 99,66 % / 99,74 % lignes |
| Mutation | `npm run test:mutation` | ✅ 100 % (256/256), domaine + service |
| Intégration PostgreSQL | `npm run db:test:up && npm run test:integration` | ✅ 55/55 + invariants SQL |
| BDD | `npm run test:bdd` | ✅ 20 scénarios / 124 étapes (BDD01–BDD06 tagués) |
| E2E | `npm run test:e2e` | ✅ 7/7 |
| Accessibilité | `npm run test:a11y` | ✅ 12/12, 0 violation axe |
| Concurrence k6 | `perf/rush-concurrency.js`, `perf/same-customer-concurrency.js` | ✅ 10/90 et 5/95, 0 erreur, invariants OK |
| Charge k6 (100 VUs) | `perf/load-consultation.js` | ✅ p95 13,6 ms, 0 % erreur ; stress 0 % erreur |
| Sonar | SonarQube local | ✅ Quality Gate réussi ; fiabilité, sécurité et maintenabilité **A** ; duplication 0 % ; couverture 97,9 % |
| **CI GitHub Actions** | `.github/workflows/ci.yml`, run `50322421600` | ✅ Les 4 jobs sont verts : `backend` (lint, types, build, unitaires + couverture, intégration PostgreSQL), `frontend`, `acceptance` (stack Docker : BDD, E2E, a11y) et `sonar` (scan sauté : `SONAR_TOKEN` non configuré, analyse locale ci-dessus) |
| Historique CI | run `50321036775` (commit `27f7d7b`) | ❌ Test frontend instable, analysé et corrigé dans `73b6a57` (`reports/quality.md` §4) |

## 2. Défauts résiduels

| ID | Défaut | Impact | Décision |
|---|---|---|---|
| BUG-10 | Route `/api` inconnue → HTML au lieu de JSON | Faible : aucune route du contrat concernée | Accepté, en attente PO (Q1) |
| O1 | Champ client invalide affiché pendant qu'un autre client reste actif | Cosmétique, message explicite présent | Accepté |
| — | Backend mono-processus (~5 100 req/s en stress local) | Aucun au palier de référence | Surveiller ; mise à l'échelle horizontale si besoin |
| — | Recette exploratoire faite par la session de développement | Biais possible | Rejouer avec une session indépendante |
| — | Cycle TDD **manuel** (Mission 2) non réalisé | Pédagogique (pas produit) | À faire par l'équipe |

## 3. Décision

**GO.** Les preuves couvrent les critères bloquants : aucune anomalie bloquante ou majeure ouverte sur
RG01–RG11 et le contrat, invariants démontrés sous concurrence (tests d'intégration, k6 et SQL), qualité de la suite
démontrée (couverture et mutation), parcours BDD/E2E/a11y verts sur une stack fraîche.

La réserve initiale (pipeline GitHub Actions jamais exécutée) est levée : run `50322421600` vert sur `73b6a57`.
Toute régression de la CI sur un commit ultérieur repasse la décision à **NO GO** jusqu'à correction.
Points restant hors produit : Mission 2 (TDD manuel), BUG-10 en attente du PO, Sonar non branché en CI.
