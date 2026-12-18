# Rapport mutation & couverture — Mission 4

Commandes : `npm run test:coverage` (Vitest v8, LCOV) et `npm run test:mutation` (StrykerJS 9, runner Vitest).
Rapports générés (non versionnés) : `backend/coverage/`, `frontend/coverage/`, `backend/reports/mutation/index.html`
et `mutation.json` — publiés aussi comme artefacts CI (`backend-coverage`, `frontend-coverage`, `mutation-report`).

## 1. Couverture (mesure du 18/12/2026)

| Périmètre | Tests | Lignes | Branches | Fonctions | Objectif |
|---|---:|---:|---:|---:|---|
| Backend `backend/src` | 306 | 99,66 % | 98,02 % | 100 % | ≥ 80 % |
| Frontend `frontend/src` | 100 | 99,74 % | 96,59 % | 97,95 % | ≥ 80 % |
| Sonar (tout `backend/src` + `frontend/src`, sans exclusion) | — | **97,9 %** | — | — | ≥ 80 % |

Exclusions Vitest (inchangées depuis le starter) : `server.ts` et `reset.ts` (points d'entrée processus, couverts par
l'intégration/E2E) et `types.ts` (aucun code exécutable). Sonar ne les exclut pas, d'où 97,9 % au lieu de 99,7 %.

## 2. Périmètre de mutation

| Version | `mutate` | Pourquoi |
|---|---|---|
| Jour 1 | `src/domain/**` sauf `types.ts` | Règles pures : validation, tarification, promotion, réservation, annulation |
| **Jour 2** | + `src/application/reservationService.ts` | L'**ordre des contrôles** §6.4 et la composition des règles vivent dans le cas d'usage : ils n'étaient pas mutés |

Le périmètre a été **élargi**, jamais réduit : aucun mutant n'a été retiré pour améliorer un score.

## 3. Résultats comparés

| Exécution | Mutants | Tués | Survivants | Score |
|---|---:|---:|---:|---:|
| Jour 1, domaine seul (rejoué le 18/12) | 208 | 208 | 0 | 100 % |
| Jour 2, domaine + service, **avant** renforcement | 256 | 253 | **3** | 98,83 % |
| Jour 2, domaine + service, **après** renforcement | 256 | 256 | 0 | **100 %** |

## 4. Mutants survivants analysés (Jour 2)

Les 3 survivants sont de même nature : `StringLiteral` remplaçant le message d'erreur par une chaîne vide.

| # | Emplacement | Mutation | Pourquoi il survivait |
|---|---|---|---|
| S1 | `reservationService.ts:53` (création) | `AppError.of('EVENT_NOT_FOUND', \`Événement introuvable : ${id}.\`)` → `AppError.of('EVENT_NOT_FOUND', '')` | Les tests vérifiaient le **code** (`EVENT_NOT_FOUND`) mais jamais le message |
| S2 | `reservationService.ts:72` (devis) | idem sur le devis | idem |
| S3 | `reservationService.ts:93` (annulation) | `RESERVATION_NOT_FOUND` avec message vide | idem |

**Assertion manquante :** le contrat §6.4 impose un message « compréhensible ». Un message vide est un vrai défaut que
la suite aurait laissé passer. **Amélioration :** le helper `expectError` des tests du service vérifie désormais que
`message.trim().length > 10`. Les 3 mutants sont tués et aucun test n'a été affaibli.

## 5. Mutants tués significatifs (pourquoi ils sont détectés)

| Mutation | Règle | Test qui la tue |
|---|---|---|
| `reservationRules.ts` : `startsAt − now < 48 h` → `<=` | RG08 | annulation de `boundary-48h` à **exactement** 48 h (autorisée) |
| `reservationRules.ts` : `now >= expiresAt` → `>` | RG04 | `FESTIVAL10` refusé à l'instant exact `2030-06-30T00:00:00Z` |
| `pricing.ts` : `+ HALF_PERCENT_BASE` → `−` | RG03/§5.1 | `roundHalfUpPercent(4995, 10) === 500` (499,5 → 500) |
| `reservationRules.ts` : cumul `> 5` → `>= 5` | RG01 | cumul `2 + 3 = 5` accepté |
| `validation.ts` (Jour 1, mutant équivalent supprimé par refactoring) | RG02 | `typeof value !== 'number'` redondant avec `Number.isInteger` : garde retirée, 4 mutants inutiles disparus |

## 6. Limites de l'outil

- Stryker **ne permute pas l'ordre des instructions** : l'ordre des contrôles §6.4 est garanti par des tests de priorité
  explicites (`app.test.ts`, intégration « ordre exact des contrôles »), pas par la mutation.
- La mutation ne couvre pas le SQL ni la concurrence réelle (verrous `FOR UPDATE`) : ce sont les tests d'intégration
  PostgreSQL et les tirs k6 qui les couvrent.
- Elle ne détecte pas une exigence oubliée : le défaut F02 (prix total non affiché) avait un score de mutation de 100 %.
