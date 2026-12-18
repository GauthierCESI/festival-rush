# language: fr
Fonctionnalité: Réservation et annulation de billets Festival Rush
  Afin d'assister à un festival
  En tant que client identifié par un customerId
  Je veux réserver, consulter et annuler mes billets selon les règles RG01 à RG11

  # Chaque scénario utilise des customerId uniques (alias suffixé par scénario) et
  # vérifie des variations relatives de stock : aucune réinitialisation de base via HTTP.
  # Horloge métier : FESTIVAL_NOW = 2030-06-01T10:00:00Z.

  Règle: Réservation nominale (F02, F03, RG02, RG09)

    @BDD01 @RG02 @RG09
    Scénario: Réserver sans code promotionnel diminue le stock exactement
      Étant donné que le stock disponible de l'événement "summer-festival" est mémorisé
      Quand le client "alice" réserve 2 billets pour l'événement "summer-festival"
      Alors le code de réponse est 201
      Et la réservation contient :
        | champ          | valeur          |
        | eventId        | summer-festival |
        | quantity       | 2               |
        | unitPriceCents | 4995            |
        | subtotalCents  | 9990            |
        | discountCents  | 0               |
        | totalCents     | 9990            |
        | promoCode      | null            |
        | status         | CONFIRMED       |
      Et la réservation appartient au client "alice"
      Et le stock disponible de l'événement "summer-festival" a diminué de 2

  Règle: Code promotionnel valide (RG03, RG09)

    @BDD03 @RG03
    Plan du scénario: Remise de 10 % arrondie au centime supérieur à partir de 0,5 (half-up)
      Étant donné que le stock disponible de l'événement "summer-festival" est mémorisé
      Quand le client "alice" réserve <quantité> billets pour l'événement "summer-festival" avec le code promo "FESTIVAL10"
      Alors le code de réponse est 201
      Et la réservation contient :
        | champ         | valeur       |
        | quantity      | <quantité>   |
        | subtotalCents | <brut>       |
        | discountCents | <remise>     |
        | totalCents    | <total>      |
        | promoCode     | FESTIVAL10   |
        | status        | CONFIRMED    |
      Et le stock disponible de l'événement "summer-festival" a diminué de <quantité>

      Exemples:
        | quantité | brut | remise | total |
        | 1        | 4995 | 500    | 4495  |
        | 2        | 9990 | 999    | 8991  |

  Règle: Code promotionnel expiré, inconnu ou de casse différente (RG04)

    @RG04 @RG07
    Plan du scénario: Le code "<code>" est refusé sans toucher au stock
      Étant donné que le stock disponible de l'événement "summer-festival" est mémorisé
      Quand le client "alice" réserve 1 billet pour l'événement "summer-festival" avec le code promo "<code>"
      Alors le code de réponse est 422
      Et le code d'erreur est "INVALID_PROMO_CODE"
      Et le stock disponible de l'événement "summer-festival" est inchangé
      Et le client "alice" n'a aucune réservation

      Exemples:
        | code       |
        | EXPIRED10  |
        | NOPE       |
        | festival10 |

  Règle: Paiement simulé (F03, RG07)

    @BDD04 @RG07
    Scénario: Un paiement refusé ne crée aucune réservation
      Étant donné que le stock disponible de l'événement "summer-festival" est mémorisé
      Quand le client "alice" réserve 2 billets pour l'événement "summer-festival" avec un paiement refusé
      Alors le code de réponse est 422
      Et le code d'erreur est "PAYMENT_DECLINED"
      Et le stock disponible de l'événement "summer-festival" est inchangé
      Et le client "alice" n'a aucune réservation

  Règle: Limite de 5 billets par client et par événement (RG01)

    @RG01
    Scénario: Au-delà de 5 billets cumulés, la réservation est refusée
      Étant donné que le client "alice" a réservé 3 billets pour l'événement "summer-festival"
      Et que le client "alice" a réservé 2 billets pour l'événement "summer-festival"
      Et que le stock disponible de l'événement "summer-festival" est mémorisé
      Quand le client "alice" réserve 1 billet pour l'événement "summer-festival"
      Alors le code de réponse est 409
      Et le code d'erreur est "CUSTOMER_LIMIT_EXCEEDED"
      Et le stock disponible de l'événement "summer-festival" est inchangé
      Et le client "alice" a 2 réservations

  Règle: Quantité invalide ou stock insuffisant (RG02, RG07)

    @BDD02 @RG02
    Plan du scénario: La quantité <quantité> est rejetée comme saisie invalide sans effet de bord
      Étant donné que le stock disponible de l'événement "summer-festival" est mémorisé
      Quand le client "alice" demande la quantité '<quantité>' pour l'événement "summer-festival"
      Alors le code de réponse est 400
      Et le code d'erreur est "INVALID_INPUT"
      Et le stock disponible de l'événement "summer-festival" est inchangé
      Et le client "alice" n'a aucune réservation

      Exemples:
        | quantité | cas                          |
        | 0        | sous la borne basse          |
        | 6        | au-dessus de la borne haute  |
        | -1       | négative                     |
        | 1.5      | non entière                  |
        | "2"      | chaîne contenant un nombre   |
        | null     | absente / nulle              |

    @BDD02 @RG02
    Scénario: Un événement complet refuse toute réservation
      Étant donné que le stock disponible de l'événement "sold-out" est mémorisé
      Quand le client "alice" réserve 1 billet pour l'événement "sold-out"
      Alors le code de réponse est 409
      Et le code d'erreur est "INSUFFICIENT_STOCK"
      Et le stock disponible de l'événement "sold-out" est inchangé
      Et le client "alice" n'a aucune réservation

  Règle: Annulation et restitution du stock (F04, RG05, RG06, RG08)

    @BDD05 @RG05 @RG06 @RG08
    Scénario: Annuler exactement 48 h avant l'événement restitue le stock une seule fois
      Étant donné que le stock disponible de l'événement "boundary-48h" est mémorisé
      Et que le client "alice" a réservé 2 billets pour l'événement "boundary-48h"
      Quand le client "alice" annule sa dernière réservation
      Alors le code de réponse est 200
      Et la réservation a le statut "CANCELLED"
      Et le stock disponible de l'événement "boundary-48h" est inchangé
      Quand le client "alice" annule sa dernière réservation
      Alors le code de réponse est 409
      Et le code d'erreur est "ALREADY_CANCELLED"
      Et le stock disponible de l'événement "boundary-48h" est inchangé
      Et la liste des réservations du client "alice" contient sa dernière réservation au statut "CANCELLED"

    @BDD06 @RG08
    Scénario: Annuler à moins de 48 h de l'événement est refusé
      Étant donné que le client "alice" a réservé 1 billet pour l'événement "last-minute"
      Et que le stock disponible de l'événement "last-minute" est mémorisé
      Quand le client "alice" annule sa dernière réservation
      Alors le code de réponse est 409
      Et le code d'erreur est "CANCELLATION_CLOSED"
      Et le stock disponible de l'événement "last-minute" est inchangé
      Et la liste des réservations du client "alice" contient sa dernière réservation au statut "CONFIRMED"

  Règle: Isolation des données par client (RG11)

    @BDD06 @RG11
    Scénario: Un client ne voit ni n'annule la réservation d'un autre client
      Étant donné que le client "alice" a réservé 1 billet pour l'événement "summer-festival"
      Et que le stock disponible de l'événement "summer-festival" est mémorisé
      Quand le client "bob" consulte ses réservations
      Alors le code de réponse est 200
      Et la liste ne contient pas la dernière réservation de "alice"
      Quand le client "bob" tente d'annuler la dernière réservation de "alice"
      Alors le code de réponse est 404
      Et le code d'erreur est "RESERVATION_NOT_FOUND"
      Et le stock disponible de l'événement "summer-festival" est inchangé
      Et la liste des réservations du client "alice" contient sa dernière réservation au statut "CONFIRMED"
