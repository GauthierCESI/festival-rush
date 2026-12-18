# Anomalies — Festival Rush

Statuts : **Corrigé** (test de non-régression ajouté), **Ouvert**, **En attente PO** (décision métier requise).
Sévérité : Bloquant / Majeur / Mineur / Cosmétique.

## 1. Anomalies trouvées sur notre application

| ID | Titre | Sévérité | Origine | Statut | Test de non-régression |
|---|---|---|---|---|---|
| BUG-01 | Le prix total (remise incluse) n'est pas affiché avant confirmation (F02) | Majeur | Revue du sujet | Corrigé | `quoteReservation` (unit, HTTP, intégration), E2E « F02 » |
| BUG-02 | Mot de passe PostgreSQL codé en dur (`secrets:S6698`) | Bloquant (sécurité) | Sonar | Corrigé | `pool.test.ts` « refuse de démarrer si DATABASE_URL est absente » |
| BUG-03 | 26 % de `502` sous stress : épuisement des ports nginx → backend | Majeur | k6 | Corrigé | Tir k6 stress (`THINK=0`) : 0 % d'erreur |
| BUG-04 | Lien « Voir le détail » : nom accessible différent du texte visible (WCAG 2.5.3) | Mineur | axe-core | Corrigé | `EventsView.spec.ts`, `test:a11y` |
| BUG-05 | Anneau de focus à 2,15:1 sur fond clair (WCAG 1.4.11) | Mineur | Calcul de contraste | Corrigé | `test:a11y` « focus contrasté ≥ 3:1 » |
| BUG-06 | Focus perdu après « Réserver », message hors écran sur mobile (WCAG 2.4.3) | Mineur | Recette exploratoire | Corrigé | `EventDetailView.spec.ts`, `test:a11y` |
| BUG-07 | « Mes réservations » affiche des identifiants techniques au lieu du nom de l'événement | Mineur | Recette exploratoire | Corrigé | `ReservationsView.spec.ts` |
| BUG-08 | Annulation irréversible en un seul clic | Mineur | Recette exploratoire | Corrigé | `ReservationsView.spec.ts`, E2E |
| BUG-09 | `.gitignore` excluait `reports/` : les livrables Markdown n'étaient pas versionnés | Majeur (livraison) | Revue du dépôt | Corrigé | `git check-ignore reports/tdd.md` → non ignoré |
| BUG-10 | Route `/api` inconnue ou méthode non prévue : réponse HTML Express (`Cannot PUT /api/reservations`) au lieu d'une erreur JSON | Mineur | Recette exploratoire | **En attente PO** (Q1 de `REQUIREMENTS.md` : aucun code de contrat pour ce cas) | — |

### Fiche type (BUG-03, exemple détaillé)

- **Reproduction** : `db:reset`, puis `docker run --rm -i -e APP_URL=http://host.docker.internal:8080 -e THINK=0 grafana/k6 run - < perf/load-consultation.js`.
- **Attendu** : < 1 % d'erreurs techniques.
- **Observé** : `http_req_failed = 26,08 %` ; nginx : 74 849 × `connect() failed (99: Address not available)`.
- **Cause** : une connexion TCP par requête vers le backend, d'où 28 231 sockets `TIME_WAIT` (toute la plage de ports éphémères).
- **Correction** : `upstream backend_api { keepalive 64; }` dans `frontend/nginx.conf`.
- **Vérification** : même tir, 0 % d'erreur, 5 113 req/s (voir `reports/performance.md`).

## 2. Phase BREAK — anomalies soumises à d'autres équipes / reçues

_Aucune à ce jour : les applications des autres équipes n'étaient pas accessibles au moment de la rédaction._

Modèle à utiliser pour chaque soumission ou réception :

| Champ | Contenu |
|---|---|
| ID / équipe | ex. `EXT-01` — équipe X (soumise) / reçue de l'équipe Y |
| Règle ou exigence | RGxx / Fxx / §6.x |
| Étapes de reproduction | requêtes ou parcours exacts, données utilisées |
| Attendu / observé | avec codes HTTP et corps de réponse |
| Preuve | sortie de commande, capture |
| Sévérité / statut | Bloquant…Cosmétique / soumis, accepté, rejeté, corrigé (+ commit) |
