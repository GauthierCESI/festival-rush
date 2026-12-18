# Rapport qualité — Mission 6 (revue, Sonar, SOLID / Clean Code)

## 1. Analyse Sonar réelle (SonarQube Community, Docker local, 18/12/2026)

Le Jour 1 n'avait **pas** exécuté Sonar (indicateurs « équivalents » mesurés à la main). L'analyse a été lancée pour de bon :

```bash
docker run -d --name festival-rush-sonar -p 127.0.0.1:9000:9000 sonarqube:community
npm run test:coverage
docker run --rm -e SONAR_HOST_URL=http://host.docker.internal:9000 -e SONAR_TOKEN=<jeton> \
  -v "$PWD:/usr/src" sonarsource/sonar-scanner-cli -Dsonar.qualitygate.wait=true
```

| Indicateur | Objectif | 1ʳᵉ analyse | Après correction |
|---|---|---|---|
| Quality Gate | Réussi | Réussi | **Réussi** |
| Couverture | ≥ 80 % | 97,9 % | **97,9 %** |
| Duplication | ≤ 3 % | 0,0 % | **0,0 %** |
| Fiabilité (bugs) | A | A (0) | **A (0)** |
| Maintenabilité (code smells) | A | A (0) | **A (0)** |
| **Sécurité (vulnérabilités)** | A | **E (1 BLOQUANTE)** | **A (0)** |
| Security Hotspots revus | 100 % | A (0 hotspot) | **A (0 hotspot)** |
| Lignes de code | — | 1 885 | 1 891 |

### Alerte corrigée : `secrets:S6698` (BLOQUANT)

`backend/src/infrastructure/db/pool.ts:3` contenait `DEFAULT_DATABASE_URL = 'postgres://festival:festival@…'` : un
mot de passe dans le code source, utilisé en repli silencieux si `DATABASE_URL` manquait. **Correction TDD**
(`reports/tdd.md`, cycle B) : `DATABASE_URL` est obligatoire et le démarrage échoue avec un message explicite.
Re-mesure : sécurité **E → A**.

Remarque : le Quality Gate était « réussi » malgré une sécurité notée E. Le gate par défaut (*Sonar way*) ne porte que
sur le *nouveau code*. Un gate vert ne suffit donc pas : il faut lire les notes globales.

### Alertes non corrigées (choix assumés)

| Élément | Décision |
|---|---|
| Mots de passe `festival` dans `docker-compose.yml`, `.env.example`, `ci.yml` | Hors `sonar.sources`, valeurs **de TP** surchargées par `.env`. Acceptable pour l'environnement de test, à remplacer par des secrets en production. |
| `customerId` sans authentification | Exigé par le sujet (RG11 : filtrage métier, pas sécurité). |

## 2. Revue du code généré par l'IA

| Axe | Constat | Action | Mesure |
|---|---|---|---|
| SRP / couches | `domain` pur (sans Express ni `pg`), `application` orchestre, `infrastructure` = SQL, `http` = routes minces | Conservé ; le devis F02 réutilise le même calcul (`calculateReservationAmounts`) | 0 duplication Sonar |
| DIP | Le service dépend du port `ReservationStore` (2 implémentations : PostgreSQL et mémoire) | Le port gagne 2 lectures sans verrou (devis) | — |
| Duplication | Risque de recopier la requête promo dans le devis | `selectPromoCode()` partagé, `extractQuoteFields()` partagé par devis et création | 0,0 % |
| Sécurité | Identifiant en dur (S6698) | Corrigé | Sécurité A |
| Robustesse prod | nginx ouvrait une connexion TCP par requête vers Node (26 % de 502 sous stress) | `upstream` + `keepalive` (voir `performance.md`) | 0 % d'erreur |
| Sécurité des tests | Les tests d'intégration vident les tables : risque d'effacer la base de dev | `vitest.integration.config.ts` refuse toute base dont le nom ne finit pas par `_test` | Testé : « Base festival_rush refusée » |
| Surarchitecture évitée | Pas d'ORM, pas de CQRS, pas de port supplémentaire pour le devis (lectures ajoutées au port existant) | — | — |

## 3. Améliorations reprises du Jour 1 (toujours valides)

Extraction de `withPgTransaction` (clone de 10 lignes supprimé), composant `EventMeta.vue` (clone HTML supprimé),
CORS limité à `CORS_ORIGIN` (plus de `*`), `express.json({ limit: '16kb' })` (corps de 17 ko refusé, vérifié en
recette), pool PostgreSQL borné, `x-powered-by` désactivé, `errorHandler` sans trace technique.

## 4. Test instable analysé (1ʳᵉ exécution de la CI GitHub, run `50321036775`)

| Étape | Constat |
|---|---|
| Symptôme | Job `frontend` en échec : `EventDetailView.spec.ts` « ne redemande pas de devis… » → `expected 2 to be 1`. Vert en local (Node 24). |
| Reproduction | Même commande que la CI sous **Node 22** avec couverture : 6 échecs sur 12, jamais les mêmes tests. |
| 1ʳᵉ hypothèse (insuffisante) | Pas d'horloge simulée trop court → helper `settleQuote()` qui vide les minuteurs jusqu'à stabilité. Toujours instable (6/12). |
| Cause réelle | **Fuite entre tests** : des vues montées par des tests précédents n'étaient jamais démontées ; leur minuteur de devis réel (300 ms) appelait le mock `quoteReservation` pendant le test suivant. Échec dépendant de la vitesse de la machine. |
| Correction | `enableAutoUnmount(afterEach)` dans `frontend/src/__tests__/setup.ts` : chaque composant est démonté, ce qui annule son minuteur (`onScopeDispose`). Aucune assertion modifiée, aucune relance automatique ajoutée. |
| Vérification | 0 échec sur 20 exécutions (15 × Node 22 + couverture, 5 × Node 24). |

## 5. Contrôles automatiques (état final)

`npm run lint` 0 erreur 0 avertissement · `npm run typecheck` (backend, frontend, BDD, E2E) 0 erreur · `npm run build` OK.
