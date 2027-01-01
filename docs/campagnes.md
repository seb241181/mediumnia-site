# Campagnes événementielles

Première campagne : « L’Enveloppe des Possibles », du 1er au 7 janvier 2027 inclus (heure de Paris), 300 tirages ChronoSphère offerts.

**Statut : le système est en Production, la campagne naît en brouillon** et ne s’ouvre qu’après « Activer » dans l’administration.

## Où se trouve quoi

- Page publique : `/enveloppe` (`enveloppe.html`, `src/enveloppe/`). Page séparée du site, sans traceur ni script tiers.
- Invitation d’accueil : `src/components/CampaignInvitation.jsx`, après la prise de rendez-vous, visible seulement pendant une campagne ouverte.
- Petites enveloppes du premier écran : `src/components/PetitesEnveloppes.jsx`, un seul lien, mêmes conditions ; les deux annonces partagent la lecture de `src/lib/campaignBanner.js`.
- Administration : `/rdv`, rubrique « Campagnes » (`src/components/rdv/CampaignsPanel.jsx`, `lib/campaignsAdmin.js`), réservée au compte MediumIA.
- Serveur : `lib/campaigns.js`, appelé par `api/rdv-config.js?campaignAction=…` (limite de 12 fonctions Vercel).
- Messageries : `lib/brevoEmail.js` (envois promotionnels), `lib/transactionalEmail.js` (Resend : rendez-vous, paiements, commandes).
- Base : `supabase/migrations/20261231200000_mediumia_campaigns.sql`. Quota, dates, doublons et plafonds sont décidés là, sous verrou.

## La scène de l’enveloppe

- `Foret.jsx` : décor plein écran (images peintes, fleurs qui respirent, brume, lucioles sur canevas). `Enveloppe.jsx` : l’enveloppe en calques. `enveloppe.css` : tous les mouvements ; seuls `transform` et `opacity` sont animés.
- Ouverture en quatre secondes : la cire se fêle, le sceau éclate, le rabat s’ouvre, la carte monte, la lumière laisse place à la lettre. Un second appui ou « Passer l’animation » mène droit à la lettre. Animations réduites : la lettre s’affiche aussitôt.
- Durée totale : `OPENING_MS` (`EnveloppePage.jsx`) et les délais d’`enveloppe.css` vont ensemble. Animations réduites : `CALM_MS`, en fondus.
- L’ouverture se joue à chaque visite, sauf si un lien est attendu (20 minutes) ou si l’on arrive par le bouton de l’e-mail.
- Images : `src/enveloppe/images/`, en WebP. Illustrations créées pour MediumIA avec une IA, puis découpées ; le symbole du sceau (sphère, orbite, étoile) est dessiné pour ChronoSphère.
- Formats du décor : à changer ensemble dans `Foret.jsx` et dans le préchargement d’`enveloppe.html`.
- Image de partage : `public/images/enveloppe/enveloppe-foret-partage.jpg`. Changer de nom de fichier à chaque nouvelle version, sinon Facebook garde l’ancienne.

## Règles tenues par la base

- Un cadeau par adresse vérifiée et par campagne (« +alias » et points Gmail ramenés à la même boîte).
- Quota exact même en cas de demandes simultanées, avec une contrainte de dernier rempart.
- Crédit `courtesy` / `gift1`, 0 €, aucune référence de paiement : absent du chiffre d’affaires.
- Plafond IA réservé avant chaque lecture offerte. Six lectures lancées au plus par cadeau. Les packs achetés ne sont jamais concernés.
- Suspendre : plus de nouveau cadeau, ceux déjà donnés restent utilisables. Arrêt d’urgence : plus de cadeau ni de lecture offerte ; le crédit est conservé.

## Le parcours du cadeau

1. La personne donne son adresse : **un seul e-mail** part, avec un lien personnel (`/enveloppe#cadeau=…`).
2. Elle ouvre le lien, la page s’affiche, elle touche « Ouvrir mon cadeau ». C’est seulement à ce moment que le cadeau est attribué.
3. Le tirage se fait sur ChronoSphère. La lecture s’affiche à l’écran (aucun second e-mail), s’enregistre en PDF, apparaît dans l’espace client de la même adresse et se relit avec le même lien, pendant la validité du pack (six mois).

Une personne connectée à un compte dont l’adresse est confirmée voit un bouton direct : aucun e-mail. Les mêmes contrôles s’appliquent (dates, quota total, quota du jour, un cadeau par adresse).

Robots des messageries : le jeton est dans le fragment `#`, que le serveur ne reçoit pas à l’ouverture de la page ; rien n’est attribué sans un clic, un envoi `POST`, un repère de page récent et un navigateur qui ne se présente pas comme un robot.

Les codes à six chiffres envoyés avant ce changement restent acceptés par le serveur, et les anciens liens fonctionnent.

## Messageries et quotas

- Rendez-vous, paiements, commandes : toujours Resend.
- Cadeaux de campagne et nouvelles : Resend ou Brevo, au choix dans l’administration (par campagne, et pour les nouvelles).
- Offres gratuites : Resend 100 e-mails par jour (partagés avec les rendez-vous), Brevo 300 par jour (partagés entre campagne et nouvelles).
- Si Brevo est choisi mais que le serveur n’a pas la clé (ou après un retour arrière), les liens repassent par Resend, plafonnés à 30 par jour (50 pour les nouvelles).
- « Cadeaux par jour » compte les e-mails de lien **et** les cadeaux pris depuis un compte. La journée est en temps universel : elle repart à 1 h à Paris (2 h en été).
- Journée complète : la page l’annonce avec le message réglable dans l’administration, et l’heure de reprise.

## Variables du serveur

Jamais préfixées `VITE_`, jamais envoyées au navigateur.

- `RDV_RATE_LIMIT_SECRET` (déjà utilisée). La changer pendant une campagne ne fait perdre aucun cadeau : le lien reçu par e-mail le raccorde.
- `BREVO_API_KEY` : clé API Brevo.
- `BREVO_FROM_EMAIL` : expéditeur authentifié chez Brevo, par exemple `MediumIA <bonjour@nouvelles.mediumia.fr>`.
- `BREVO_SANDBOX=true` : essai, Brevo vérifie la demande et n’envoie rien. À ne pas mettre en Production.

## Brevo : à faire avant de l’activer

1. Créer le compte gratuit et la clé API.
2. Authentifier un sous-domaine **dédié** (nouveaux enregistrements DNS seulement ; ne rien modifier sur `mail.mediumia.fr`, qui appartient à Resend).
3. Ajouter les deux variables dans Vercel, redéployer.
4. Suivi des clics : Brevo réécrit chaque `<a>` et l’offre gratuite n’a pas de réglage pour l’éviter. Par Brevo, le lien secret du cadeau est donc écrit en clair, sans `<a>` : il n’est pas réécrit. Garder l’expéditeur authentifié et le blocage des adresses IP inconnues désactivé (Vercel en change).
5. Désinscriptions : `lib/brevoUnsubscribes.js` relit chaque matin, et avant chaque lot de nouvelles, les désinscriptions et signalements faits chez Brevo, puis retire ces personnes des actualités. Lecture impossible : aucune nouvelle ne part. Le droit « lecture des contacts bloqués » de la clé est nécessaire.

## Journée complète : « Me prévenir »

- Inscription volontaire, proposée seulement quand les enveloppes du jour sont parties et qu’il reste un lendemain. Table `mediumia_campaign_waitlist`, jamais plus d’inscrits que de cadeaux restants.
- Chaque matin, la tâche quotidienne (`/api/rdv-balance-cron`, 7 h UTC) réserve un cadeau à chacun, dans l’ordre d’inscription, PUIS envoie son e-mail (`sendWaitingLinks`, `mediumia_campaign_wait_reserve`). La réservation compte dans la limite du jour et dans le total. Personne d’autre ne peut la prendre avant l’échéance écrite dans l’e-mail : au moins 48 h, sans dépasser la fin de la campagne.
- E-mail refusé : cadeau libéré, inscription gardée. Réponse perdue : relance immédiate avec la même clé anti-doublon Brevo (valable 30 minutes). Coupure plus longue : au passage suivant, le journal de Brevo est lu. Envoi trouvé : réglé. Journal complet sans cet envoi : relance avec la même réservation et le même lien. Journal muet ou incomplet : rien n’est renvoyé, le cadeau reste réservé et l’administration affiche « Envois incertains ».
- Seulement avec Brevo : la liste n’utilise jamais la part de Resend. Une suspension ou un arrêt d’urgence bloque aussi les cadeaux réservés.
- L’adresse en clair est effacée dès l’envoi, ou à la fin de la campagne. Aucune inscription aux actualités.

## Plafond IA et coût

- Plafond IA : 15 $ pour toute la campagne. Quand il est atteint, les lectures offertes s’arrêtent et les crédits sont conservés ; il se relève dans l’administration.
- Coût IA : jetons réellement consommés multipliés par le tarif public (`lib/campaignAi.js`). À revoir si le modèle ou le tarif change.

## Mise en Production, après GO de Sébastien

1. **D’abord la base** : appliquer `20270101120000_emails_brevo_lien_magique.sql`, puis `20270101160000_mediumia_campaign_waitlist.sql`, puis `20270101180000_mediumia_campaign_reservations.sql`. Elles n’ajoutent que des colonnes, des tables et des fonctions ; l’ancien site continue de fonctionner avec.
2. Ensuite le code : fusionner la branche et attendre le déploiement.
3. Vérifier sur `/enveloppe` et dans « Campagnes ». Brevo se choisit plus tard, une fois ses étapes faites.

Retour arrière : revenir au déploiement précédent suffit, la base reste compatible. En cas d’urgence : « Suspendre » ou « Arrêt d’urgence ».

## Tests

- `npm test` : `tests/campaigns.test.js`, `tests/campaignsAdmin.test.js`, `tests/nouvelles.test.js`, `tests/brevoEmail.test.js`.
- Base PostgreSQL jetable, vraies connexions simultanées : `CAMPAIGNS_PG_TEMPLATE=<base> node --test tests/integration/campaigns.postgres.test.js` et `CAMPAIGNS_PG_BEFORE=<base sans la migration> node --test tests/integration/campaignsEmails.postgres.test.js`.
- Prévisualisation Vercel sans base : `/enveloppe` passe en démonstration (`?etat=upcoming`, `full`, `jour`, `paused`, `ended`), et `/rdv?pilotage_demo=1` montre la rubrique avec des chiffres fictifs.
