# REQUIREMENTS — Festival Rush

Référentiel des exigences **validées** utilisées pour développer et tester l'application.
Source de vérité, dans l'ordre : le sujet du TP (§4 à §6), ce fichier (clarifications), puis `TEST_STRATEGY.md`.

> Règle de travail (voir `CLAUDE.md`) : l'IA peut proposer des exemples et repérer des ambiguïtés, mais **ne décide pas**
> du besoin métier. Toute question ci-dessous marquée « ouverte » doit être tranchée par le Product Owner (le formateur)
> avant d'être codée.

## 1. Contrat initial (résumé, détail dans le sujet)

| Réf. | Exigence | Tests qui la vérifient |
|---|---|---|
| F01 | Lister les événements : nom, date, prix unitaire, places restantes, réservable ou non ; événement complet identifiable sans ambiguïté | `EventsView.spec.ts`, E2E « F01 », BDD santé |
| F02 | Réserver : événement, quantité, code promo facultatif, `customerId` fictif conservé pendant la navigation ; **prix total connu avant confirmation**, calculé par le serveur | `reservationService.test.ts` (quoteReservation), `EventDetailView.spec.ts`, E2E « F02 », BDD01/03 |
| F03 | Paiement simulé accepté/refusé ; refus = message clair, aucune réservation ni stock consommé | BDD04, E2E « F03 », intégration RG07 |
| F04 | Consulter ses réservations (confirmées/annulées, montant enregistré) et annuler ; refus expliqué | BDD05/06, E2E « F02/F03/F04 » et « F04 » |
| F05 | Interface utilisable sans client HTTP, desktop + mobile, chargements/erreurs visibles, actions invalides évitées | E2E mobile, `test:a11y` |
| RG01–RG11 | Règles métier §5 | Matrice détaillée dans `TEST_STRATEGY.md` §2 |
| §6 | Contrat API (routes, formes JSON, codes d'erreur, ordre des contrôles) | `app.test.ts`, intégration, BDD |

## 2. Exemples concrets (Mission 7 — atelier « exemples » avant Gherkin)

Exemples rédigés à partir des règles puis traduits en scénarios `bdd/features/reservations.feature` (tags `@BDD01`…`@BDD06`).

| ID | Exemple concret (langage métier) | Résultat attendu |
|---|---|---|
| BDD01 | Alice réserve 2 billets Summer (49,95 €), paiement accepté, sans code | Confirmée, 99,90 €, stock −2 |
| BDD02 | Alice demande 0, 6, −1, 1,5, « 2 » (texte) ou aucun billet | Refus « saisie invalide », rien ne change |
| BDD02 | Alice demande 1 billet pour « Concert complet » | Refus « stock insuffisant », rien ne change |
| BDD03 | Alice réserve 1 puis 2 billets avec `FESTIVAL10` | 44,95 € (remise 5,00 € : 4,995 → 5,00) et 89,91 € (remise 9,99 €) |
| BDD04 | Alice réserve 2 billets, paiement refusé | Refus « paiement refusé », aucune réservation, stock inchangé |
| BDD05 | Alice annule exactement 48 h avant Boundary Festival | Annulée, places restituées une seule fois ; 2ᵉ annulation refusée |
| BDD06 | Alice annule 47 h avant Last Minute Show ; Bob tente d'annuler la réservation d'Alice | Refus « délai dépassé » ; refus « introuvable » (pas de fuite d'existence) |

## 3. Clarifications retenues par l'équipe

| # | Sujet | Décision | Justification |
|---|---|---|---|
| C1 | Afficher le prix total avant confirmation (F02) sans que le client calcule un prix | Ajout de la route **`POST /api/reservations/quote`** `{eventId, quantity, promoCode?}` → `200 {eventId, quantity, unitPriceCents, subtotalCents, discountCents, totalCents, promoCode}`. Lecture seule, aucun effet de bord, ne vérifie ni stock ni limite client (indicatif). Erreurs : `400 INVALID_INPUT`, `404 EVENT_NOT_FOUND`, `422 INVALID_PROMO_CODE`. | Le §6.2 autorise les routes utiles à l'interface sans changer le contrat commun ; le calcul reste 100 % serveur (RG09) et est **recalculé** à la création. |
| C2 | Code promo saisi avec espaces dans l'IHM | L'IHM retire les espaces avant envoi ; l'API, elle, compare exactement (sensible à la casse et aux espaces). | RG04 : codes sensibles à la casse ; l'API ne « devine » pas. |
| C3 | Annulation depuis l'IHM | Confirmation explicite en deux temps (« Annuler » puis « Confirmer l'annulation »). | Action irréversible (F05 : éviter les actions involontaires). Pas d'impact API. |
| C4 | `DATABASE_URL` | Obligatoire, plus de valeur par défaut contenant des identifiants. | Vulnérabilité Sonar S6698 (voir `reports/quality.md`). |

## 4. Questions ouvertes pour le Product Owner

| # | Question | Comportement actuel | Proposition |
|---|---|---|---|
| Q1 | Une route `/api/...` inconnue (ou une méthode non prévue) doit-elle renvoyer une erreur JSON ? Le contrat §6.4 ne liste aucun code pour ce cas. | Réponse HTML d'Express `404 Cannot GET /api/...` (anomalie BUG-10). | `404` avec `{"error":{"code":"NOT_FOUND",...}}` — **nouveau code**, donc à valider avant implémentation. |
| Q2 | `quantity: 2.0` ou `1e0` (nombres JSON de valeur entière) sont-ils valides ? | Acceptés (après `JSON.parse`, ils valent exactement 2 et 1). | Conserver : le contrat dit « nombre JSON entier », pas « littéral sans décimale ». |
| Q3 | Faut-il masquer le bouton « Annuler » quand l'événement est à moins de 48 h ? | Bouton affiché, refus expliqué après clic (`CANCELLATION_CLOSED`). | Le frontend ne connaît pas l'horloge métier `FESTIVAL_NOW` : exposer l'information côté API serait un ajout de contrat. |
| Q4 | Nouvelles exigences du Jour 2 | Aucune reçue au moment de la rédaction. | À ajouter ici, avec leur clarification, dès communication. |

## 5. Exigences complémentaires annoncées pendant le TP

_Aucune à ce jour._ Chaque nouvelle exigence sera ajoutée ici avec : énoncé, exemples, décision, tests associés, date.
