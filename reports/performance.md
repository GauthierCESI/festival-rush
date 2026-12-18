# Rapport performance, charge et concurrence — Mission 10

## 1. Environnement (identique pour toutes les mesures)

| Élément | Valeur |
|---|---|
| Machine | Apple M3, 8 cœurs, 16 Go, macOS ; Docker Engine 28.3.3 (OrbStack) |
| Application | `docker compose` : postgres:16-alpine, backend Node 22 (1 processus), nginx 1.27 (frontend + proxy `/api`) |
| Générateur | `grafana/k6` (image Docker) **sur la même machine** (biais : k6 consomme du CPU partagé) |
| Données | `db:reset` avant chaque tir (fixtures §6.5) ; horloge `FESTIVAL_NOW=2030-06-01T10:00:00Z` |

## 2. Expérience 1 — Charge de consultation (`perf/load-consultation.js`)

Profil : 0 → 20 → 50 → **100 VUs** (20 s par marche), palier 60 s à 100 VUs, descente 10 s. Chaque itération :
`GET /api/events` puis `GET /api/events/:id`, avec 1 s de réflexion. Variante **stress** : `THINK=0` (boucle fermée).
Seuils : `p(95) < 500 ms`, `http_req_failed < 1 %`, `checks > 99 %`.

### Mesure initiale

| Scénario | Requêtes | Débit | p95 | p99 | Erreurs | CPU backend / db / nginx |
|---|---:|---:|---:|---:|---:|---|
| Référence 100 VUs (think 1 s) | 8 926 | 68 req/s | **10,3 ms** | 14,8 ms | **0 %** | 5 % / 2 % / 1 % |
| Stress 100 VUs (think 0) | 286 953 | 2 207 req/s | 67 ms | 134 ms | **26,08 %** ❌ | 80–97 % / 25–36 % / **230–730 %** |

### Diagnostic (étape 2)

- nginx consommait plus de CPU que le backend, et le CPU du backend tombait à **0 %** pendant certaines fenêtres.
- Sockets nginx → backend en `TIME_WAIT` : **28 231**, soit exactement la taille de la plage de ports éphémères
  (`32768–60999`).
- Journaux nginx : **74 849** × `connect() to …:3000 failed (99: Address not available)`, ce qui correspond exactement
  aux 70 665 + 4 184 échecs vus par k6.
- **Cause** : le `proxy_pass` n'utilisait pas de connexions persistantes. Chaque requête `/api` ouvrait puis fermait
  une connexion TCP vers Node, jusqu'à épuisement des ports locaux, et nginx répondait alors `502`.

### Modification ciblée (étape 3) — `frontend/nginx.conf`

```nginx
upstream backend_api { server backend:3000; keepalive 64; keepalive_timeout 4s; }
location /api/ { proxy_pass http://backend_api; proxy_http_version 1.1; proxy_set_header Connection ""; … }
```

`keepalive_timeout 4s` reste sous le `keepAliveTimeout` de Node (5 s), pour que nginx ne réutilise pas une connexion
que Node vient de fermer.

### Mesure après (même scénario, mêmes données, même machine — étape 4)

| Scénario | Requêtes | Débit | p95 | p99 | Erreurs | CPU backend / db / nginx | `TIME_WAIT` |
|---|---:|---:|---:|---:|---:|---|---:|
| Référence 100 VUs | 8 910 | 68 req/s | 13,6 ms | 17,0 ms | 0 % | — | — |
| Stress 100 VUs | **664 724** | **5 113 req/s** (×2,3) | **23 ms** | **29 ms** | **0 %** ✅ | ~108 % / 30–55 % / **~30 %** | ~300 |

**Analyse (étape 5)** :
- Au niveau de charge de référence, **le gain est nul**. Le p95 passe de 10,3 à 13,6 ms, ce qui relève du bruit à ce
  niveau de charge, et l'objectif < 500 ms est tenu dans les deux cas. Le défaut n'apparaissait qu'en saturation : il
  aurait frappé lors d'une vraie ouverture de billetterie.
- En stress, les erreurs techniques disparaissent (26 % → 0 %) et le débit est multiplié par 2,3.
- **Nouveau goulet** : le backend plafonne à ~1 cœur (Node exécute le JavaScript sur un seul thread). La prochaine
  hypothèse serait de lancer plusieurs instances backend derrière l'`upstream` ou d'utiliser `cluster`. Elle n'est pas
  mise en œuvre, faute de besoin mesuré au palier de référence.
- Non-régression après la modification : intégration 55/55, BDD 20/20, E2E 7/7, a11y 12/12, concurrence ci-dessous.

## 3. Expérience 2 — Concurrence sur les réservations

### 2a. 100 clients distincts × 1 billet sur `rush-festival` (10 places) — `perf/rush-concurrency.js` (`VUS=100 ITERATIONS=100`)

| Mesure | Avant optimisation | Après optimisation | Attendu |
|---|---:|---:|---:|
| `201` confirmées | **10** | **10** | 10 |
| `409 INSUFFICIENT_STOCK` | **90** | **90** | 90 |
| Erreurs inattendues | 0 | 0 | 0 |
| p95 création | 149 ms | 78 ms | < 500 ms |
| Stock final (API) | 0 | 0 | 0 |

### 2b. 100 demandes simultanées d'un **même** client × 1 billet sur `summer-festival` — `perf/same-customer-concurrency.js`

| Mesure | Avant | Après | Attendu |
|---|---:|---:|---:|
| `201` confirmées | **5** | **5** | 5 |
| `409 CUSTOMER_LIMIT_EXCEEDED` | **95** | **95** | 95 |
| Erreurs inattendues | 0 | 0 | 0 |

### Invariants vérifiés en base après les tirs (`perf/check-invariants.sql`)

| Invariant §5.3 | Résultat |
|---|---|
| `0 ≤ stock ≤ capacité` et `stock + Σ confirmées = capacité` | `ok = t` pour les 5 événements (ex. `rush-festival` : stock 0, 10 confirmées) |
| `Σ confirmées ≤ 5` par (client, événement) | 0 ligne en violation |
| Montants cohérents (`subtotal = prix × qté`, `total = subtotal − remise ≥ 0`) | 0 ligne en violation |

**Pourquoi cela tient** : chaque création verrouille la ligne de l'événement (`SELECT … FOR UPDATE`), puis contrôle
limite et stock, puis écrit, le tout dans **une seule transaction**. Les demandes concurrentes sont sérialisées par
événement. Les contraintes `CHECK` de PostgreSQL servent de second filet de sécurité.

## 4. Commandes pour rejouer

```bash
docker compose exec -T backend npm run db:reset
docker run --rm -i -e APP_URL=http://host.docker.internal:8080 grafana/k6 run - < perf/load-consultation.js
docker run --rm -i -e APP_URL=http://host.docker.internal:8080 -e THINK=0 grafana/k6 run - < perf/load-consultation.js
docker run --rm -i -e APP_URL=http://host.docker.internal:8080 -e VUS=100 -e ITERATIONS=100 grafana/k6 run - < perf/rush-concurrency.js
docker run --rm -i -e APP_URL=http://host.docker.internal:8080 grafana/k6 run - < perf/same-customer-concurrency.js
docker compose exec -T db psql -U festival -d festival_rush < perf/check-invariants.sql
```

## 5. Limites

Générateur et application sont sur la même machine. Une seule exécution par scénario, sans répétition statistique.
Le réseau Docker est local (pas de latence réseau réelle). Les seuils devront être recalibrés sur l'environnement
commun d'évaluation (§10 du sujet).
