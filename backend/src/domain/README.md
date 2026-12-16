# `src/domain/` — cœur métier

Ce dossier contient **uniquement du code métier pur** : pas d'Express, pas de `pg`,
pas de `process.env` hors `clock.ts`, pas de `new Date()` (utiliser le `Clock` injecté).
C'est la cible de StrykerJS (`npm run test:mutation` mute `src/domain/**/*.ts`, sauf `types.ts`).

## Modules

| Module                | Règles                       | Responsabilité                                                                                     |
| --------------------- | ---------------------------- | -------------------------------------------------------------------------------------------------- |
| `clock.ts`            | RG04, RG08 (horloge)         | Horloge injectable (`Clock`, `createClock` lisant `FESTIVAL_NOW`, `createFixedClock`). Seul module autorisé à lire `process.env`. |
| `errors.ts`           | contrat §6.3                 | `ErrorCode`, `ERROR_STATUS_BY_CODE`, `AppError.of(code, message)`, `isAppError`.                   |
| `types.ts`            | —                            | DTO (`EventDto`, `ReservationDto`, `PromoCodeRecord`), `PaymentOutcome`, `ReservationStatus`, port `EventRepository`. Exclu de StrykerJS (types seuls). |
| `validation.ts`       | RG02, RG09, RG11             | Validation des entrées (`400 INVALID_INPUT`) : `customerId`, quantité entière `[1..5]`, `promoCode`, `paymentOutcome` ; extraction des seuls champs autorisés (prix client ignoré). |
| `pricing.ts`          | RG03, RG09                   | Sous-total, remise half-up appliquée une seule fois, total en centimes entiers.                    |
| `reservationRules.ts` | RG01, RG02, RG04, RG06–RG08  | Code promo (inconnu/expiré, `now < expiresAt`), limite de 5 billets confirmés, stock, paiement refusé, annulation (déjà annulée, ≥ 48 h écoulées). |

Règles hors domaine pur : l'ordre des contrôles §6.4, la restitution du stock (RG05), l'absence
d'effet de bord (RG07) et l'atomicité sous concurrence (RG10, transaction + `SELECT … FOR UPDATE`)
sont orchestrés par `src/application/reservationService.ts` ; la persistance et le filtrage par
client (RG11) vivent dans `src/infrastructure/repositories/pgReservationStore.ts`.

## Conventions

- Montants **toujours en centimes entiers** (`number`), jamais de flottants en euros.
- Dates comparées via `clock.now()` ; les fixtures datent de juin 2030 et `FESTIVAL_NOW`
  vaut `2030-06-01T10:00:00Z` par défaut.
- Le repository (accès PostgreSQL) est injecté : le domaine ne dépend que d'interfaces.
