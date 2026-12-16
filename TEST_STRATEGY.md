# Stratégie de tests — Festival Rush

> Document vivant : il doit évoluer pendant tout le TP (voir §6 Journal d'évolution).
> Les blocs `[À compléter — Mission 1]` sont à remplir par l'équipe avant d'entamer le développement.

**Équipe :** [À compléter — Mission 1]
**Version :** 0.1 — starter

---

## 1. Contexte et risques critiques

Festival Rush est une billetterie : une erreur de calcul, une réservation perdue ou la vente de places
inexistantes a des conséquences financières et d'image importantes, en particulier lors du pic d'ouverture des ventes.

| # | Risque | Impact | Probabilité | Criticité | Mesures de test associées |
|---|---|---|---|---|---|
| R1 | Survente (stock négatif) sous concurrence | [À compléter — Mission 1] | | | |
| R2 | Erreur de calcul du montant (arrondi, remise) | [À compléter — Mission 1] | | | |
| R3 | Paiement refusé laissant une réservation / un stock consommé | [À compléter — Mission 1] | | | |
| R4 | … | [À compléter — Mission 1] | | | |

**Hors périmètre :** [À compléter — Mission 1]

---

## 2. Règles métier sensibles (RG01–RG11) et invariants

| ID | Règle (résumé) | Sensibilité | Valeurs limites / cas clés | Niveaux de tests |
|---|---|---|---|---|
| RG01 | ≤ 5 billets confirmés / client / événement (annulés exclus) | [À compléter — Mission 1] | | |
| RG02 | Quantité entière 1..5, stock suffisant | [À compléter — Mission 1] | | |
| RG03 | `FESTIVAL10` = −10 % sur le brut | [À compléter — Mission 1] | | |
| RG04 | Code inconnu / expiré refusé, valide strictement avant expiration, pas de cumul | [À compléter — Mission 1] | | |
| RG05 | Annulation restitue exactement la quantité, historique conservé | [À compléter — Mission 1] | | |
| RG06 | Double annulation refusée, stock inchangé | [À compléter — Mission 1] | | |
| RG07 | Paiement refusé / réservation rejetée : aucun effet de bord | [À compléter — Mission 1] | | |
| RG08 | Annulation si début ≥ 48 h (heures écoulées) | [À compléter — Mission 1] | | |
| RG09 | Montants serveur en centimes entiers, jamais négatifs, prix non choisi par le client | [À compléter — Mission 1] | | |
| RG10 | Concurrence : ni survente, ni stock négatif, ni dépassement de limite | [À compléter — Mission 1] | | |
| RG11 | Seul le `customerId` propriétaire consulte / annule | [À compléter — Mission 1] | | |

### Invariants (§5.3 du sujet)

- `0 <= availableStock <= capacity`
- `availableStock + Σ quantités CONFIRMED = capacity`
- `Σ quantités CONFIRMED (client, événement) <= 5`
- Montant de chaque réservation cohérent avec les conditions de sa création

Comment chaque invariant est vérifié (requête SQL, test d'intégration, test de charge…) :
[À compléter — Mission 1]

---

## 3. Niveaux de tests

| Niveau | Outil | Périmètre | Ce que ça vérifie | Ce que ça ne garantit pas |
|---|---|---|---|---|
| Unitaire | Vitest | [À compléter — Mission 1] | [À compléter — Mission 1] | [À compléter — Mission 1] |
| Mutation | StrykerJS | [À compléter — Mission 1] | [À compléter — Mission 1] | [À compléter — Mission 1] |
| Intégration | Vitest + Supertest + PostgreSQL | [À compléter — Mission 1] | [À compléter — Mission 1] | [À compléter — Mission 1] |
| BDD | Cucumber.js / Gherkin | [À compléter — Mission 1] | [À compléter — Mission 1] | [À compléter — Mission 1] |
| E2E | Playwright | [À compléter — Mission 1] | [À compléter — Mission 1] | [À compléter — Mission 1] |
| Performance | k6 | [À compléter — Mission 1] | [À compléter — Mission 1] | [À compléter — Mission 1] |
| Qualité statique | ESLint / Sonar | [À compléter — Mission 1] | [À compléter — Mission 1] | [À compléter — Mission 1] |

Choix du niveau pertinent pour chaque règle (pyramide, justification) : [À compléter — Mission 1]

---

## 4. Stratégie de données et horloge `FESTIVAL_NOW`

- **Fixtures communes** : rechargées par `docker compose exec -T backend npm run db:reset` (jamais exposé en HTTP).
- **Horloge métier** : `FESTIVAL_NOW` (défaut `2030-06-01T10:00:00Z`), injectée dans la logique métier ;
  aucun test ne dépend de l'heure réelle.
- **Isolation des tests d'intégration** (base dédiée, nettoyage, ordre) : [À compléter — Mission 1]
- **Jeux de données de valeurs limites** (ex. `boundary-48h`, `EXPIRED10`, `sold-out`, `rush-festival`) : [À compléter — Mission 1]

---

## 5. Automatisation CI et seuils qualité

Pipeline : `.github/workflows/ci.yml` (jobs `backend` et `frontend`).

| Contrôle | Où | Seuil / critère bloquant |
|---|---|---|
| Lint | CI backend + frontend | 0 erreur |
| Build | CI backend + frontend | succès |
| Tests unitaires + couverture | CI | ≥ 80 % [À confirmer — Mission 1] |
| Mutation (StrykerJS) | local / CI | ≥ 85 % sur le périmètre métier [À confirmer — Mission 1] |
| Intégration PostgreSQL | CI backend | 100 % verts |
| BDD / E2E | [À compléter — Mission 1] | |
| Performance k6 | [À compléter — Mission 1] | `http_req_failed < 1 %`, `p(95) < 500 ms` |
| Sonar Quality Gate | [À compléter — Mission 1] | Réussi, duplication ≤ 3 %, A/A/A, hotspots revus |

Critères de décision de mise en production : [À compléter — Mission 1]

---

## 6. Journal d'évolution

| Date | Auteur | Changement | Raison |
|---|---|---|---|
| 2026-12-16 | starter | Création du gabarit | — |
| | | [À compléter au fil du TP] | |
