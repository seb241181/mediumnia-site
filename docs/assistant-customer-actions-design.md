# Connecteur métier MediumIA — audit et contrat à réaliser

État : **non implémenté et non activé**. Le connecteur existant MediumIA Assistant
TEST reste propriétaire uniquement, avec ses données fictives et sa passkey.
Le Site existant est `appgprj_6b153b5c9ebc81919355f8ec81591bd3` ; le réutiliser,
sans élargir son audience ni remplacer ses identités par celles de Supabase.

## Réutiliser les mécanismes existants

| Action souhaitée | Mécanisme existant | Limite restante |
| --- | --- | --- |
| Retrouver un rendez-vous | `lib/rdvAgendaOperations.js`, contrôle du propriétaire | Exposer une recherche bornée et un résultat minimal au connecteur |
| Vérifier les paiements | `lib/rdvDayPayments.js`, `lib/rdvManualPaymentsAdmin.js` | Vérification du praticien et du rendez-vous, lecture seule |
| Réserver Lumïa avant inscription | `POST /api/rdv-config?lumiaOracleAction=grant`, `lib/lumiaOracle.js` | Authentification propriétaire et approbation de cette action précise |
| Offrir trois tirages Chrono | Modèle cadeau à définir depuis les contraintes réellement déployées | Ne pas simuler un paiement PayPal ni fabriquer un reçu |
| Contrôler une attribution | Registre Lumïa et journal métier | Identifiant stable, état relu après écriture, audit sans secret |

La route Lumïa accepte déjà une adresse e-mail normalisée et utilise le secret
serveur pour calculer son empreinte. La fonction `lumia_manage_with_source` réserve
le droit ; la création préalable d'un compte client n'est donc pas nécessaire.
Le futur connecteur ne doit pas calculer lui-même cette empreinte ni recevoir
`LUMIA_ACCESS_SECRET` ou une clé `service_role`.

## Contrat d'authentification manquant

Les API métier utilisent un JWT Supabase de propriétaire, tandis que Sites fournit
une identité propre au Site. Ce sont deux domaines d'identité différents. Une
adresse e-mail passée comme argument d'outil ne prouve aucune identité.

Prévoir une liaison explicite du propriétaire du Site avec le compte professionnel,
des autorisations limitées aux seules opérations listées et une révocation simple.
Ne pas réutiliser une session client ni transmettre un jeton administrateur à l'IA.
Chaque lecture doit refaire le contrôle du praticien côté serveur.

## Écritures contrôlées

1. Préparation : proposition côté serveur avec bénéficiaire, type de cadeau ou
   source du droit, état courant, acteur et identifiant d'idempotence.
2. Affichage au propriétaire : résumé exact, expiration courte, confirmation
   indépendante dans une interface authentifiée. Étendre la passkey existante
   uniquement après des tests liant l'approbation au contenu exact.
3. Exécution : action autorisée une seule fois ; l'approbation doit être consommée
   atomiquement. Pour un appel distant, utiliser un journal d'envoi et un traitement
   idempotent afin de supporter les réponses réseau perdues.
4. Vérification : relire l'état et l'audit, distinguer « réservé », « activé »,
   « déjà présent », « suspendu », « à vérifier » et « échec ». Ne jamais annoncer
   un e-mail envoyé sur la seule base d'une attribution.

Ne pas proposer de SQL libre, migration, remboursement PayPal, capture ou envoi
massif. Pas de nouveau MCP Supabase général. Tester les refus inter-comptes,
répétitions, expirations, droits suspendus, appels concurrents et pannes distantes
sur TEST avant l'activation d'une capacité de Production.

## Contrôles effectués le 21 décembre 2026

- Source du Site existant récupérée ; audience toujours limitée au propriétaire.
- Compilation et sept tests existants de passkey réussis ; artefact validé.
- Aucun secret, drapeau d'approbation, droit client ou outil publié n'a été changé.
- La préparation du suivi Sentry et des moniteurs se trouve dans cette branche ;
  elle n'active pas le connecteur métier.
