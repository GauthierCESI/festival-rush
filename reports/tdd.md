# Rapport TDD — Missions 2 et 3

Cycle imposé : **RED** (test écrit d'abord, échec constaté pour la bonne raison) → **GREEN** (code minimal) →
**REFACTOR** (suite complète verte). Règles de l'agent : `CLAUDE.md` §« Règles TDD et contraintes agent IA ».

## 1. Cycle manuel (Mission 2) — À RÉALISER PAR L'ÉQUIPE, SANS IA

> ⚠️ **Non réalisé à ce jour.** Le sujet interdit de déléguer ce cycle à l'IA : il doit être fait par les deux membres
> de l'équipe, au clavier, et pouvoir être montré au formateur. Cette section est un cadre à remplir.

Proposition de règle (petite, pure, déjà spécifiée) : **arrondi de la remise** `roundHalfUpPercent` (§5.1) refait en
kata dans un fichier séparé `backend/tests/unit/kata/` + `backend/src/domain/kata/`, avec un commit par étape :

| Étape | Commande | Preuve à coller (sortie courte) | Commit |
|---|---|---|---|
| RED — `4995 × 10 % → 500` (le demi-centime monte) | `npm --prefix backend test -- tests/unit/kata` | _ex. `AssertionError: expected 499 to be 500`_ | `test(kata): RED …` |
| GREEN — code minimal | idem | _`Tests 1 passed`_ | `feat(kata): GREEN …` |
| RED — `9990 × 10 % → 999` (pas d'arrondi parasite) | idem | | |
| GREEN | idem | | |
| REFACTOR — nommage / constantes, suite verte | `npm --prefix backend test` | | `refactor(kata): …` |

Points à savoir expliquer à l'oral : pourquoi l'échec RED est « le bon » échec, pourquoi on arrondit une seule fois sur
le total (§5.1), pourquoi l'arithmétique entière évite les erreurs de flottant.

## 2. Cycles assistés par l'IA (Mission 3) — preuves du 18/12/2026

L'agent a suivi `CLAUDE.md` : test d'abord, exécution, échec observé, code minimal, puis régression complète.
Sorties réelles (extraits) :

### Cycle A — Devis serveur pour afficher le prix total avant confirmation (F02, RG03, RG09)

Défaut d'origine : l'écran n'affichait qu'un « sous-total estimé, hors remise » alors que F02 exige le total avant
confirmation. Décision C1 de `REQUIREMENTS.md`.

| # | Test écrit (RED) | Échec observé | Code minimal (GREEN) | Résultat |
|---|---|---|---|---|
| A1 | `validation.test.ts` — `validateQuoteInput` extrait `eventId/quantity/promoCode`, refuse `0`, `6`, `"2"`, code vide | `Tests 8 failed` — `(0 , validateQuoteInput) is not a function` | `validateQuoteInput` + `extractQuoteFields` réutilisé par `validateCreateReservationInput` (pas de duplication) | `Tests 92 passed` |
| A2 | `reservationService.test.ts` — `quoteReservation` : 4995×2 + FESTIVAL10 → 8991 ; aucun effet de bord ; `transactionCount === 0` ; EXPIRED10 et borne exacte d'expiration → 422 | `Tests 7 failed` — `service.quoteReservation is not a function` | Méthode `quoteReservation`, lectures sans verrou `findEvent` / `findPromoCode` sur le port `ReservationStore` | `Tests 48 passed` |
| A3 | `app.test.ts` — `POST /api/reservations/quote` → 200, prix client ignoré, 404/422/400 | `Tests 2 failed` — `expected 404 to be 200` | Route Express mince | `Tests 47 passed` |
| A4 | `reservations.integration.test.ts` (PostgreSQL réel) — devis sans écriture, tarif courant vs montant figé | (route déjà présente : test de non-régression sur vraie base) | — | `Tests 55 passed` |
| A5 | `EventDetailView.spec.ts` — total remisé affiché, frappes regroupées (1 appel), code refusé bloque « Réserver », panne réseau non bloquante | `Tests 5 failed` (`expected "spy" to be called 1 times, but got 0 times`) | Composable `useReservationQuote` (debounce 300 ms, réponse obsolète ignorée) | `Tests 92 passed` |

REFACTOR : `discountPercentFor` prend désormais une fonction de lecture du code promo (utilisée par la transaction et
par le devis) ; `selectPromoCode` partagé dans l'adaptateur PostgreSQL. Suite complète : backend 304, frontend 93, verts.

### Cycle B — Identifiant codé en dur (Sonar S6698, sécurité)

| # | RED | Échec | GREEN | Résultat |
|---|---|---|---|---|
| B1 | `pool.test.ts` — `createPool()` lève si `DATABASE_URL` est absente, vide ou blanche | `3 failed — expected [Function] to throw an error` | `databaseUrlFromEnv()` sans valeur par défaut | `306 passed`, Sonar sécurité **E → A** |

Le test précédent « retombe sur la base locale par défaut » **exigeait** la faille : il a été remplacé (changement
d'exigence de sécurité, documenté C4), pas affaibli.

### Cycle C — Accessibilité (WCAG 2.5.3, 2.4.3) et ergonomie des réservations

| # | RED | Échec observé | GREEN |
|---|---|---|---|
| C1 | `EventsView.spec.ts` — le nom accessible du lien contient son texte visible | `expected 'Voir : Jazz Sunset' to contain 'Voir le détail'` | fonction `ctaLabel()` partagée texte/aria-label |
| C2 | `EventDetailView.spec.ts` — focus sur le message après refus / succès ; pas de devis relancé si seul le stock change | `3 failed` | `ref` + `focus()` après `nextTick` ; watch sur la saisie sérialisée |
| C3 | `ReservationsView.spec.ts` — confirmation avant annulation, nom et date de l'événement, repli si `listEvents` échoue | `6 failed` | étape de confirmation + chargement des événements |

## 3. Ce que l'humain a vérifié / doit pouvoir expliquer

- Les assertions portent sur les **exigences** (montants exacts, absence d'effet de bord en base, codes du contrat),
  pas sur des détails d'implémentation.
- Deux tests existants ont été modifiés : l'annulation passe par la confirmation (C3) et le test de repli `DATABASE_URL`
  (B1). Dans les deux cas l'exigence a changé ; aucune assertion n'a été supprimée ni affaiblie.
- Limite : l'historique Git du Jour 1 regroupe RG01–RG11 dans un seul commit (`e3c07e9`) ; les étapes RED/GREEN de ce
  premier développement ne sont pas prouvables a posteriori. Les cycles ci-dessus, eux, le sont.
