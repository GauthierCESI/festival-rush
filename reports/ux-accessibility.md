# Audit UX / UI et accessibilité — Mission 9

## 1. Méthode

| Outil | Usage | Preuve |
|---|---|---|
| Impeccable (`/impeccable audit`) | Grille en 5 dimensions (a11y, performance, thème, responsive, cohérence), notée sur 20 | Le lanceur du détecteur n'a pas pu s'exécuter (droit d'exécution refusé) ; grille appliquée manuellement sur le code et le rendu |
| axe-core + Playwright | `npm run test:a11y` : 6 pages desktop, 3 mobiles, états d'erreur et de confirmation (WCAG 2.1 A/AA) | `e2e/accessibility/a11y.spec.ts` |
| Contrôles clavier | Lien d'évitement, parcours de réservation au clavier, **contraste mesuré** de l'anneau de focus | idem |
| Calcul de contraste | Formule WCAG sur les 18 couples de couleurs du thème | ci-dessous |
| Navigateur réel | Parcours desktop et mobile 375 × 812, mesure des cibles tactiles | `reports/exploratory.md` |

## 2. Résultats avant → après

| # | Problème constaté | Preuve avant | Correction | Preuve après | Priorité |
|---|---|---|---|---|---|
| A1 | **Prix total inconnu avant confirmation** (F02) | Écran : « Sous-total estimé… hors remise » | Devis serveur : sous-total, remise, **total à payer** ; code refusé signalé avant envoi | E2E : `quote-total = 72,00 €` avant clic | P0 (exigence) |
| A2 | Nom accessible ≠ texte visible (WCAG 2.5.3) | axe : `label-content-name-mismatch (serious)` sur `<a aria-label="Voir : Concert complet">Voir le détail</a>` | `aria-label = "<texte visible> : <nom>"` | axe : **0 violation** (28 règles passées) | P1 |
| A3 | Anneau de focus peu visible sur fond clair (WCAG 1.4.11) | Ambre `#f59e0b` sur blanc : **2,15:1** (< 3:1) | Violet `#4c1d95` sur fonds clairs, ambre conservé sur l'en-tête sombre | **10,95:1** mesuré au vrai focus clavier ; test automatique ≥ 3:1 sur 12 tabulations | P1 |
| A4 | Focus perdu après « Réserver » (WCAG 2.4.3) ; message hors écran sur mobile | `document.activeElement = BODY`, alerte à 706–831 px pour 812 px d'écran | Focus + défilement vers la confirmation ou l'erreur (`tabindex="-1"`) | Test unitaire + `toBeFocused()` en E2E a11y | P1 |
| A5 | Réservations désignées par identifiant technique (`summer-festival`, UUID en titre) | Capture « Mes réservations » | Titre = nom de l'événement, ligne « Date », référence conservée | Tests `ReservationsView` | P2 |
| A6 | Annulation irréversible en un clic | 1 clic = annulation | Confirmation en deux temps, focus sur « Confirmer l'annulation », bouton « Garder la réservation » | E2E + axe sur l'état de confirmation | P2 |
| A7 | Devis relancé inutilement après chaque réservation | « Calcul… » réaffiché après confirmation | Comparaison de la saisie sérialisée | Test « ne redemande pas de devis » | P3 |

## 3. Points vérifiés conformes (aucune action)

- Contraste du texte : 6,47:1 à 15,96:1 sur les 14 couples de texte du thème (seuil 4,5:1).
- Structure : lien d'évitement fonctionnel (1ᵉʳ Tab), `header/nav/main/footer`, un `h1` par page, `fieldset/legend` pour le
  paiement, `aria-invalid` + `aria-describedby` sur les champs, `role="alert"` sur les erreurs, `aria-live` sur le devis.
- Mobile : aucun débordement horizontal à 375 px ; toutes les cibles ≥ 24 px (WCAG 2.5.8 AA). Les radios font 18 px
  mais leur libellé est cliquable ; les puces client font 26 px (< 44 px recommandés, P3 non corrigé).
- `prefers-reduced-motion` respecté (aucune animation essentielle).

## 4. Score Impeccable (grille manuelle)

| Dimension | Avant | Après | Commentaire |
|---|---:|---:|---|
| Accessibilité | 2 | 4 | A2, A3, A4 corrigés ; axe 0 violation sur 10 états |
| Performance | 3 | 4 | A7 ; bundle 106 ko (41 ko gzip) |
| Thème | 3 | 3 | Jetons CSS cohérents, pas de mode sombre (non demandé) |
| Responsive | 3 | 3 | Cibles ≥ 24 px, puces < 44 px |
| Cohérence | 3 | 4 | A1, A5, A6 : l'écran exprime le métier, plus les identifiants |
| **Total** | **14/20** | **18/20** | |

## 5. Limites

axe-core détecte environ 30 à 40 % des critères WCAG. Le contraste est classé « incomplet » par axe (fonds non
déterminables) : il a donc été calculé à la main. Aucun test n'a été fait avec un vrai lecteur d'écran
(VoiceOver/NVDA) : c'est la prochaine vérification recommandée.
