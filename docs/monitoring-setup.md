# Surveillance MediumIA — activation en attente

Cette branche prépare Sentry côté navigateur et quatre moniteurs Better Stack.
Aucun compte n'a été créé et aucune collecte n'est activée par défaut.

## Sentry

Créer ou connecter le compte propriétaire, sélectionner l'offre gratuite Developer
et une région européenne. Créer le projet React `mediumia-site`. Aucun essai payant,
Seer, replay, tracing, journal ou retour utilisateur n'est nécessaire.

Configurer les quotas et alertes de l'offre gratuite dans le tableau de bord ;
dépenses additionnelles désactivées. Activer les règles de suppression de données
sensibles et d'adresse IP côté Sentry. Le serveur d'ingestion reçoit nécessairement
la connexion réseau du navigateur ; l'application ne joint aucune identité.

Dans Vercel : définir le DSN public dans `VITE_SENTRY_DSN` et
`VITE_SENTRY_ENABLED=true`, seulement après validation du déploiement. Ces valeurs
sont embarquées au build. Aucun jeton API privé ne doit utiliser un préfixe `VITE_`.
Ne pas activer en Preview avec des données de Production.

Le filtre ne garde que le type d'erreur, les coordonnées de pile dans les fichiers
`https://mediumia.fr/assets/*.js` et un libellé générique. Il élimine messages,
identité, requêtes, URL de page, paramètres, cookies, variables, contextes et
breadcrumbs. Les erreurs sans pile applicative reconnue sont ignorées.
Les erreurs React interceptées par AppErrorBoundary sont signalées aussi.
Ce choix réduit le contexte de diagnostic. Pas d'upload de sources ni de source maps.

Vérifier après activation avec une erreur technique artificielle dans un environnement
de recette autorisé, puis vérifier le contenu réellement reçu. Rien n'est déclaré
opérationnel avant ce contrôle. Arrêt : retirer le drapeau et redéployer.

## Better Stack

Offre gratuite : 10 moniteurs, fréquence de 180 secondes. Préparation sans réseau :

```sh
node scripts/configure-uptime.mjs
```

Après connexion du propriétaire et choix du plan gratuit, fournir le jeton d'équipe
via un gestionnaire de secrets local (`BETTERSTACK_API_TOKEN`, jamais Git ou chat).
En présence de plusieurs équipes, définir aussi `BETTERSTACK_TEAM_ID`.

```sh
node scripts/configure-uptime.mjs --apply
```

Le script inventorie d'abord les moniteurs, ignore les URL existantes et refuse
de dépasser 10. Il ne modifie aucun moniteur existant. Alertes e-mail uniquement,
sans SMS ni appels. Les URL sont publiques et n'emportent aucun identifiant.
Vérifier les destinataires et déclencher l'alerte de test depuis le tableau de bord.

Ces contrôles HTTP détectent une indisponibilité, pas une panne fonctionnelle derrière
une page répondant 200. Ils ne testent aucun achat ni tirage et ne prouvent pas
le fonctionnement de PayPal, de la connexion ou du chat.

Sources officielles :
- https://docs.sentry.io/platforms/javascript/guides/react/
- https://docs.sentry.io/platforms/javascript/configuration/options/
- https://betterstack.com/docs/uptime/monitoring-start/
- https://betterstack.com/docs/uptime/api/create-a-new-monitor/
