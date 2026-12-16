# language: fr
Fonctionnalité: Disponibilité de l'API Festival Rush
  Afin de vérifier que l'application est démarrée et ses données chargées
  En tant qu'équipe QA
  Je veux interroger les routes publiques de l'API

  Scénario: L'application et sa base sont prêtes
    Quand j'envoie une requête GET sur "/api/health"
    Alors le code de réponse est 200
    Et la réponse JSON contient "status" égal à "ok"

  Scénario: La liste des événements contient les fixtures communes
    Quand j'envoie une requête GET sur "/api/events"
    Alors le code de réponse est 200
    Et la réponse est un tableau contenant les événements :
      | id            |
      | summer-festival |
      | rush-festival |
      | sold-out      |
      | last-minute   |
      | boundary-48h  |
