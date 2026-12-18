# Recette exploratoire — Mission 8

## 1. Conditions

| Élément | Valeur |
|---|---|
| Date | 18/12/2026 |
| Cible | `http://localhost:8080` (stack Docker Compose, `db:reset` puis données créées par la recette) |
| Agent | Claude (Claude Code) avec navigateur intégré + `curl` sur l'API publique |
| Entrées données | Cahier des charges (sujet) et URL |
| **Limite d'indépendance** | ⚠️ L'agent est **la même session** que celle qui venait de lire et modifier le code. Biais de confirmation possible. À refaire avec une session neuve sans accès au code (voir §5). |

Les constats ci-dessous sont des **faits reproduits** (commande ou parcours rejoué). Les hypothèses sont signalées comme telles.

## 2. Parcours explorés

| # | Parcours | Résultat observé |
|---|---|---|
| P1 | Accueil → événement complet | Badge « Complet », « 0 / 0 », bouton désactivé ✔ |
| P2 | Saisie client invalide « Bob Martin » dans l'en-tête, puis réservation | Erreur affichée sous le champ ; la réservation reste au nom du dernier client valide (« Réservation au nom de alice ») ✔ (voir O1) |
| P3 | 5 billets + `festival10` (minuscules) | Refusé **avant** soumission (« Code promo inconnu ou expiré »), bouton désactivé ✔ |
| P4 | 5 billets + `FESTIVAL10` | Total affiché avant confirmation : 249,75 − 24,98 = **224,77 €** (2 497,5 cts arrondis à 2 498) ✔ |
| P5 | **Double-clic** sur « Réserver » | 1 seule réservation créée (API : `1 réservation(s) [(5, 22477, 'CONFIRMED')]`) ; stock 494 → 489 ✔ |
| P6 | 6ᵉ billet pour le même client | « Limite de 5 billets par client et par événement dépassée. (CUSTOMER_LIMIT_EXCEEDED) » ✔ |
| P7 | Paiement refusé sur mobile (375 × 812) | Refus correct mais **focus perdu** et message hors écran → BUG-06 |
| P8 | « Mes réservations » | Événement désigné par son identifiant technique, annulation en un clic → BUG-07, BUG-08 |
| P9 | Mobile : accueil / détail / réservations | Pas de débordement horizontal (`scrollWidth = 375`) ✔ |

## 3. Sondes API (saisies invalides, répétitions)

| Requête | Attendu (contrat) | Observé |
|---|---|---|
| `customerId` de 64 / 65 caractères | 201 / 400 | 201 / 400 ✔ |
| `customerId` `-abc`, `élodie`, `Alice` | 400 | 400 ✔ |
| `paymentOutcome: "ACCEPTED"` ; `eventId: 42` ; `promoCode: null` | 400 | 400 ✔ |
| JSON tronqué ; corps `[1,2]` ; corps `null` ; sans `Content-Type` | 400 JSON | 400 `INVALID_INPUT` ✔ |
| Corps de 17 ko | 400 | 400 ✔ |
| `__proto__` dans le corps | pas de pollution | 400 (quantity absente) ✔ |
| Ordre : promo inconnue sur `sold-out` + `declined` | 422 promo | 422 ✔ ; sans promo → 409 stock (avant paiement) ✔ |
| 6 × 1 billet même client (séquentiel) | 5 × 201 puis 409 | `201 201 201 201 201 409` ✔ |
| Double annulation | 200 puis 409, stock restitué une fois | ✔ (stock revenu à 30/30) |
| `quantity: 2.0`, `1e0` | ? | 201 — question Q2 au PO (pas un défaut) |
| `promoCode: " FESTIVAL10 "` (espaces) via API | 422 | 422 ✔ (l'IHM, elle, retire les espaces — C2) |
| `PUT /api/reservations`, `GET /api/inconnue` | réponse JSON | **HTML Express `Cannot PUT …`** → BUG-10 |

Erreur de l'agent, corrigée : une première série de sondes avait reçu des `400` HTML de **nginx**. La cause était un
en-tête `Content-Type` mal formé par le script lui-même (variable zsh non découpée). La série a été rejouée
correctement : ce n'était pas un défaut de l'application. Cet incident illustre pourquoi une affirmation de l'IA doit
être reproduite avant d'être retenue.

## 4. Anomalies retenues (détail dans `reports/bugs/`)

BUG-06 (focus perdu, P1), BUG-07 (identifiants techniques, P2), BUG-08 (annulation sans confirmation, P2),
BUG-10 (routes inconnues en HTML, ouvert). Observation O1 (P3, non corrigée) : quand le champ client de l'en-tête
contient une valeur invalide, l'écran continue au nom du client précédent. Un message l'indique, mais les deux
valeurs coexistent à l'écran.

## 5. Recommandation

Rejouer cette recette avec une **session indépendante**, à qui l'on donne uniquement le sujet et l'URL, sans le code,
puis comparer ses constats avec ceux-ci. Les constats de cette nouvelle session devront eux aussi être reproduits avant
d'être retenus.
