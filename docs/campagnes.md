# Campagnes événementielles

Première campagne : « L’Enveloppe des Possibles », du 1er au 7 janvier 2027 inclus (heure de Paris), 300 tirages ChronoSphère offerts.

**Statut : prévisualisation. Rien n’est en Production.** La migration n’est pas appliquée sur la base Production et la campagne naît en brouillon.

## Où se trouve quoi

- Page publique : `/enveloppe` (`enveloppe.html`, `src/enveloppe/`). Page séparée du site, sans traceur ni script tiers.
- Invitation d’accueil : `src/components/CampaignInvitation.jsx`, après la prise de rendez-vous, visible seulement pendant une campagne ouverte.
- Administration : `/rdv`, rubrique « Campagnes » (`src/components/rdv/CampaignsPanel.jsx`, `lib/campaignsAdmin.js`), réservée au compte MediumIA.
- Serveur : `lib/campaigns.js`, appelé par `api/rdv-config.js?campaignAction=…` (limite de 12 fonctions Vercel).
- Base : `supabase/migrations/20261231200000_mediumia_campaigns.sql`. Quota, dates, doublons et plafonds sont décidés là, sous verrou.

## Règles tenues par la base

- Un cadeau par adresse vérifiée et par campagne (« +alias » et points Gmail ramenés à la même boîte).
- Quota exact même en cas de demandes simultanées, avec une contrainte de dernier rempart.
- Crédit `courtesy` / `gift1`, 0 €, aucune référence de paiement : absent du chiffre d’affaires.
- Plafond IA réservé avant chaque lecture offerte. Six lectures lancées au plus par cadeau. Les packs achetés ne sont jamais concernés.
- Suspendre : plus de nouveau cadeau, ceux déjà donnés restent utilisables. Arrêt d’urgence : plus de cadeau ni de lecture offerte ; le crédit est conservé.

## À savoir avant d’ouvrir

- Chaque cadeau envoie deux e-mails (code, puis lecture), sur le même compte Resend que les rendez-vous. Offre gratuite : 100 e-mails par jour. Réglage par défaut : 30 codes par jour, soit au plus 210 à 240 cadeaux sur la semaine. Pour les 300, augmenter l’offre Resend, puis « Codes par jour » dans l’administration.
- Variable serveur nécessaire : `RDV_RATE_LIMIT_SECRET` (déjà utilisée par la prise de rendez-vous). La changer pendant une campagne ne fait perdre aucun cadeau : le lien reçu par e-mail le raccorde.
- Coût IA : jetons réellement consommés multipliés par le tarif public (`lib/campaignAi.js`). À revoir si le modèle ou le tarif change.

## Mise en Production, après GO de Sébastien

1. Appliquer la migration sur la base Production (aucune table existante n’est modifiée).
2. Fusionner la branche et attendre le déploiement.
3. Dans « Campagnes », vérifier dates, quota et limite d’e-mails, puis « Activer ».

Retour arrière : « Suspendre » ou « Arrêt d’urgence » d’abord ; ensuite, au besoin, revenir au déploiement précédent. Les tables peuvent rester en place.

## Tests

- `npm test` : `tests/campaigns.test.js`, `tests/campaignsAdmin.test.js`.
- Base PostgreSQL jetable, vraies connexions simultanées : `CAMPAIGNS_PG_TEMPLATE=<base> node --test tests/integration/campaigns.postgres.test.js`.
- Prévisualisation Vercel sans base : `/enveloppe` passe en démonstration (code 123456 ; `?etat=upcoming`, `full`, `paused`, `ended`), et `/rdv?pilotage_demo=1` montre la rubrique avec des chiffres fictifs.
