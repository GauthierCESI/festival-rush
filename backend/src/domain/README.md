# `src/domain/` — cœur métier

Ce dossier contient **uniquement du code métier pur** : pas d'Express, pas de `pg`,
pas de `process.env` hors `clock.ts`, pas de `new Date()` (utiliser le `Clock` injecté).
C'est la cible de StrykerJS (`npm run test:mutation` mute `src/domain/**/*.ts`, sauf `types.ts`).

## Fourni par le starter

| Fichier      | Rôle                                                                 |
| ------------ | -------------------------------------------------------------------- |
| `clock.ts`   | Horloge injectable (`Clock`, `createClock`, `createFixedClock`).     |
| `errors.ts`  | Contrat d'erreur (`ErrorCode`, `AppError`, statuts HTTP associés).   |
| `types.ts`   | DTO (`EventDto`, `ReservationDto`…), `PaymentOutcome`, ports.        |

## À ajouter en TDD (Missions 2 & 3)

Chaque module naît d'un test rouge dans `tests/unit/domain/` (RED → GREEN → REFACTOR).
Découpage suggéré (libre à vous de l'adapter) :

| Module suggéré              | Règles   | Responsabilité                                                        |
| --------------------------- | -------- | --------------------------------------------------------------------- |
| `pricing.ts`                | RG01–RG03 | Sous-total, remise, total en centimes (arrondis, bornes).             |
| `promoCode.ts`              | RG04–RG05 | Validation d'un code promo (existence, expiration via `Clock`).       |
| `reservationRules.ts`       | RG06–RG08 | Quantité 1–5, limite par client, stock disponible.                    |
| `cancellation.ts`           | RG09–RG10 | Annulation : déjà annulée, fenêtre d'annulation (48 h, via `Clock`).  |
| `reservationService.ts`     | RG11      | Orchestration + contrôle de concurrence (transaction / verrou).       |

> Référez-vous à l'énoncé pour le libellé exact de chaque règle RG01–RG11.
> Les erreurs métier se lèvent avec `AppError.of('CODE', 'message')`.

## Conventions

- Montants **toujours en centimes entiers** (`number`), jamais de flottants en euros.
- Dates comparées via `clock.now()` ; les fixtures datent de juin 2030 et `FESTIVAL_NOW`
  vaut `2030-06-01T10:00:00Z` par défaut.
- Le repository (accès PostgreSQL) est injecté : le domaine ne dépend que d'interfaces.
