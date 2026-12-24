# Reprise Codex - MediumIA

## HERMÈS — Secrétariat V2, PR #266 (8 décembre 2026)

- Projet : `seb241181/mediumnia-site`, branche existante `codex/rdv-lisibilite-historique`. Base PR `7a3cdaa0079cf0568cd647f1f3b86dd8ea5b71cc`. Production : NO-GO, aucun merge.
- Audit du prébuild : `npm run build` initial PASS (1 334 tests). Les scripts `apply-*` réécrivent des fichiers suivis ; le câblage de l'historique PR #266 survit, mais `apply-lumia-request-kinds.mjs` doit partir d'une source sans ses fragments générés. Les sorties de prébuild restent hors commit.
- Réalisé localement : tri des demandes en six catégories colorées plus « À vérifier », compteurs, identification propriétaire via dossier/client/rendez-vous existants, état de réponse fondé sur les messages entrants et sortants synchronisés, liste d'attente manuelle sans réservation ni notification, suggestions limitées aux préférences de date et heure exactes. L'absence d'historique n'est jamais assimilée à une absence de réponse.
- Validation finale : `npm run build` PASS, 1 339/1 339 tests après ajout du test de rejeu de liste d'attente, contrôle du bundle ChronoSphère PASS. Tests ciblés secrétariat PASS. Aucun paiement, message, rendez-vous réel ou migration exécuté.
- Restant : nettoyer les sorties de prébuild, vérifier le rendu mobile et bureau, publier uniquement la branche de la PR #266, attendre la Preview Vercel sur le même SHA et contrôler la route privée avec une session autorisée.
- Blocage : l'accès réel au secrétariat Preview nécessite une session administrateur valide ; ne pas contourner l'authentification.
- Prochaine action exacte : retirer les seules sorties générées par le dernier prébuild, contrôler le diff HERMÈS, puis créer le commit sur la branche PR #266.

## MUSE.001 — accueil V2 (8 décembre 2026)

- Audit croisé MUSE/LUMIA repris sur `codex/muse001-home-v2` : le Hero mobile avait une grille sans minimum nul et un masquage horizontal ; surtout, les boutons flottants fixés au bas de l'écran recouvraient les paragraphes lors du défilement. Correctif limité à l'accueil : colonne rétractable, texte borné, suppression du masquage horizontal, « Mon espace » et Gardien placés en haut du document sur mobile puis défilant avec lui. Barre mobile de réservation/découverte conservée, avec marges de sécurité iOS gauche et droite. Rail plus contrasté ; carte ouvrages avec la couverture CODEX déjà présente dans le dépôt.
- Tarif ChronoSphère vérifié dans l'offre et le code de paiement : tirage seul 5 €, pack de trois 9,90 €. Libellé boutique clarifié en « 1 tirage : 5 € », sans changement du prix ni du paiement.
- Vérification du build local à 320, 375, 390, 430, 500, 768 et 1 440 px : tous les paragraphes du Hero dans la largeur visible, `scrollWidth = clientWidth` à chaque largeur ; boutons et ancrages contrôlés, boutons flottants non persistants lors du défilement mobile. Captures navigateur mobile et bureau prises. Émulation de largeur navigateur, pas un essai sur iPhone physique.
- Validation : `npm run build` PASS, avec 1 330/1 330 tests PASS dans `prebuild` et contrôle du bundle ChronoSphère PASS. Les scripts `apply-*` ont généré des modifications étrangères au correctif ; elles ont été restaurées après validation. Aucun fichier de réservation ou paiement dans le diff final. Production : NO-GO ; aucune fusion.
- Prochaine action exacte : publier le commit limité à ce correctif sur la branche existante, attendre la Preview Vercel READY du même SHA, puis soumettre les captures et l'URL à MUSE/LUMIA pour validation finale.
- Projet : `seb241181/mediumnia-site`, branche isolée `codex/muse001-home-v2` depuis `main` `99e47203fc597cc241d473902d8598cac98f4581`. Objectif : intégrer la maquette MUSE.777 validée par LUMIA.777, sans toucher au parcours de réservation ni aux paiements.
- Réalisé : recomposition de l'accueil autour de Sébastien, intentions, consultations existantes, avis publiés, expériences gratuites, créations, formation, ChronoSphère, conférences, boutique et conclusion mobile. Les scripts de préparation placent désormais le quiz après les avis et maintiennent le rail dans le même ordre.
- Preuves : tarifs et volumes contrôlés dans les sources du dépôt ; témoignages fournis par le composant d'avis existant, sans citation codée en dur. `npm test` : 1 330/1 330 ; `npm run build` : PASS, contrôle du bundle ChronoSphère PASS. Rendu du build inspecté à 390 et 1440 px, sans débordement horizontal constaté sur mobile.
- Publication : PR brouillon #264, branche `codex/muse001-home-v2` ; Preview Vercel du projet `mediumia-site` en état READY sur le commit de code `5bca810883066f81c3078033749376498709f8fc`. Le domaine Preview demande une connexion Vercel ; l'ouverture anonyme n'a pas été possible.
- Restant : audit croisé MUSE/LUMIA sur la Preview protégée et validation humaine avant toute fusion.
- Blocage : aucun pour le build ; accès à la Preview réservé aux personnes authentifiées sur Vercel. Production : NO-GO ; aucune fusion.
- Prochaine action exacte : ouvrir la PR #264 et sa Preview protégée pour l'audit MUSE/LUMIA, puis intégrer leurs retours.

## Caisse RDV et choix du paiement mobile (27 novembre 2026)

- Correctif local sur `codex/rdv-caisse-paiement-mobile`, base `main` de production `039c77cc`. Le lot 1 suspendu reste séparé.
- Le suivi des visios utilise les rendez-vous après l’heure courante et exclut le jour civil en cours. La caisse charge donc sa propre liste au moment de la saisie, pour les RDV confirmés avec un reste positif au registre. Elle ne pose aucun diagnostic d’impayé. Résultats Supabase paginés par identifiant, par lots de 100 réservations pour les écritures, elles-mêmes paginées. Le contexte de saisie relit toutes les écritures. Aucun changement de statut, d’historique ou de relance.
- Sur mobile, les choix arrhes et totalité sont au premier plan de l’étape paiement. La garde visio H-48 et le moteur PayPal sont conservés.
- Validation locale : 8 contrôles Node ciblés, rendu React local et vérification des scripts de génération de caisse en copie temporaire. Pas d’essai de paiement ni de changement distant. Prochaine action après validation : recette visuelle à largeur mobile et vérification du parcours privé en environnement autorisé.

## Calendrier « Disponibilités MediumIA » — intégration Production préparée (15 novembre 2026)

- Branche d'intégration : `codex/availability-calendar-production-prep`, créée
  depuis `origin/main` incluant la PR Lumia #212. Les commits TEST ont été
  repris sans conflit, puis l'endpoint a été intégré à `api/rdv-config.js` pour
  ne pas ajouter de fonction Vercel. Le `.vercelignore` exclusivement destiné à
  la Preview TEST a été retiré : il aurait exclu les API de Production.
- Aucun Cron de disponibilités n'est présent et
  `AVAILABILITY_CALENDAR_SYNC_ENABLED` doit rester absent ou différent de
  `true`. Ainsi, le code déployé répond 404 avant tout accès Supabase ou Google.
- Le protocole de mise en route, les variables nécessaires, les vérifications
  post-déploiement et le retour arrière sont documentés dans
  `docs/availability-calendar-production-runbook.md`. L'activation Google
  Production reste soumise à un GO distinct.

## Calendrier « Disponibilités MediumIA — TEST » (15 novembre 2026)

- Branche locale isolée : `codex/availability-calendar-test-final`, commit
  `a92b8a2730e2c848590d955b9f37857f6e4c9f76`. Aucun push, merge ou changement
  de `main`.
- Migrations appliquées uniquement à Supabase TEST : configuration du calendrier,
  journal d'exécution, verrou à durée limitée et statut de fraîcheur. RLS actif,
  aucun droit `anon`/`authenticated`; seul le rôle serveur peut les utiliser.
- Preview Vercel TEST active et protégée :
  `dpl_9izABUaQ2kWGj88viTPim8UDi5ge` est `READY`. Le paquet de Preview exclut les
  API hors périmètre pour rester sous la limite Hobby; il n'utilise ni `--prod`
  ni le projet Production. Les variables sont limitées à Preview TEST.
- Exécuteur : lecture des règles, exceptions, réservations confirmées ou en attente
  et blocages Google du calendrier source TEST; écriture exclusivement dans le
  calendrier secondaire TEST. Les événements sont privés, transparents, sans donnée
  client, colorés et porteurs d'une clé interne. Toute erreur Google empêche les
  suppressions restantes. Les tombstones Google sont réconciliés pour permettre le
  retour d'un créneau après annulation sans doublon.
- Preuves réelles : synchronisation initiale 27 créneaux; second passage 27
  inchangés; une réservation fictive TEST a retiré 2 créneaux (buffers compris);
  son annulation les a recréés (27 au total). Deux appels concurrents : un succès
  idempotent (27 inchangés), un `skipped_concurrent`. Google FreeBusy du calendrier
  secondaire est resté vide.
- Validation : 7/7 tests ciblés et suite complète finale `npm test` : 1 136/1 136,
  0 échec, 0 skip. Aucun événement de `seb`, aucune donnée Production ni rendez-vous
  réel n'a été modifié.
- Limite assumée : les Cron Vercel ne s'exécutent pas sur les Previews. En TEST,
  le déclencheur POST reste volontairement manuel, protégé par Vercel et un secret
  serveur. Avant une éventuelle Production, choisir le planificateur et brancher les
  déclencheurs post-réservation/annulation, puis obtenir un GO Production distinct.
- Une réservation purement fictive, déjà annulée, reste dans TEST : sa suppression
  définitive a demandé une confirmation Supabase qui a expiré. Elle ne bloque aucun
  créneau et ne contient aucune donnée client réelle.
- Production : NO-GO. `mediumia.fr`, Supabase Production et le calendrier `seb`
  restent intacts.

## Résultats concurrence TEST reçus (20 octobre 2026)

- Rapport transmis par le propriétaire : les deux scénarios sur `rdv_admin_reschedule_booking` sont PASS. Clés différentes : A réussit, B retourne `booking_changed`; 70 observations de `pg_blocking_pids(B)` montrent A comme bloqueur et `wait_event_type=Lock`. Clé identique : A réussit et B retourne `idempotent:true`, avec le même blocage observé. Le rapport indique trois PID indépendants, jobs terminés, aucun double historique et nettoyage complet. Codex n’a pas rejoué le protocole.
- Vérification indépendante post-test, en lecture seule via le connecteur Supabase TEST : fixture `seb-test` `confirmed`/`mediumia`, restaurée au 26 octobre 2026 09:00–10:00 UTC; `updated_at=2026-10-20 14:38:45.892236+00`. Acompte clair, prix nominal toujours 7000 centimes; 0 historique, job Google, hold, paiement, écriture financière, remboursement, transfert, gift-card redemption ou offre; aucun événement Google; schéma temporaire absent. Le rapport fourni mentionne aussi 0 job cron temporaire, 0 session QA active et maintien du job Lumia; ces trois points n’ont pas été vérifiés séparément par Codex.
- Ajustement local de `scripts/mediumia_agenda_concurrency_test.py` : le prix nominal `booked_price_cents` n’est plus confondu avec un encaissement. Le préflight continue d’exiger `reservation_payment_kind='none'`, acompte nul, prix nominal non négatif et absence de toutes les lignes financières liées. `--self-test` PASS, y compris cas de prix nominal 7000 accepté et acompte non nul/type avec acompte rejetés.
- Non-régression locale : 909/909 tests Node PASS. `npm test` exécute un `pretest` avec scripts `apply-*`; ceux-ci ont touché 29 fichiers suivis initialement propres. Ces seuls fichiers ont été restaurés après autorisation du contrôle système. `docs/codex-reprise.md`, `src/components/rdv/UnifiedAgenda.jsx` et tous les fichiers non suivis préexistants ont été préservés. À la clôture de cette première étape, aucun build, push, déploiement, migration, RPC mutateur ou changement Production n'avait encore eu lieu.
- Reste à valider avant clôture de la PR : préflight non mutateur complet (triggers, disponibilités/créneaux), tests authentifiés de l’API/UI agenda sur TEST et revue finale du diff. Aucun test de concurrence à relancer sans nouveau GO; Production NO-GO.

## Publication agenda et Preview TEST (20 octobre 2026)

- Commit de code publié sur `codex/admin-unified-agenda`: `97d662efa3959d201de296ba88e1f05550292207`, parent `ff4fecdc7b43bae8ab5457e832817413de2ab249`. Les cinq fichiers du commit sont le compte rendu, `UnifiedAgenda.jsx`, le module de messages, le script de préflight et ses tests. Le distant a été vérifié au SHA publié; aucun push forcé, merge ou changement de `main`.
- Build local standard : `npm run build` PASS, incluant les 909 tests du `prebuild`, Vite, la vérification du bundle ChronoSphère et le pré-rendu de 30 pages. ESLint ciblé, tests agenda 28/28, self-test Python et `git diff --check` PASS. Les réécritures temporaires du `prebuild` ont été restaurées pour les 29 fichiers initialement propres; six fichiers non suivis préexistants ont été conservés hors commit.
- Projet Vercel isolé `mediumia-agenda-test` : déploiement `dpl_HXixwfJW7AhTcswDYjSNGjuAhjQb`, état `READY`, commit Git `97d662efa3959d201de296ba88e1f05550292207`, branche `codex/admin-unified-agenda`. Preview : https://mediumia-agenda-test-arcgvblsn-seguins-projects-a1d4673f.vercel.app
- Contrôle navigateur de `/rdv` sur cette Preview : la page MediumIA répond et présente le formulaire « Connexion praticien ». L’agenda protégé après authentification n’a pas été vérifié faute de session de test disponible; aucun identifiant n’a été demandé ni saisi. Une session autorisée est nécessaire pour finir le smoke test UI.
- Aucune opération Production, paiement, remboursement, message client, modification Google, migration ou fusion. PR #165 reste ouverte; PR #156 non touchée. Production : NO-GO.

## Piste RPC HTTPS (20 octobre 2026)

- Étude sans mot de passe PostgreSQL : le RPC `public.rdv_admin_reschedule_booking(...)` existe sur Supabase TEST et son exécution est accordée à `service_role` seulement; `authenticated` et `anon` sont refusés. L’API REST PostgREST peut techniquement invoquer ce RPC en HTTPS avec une clé serveur, mais cette clé ne doit pas quitter Vercel. Le projet Vercel laboratoire a les variables TEST côté Preview (métadonnées vérifiées sans déchiffrer de secret); aucune variable ni aucun déploiement n’a été modifié.
- Préflight TEST strictement en lecture : fixture unique `seb-test`, synthétique, confirmée, sans événement Google; acompte clair; 0 historique, job Google, hold, paiement, écriture financière, remboursement, transfert, gift card ou offre; RPC présent. Le prix nominal n’est pas une preuve de paiement; le garde-fou local a été corrigé pour cette distinction. `updated_at` doit toujours être relu au lancement. Aucun RPC mutateur ni déplacement appelé dans ce préflight.
- Limite de preuve : deux POST REST parallèles sont possibles mais PostgREST ne garde pas la transaction ouverte après sa réponse et n’expose pas `pg_backend_pid`/`pg_blocking_pids` pour prouver l’attente. Un PASS conforme au protocole de concurrence exige un coordinateur serveur TEST transactionnel avec observation des verrous (ou un helper RPC temporaire, limité à `service_role`, utilisant le RPC existant et `pg_sleep`); cela implique une modification de schéma TEST et une autorisation distincte. Autre prérequis si l’on passe par `/api/rdv-admin`: une session JWT du propriétaire pour l’authentification serveur. Aucune demande de secret ou de mot de passe dans le chat.

## Automatisation locale du test de concurrence (20 octobre 2026)

- Base locale : `codex/admin-unified-agenda`, commit `ff4fecdc7b43bae8ab5457e832817413de2ab249`.
- En cours local : messages français par code API dans `src/lib/rdvAgendaMessages.js`, utilisés par `UnifiedAgenda.jsx`, et tests unitaires dédiés.
- Fixture fournie par le propriétaire : booking `50385d2d-b312-4335-9d47-2fab4a8613dd`, praticien `seb-test`, horaire initial 26 octobre 2026 à 10 h Paris. Les données distantes n'ont pas été lues dans cette préparation; le script revérifie l'identité et le vrai `updated_at` au lancement.
- Script local préparé : `scripts/mediumia_agenda_concurrency_test.py`. Le script `~/Downloads/mediumia_concurrence_test.py` a été audité et rejeté pour cette mission : il crée/supprime une réservation différente et efface des jobs Google.
- Le script dédié n'insère/supprime aucune réservation. Il vérifie l'endpoint TEST avant connexion, l'identité synthétique, le praticien/service, les déclencheurs attendus, l'absence de dépendances paiement/Google/historique, les créneaux et collisions. A/B/C utilisent trois backends indépendants; C exige `pg_blocking_pids(B)` contenant le PID de A et `wait_event_type = Lock`.
- Après les courses, la restauration passe par la RPC. Seules les lignes d'historique du booking, du propriétaire et des clés aléatoires exactes de ce run sont nettoyées; aucun paiement, Google ni rendez-vous n'est supprimé.
- Contrôles locaux : venv Python temporaire `/private/tmp/mediumia-agenda-concurrency-venv-py39`, psycopg v3.2.13 installé; `--self-test`, parsing AST et `--help` PASS. Aucun déplacement ni requête SQL exécutés. La variable de connexion n'a été fournie qu'au processus de contrôle, jamais persistée.
- Préflight distant : le tableau de bord confirme le Session pooler TEST sur 5432. Le mot de passe a été copié depuis Mots de passe macOS sans l'afficher, utilisé en mémoire, puis le presse-papiers a été vidé. Deux tentatives pooler ont échoué en authentification après la rotation. Une tentative directe de diagnostic a également échoué, mais ses détails sont masqués; l'identité DB et le fixture n'ont donc pas été lus. Aucun SQL du préflight n'a été exécuté.
- Diagnostic final (20 octobre) : Supabase Connect affiche explicitement le Session pooler TEST `aws-1-eu-west-3.pooler.supabase.com`, port `5432`, utilisateur `postgres.wnbwhnqiulsdjcvkuwos`, base `postgres`; mode Session et proxy IPv4 confirmés. L’app Mots de passe a été déverrouillée par le propriétaire; l’encodage URI a été validé en mémoire et le presse-papiers vidé ensuite. L’unique lancement `--preflight-only` a échoué avec une erreur de connexion autre, sans classification `28P01` ni signature réseau/IPv6 reconnue. Aucun détail du pilote ni secret n’a été conservé ou rapporté. Le préflight n’a pas atteint les requêtes de contrôle; aucun déplacement/SQL métier n’a été exécuté. STOP : ne pas réessayer, ne pas réinitialiser le mot de passe, ne pas tenter le direct ni les déplacements avant diagnostic séparé et nouvelle autorisation.
- Le mode concurrence `--execute-test-only` n'a pas été exécuté et attend un GO final après préflight réussi. Aucun commit, push, déploiement ou action Production.
- Production : NO-GO.

## Correctif local - simulation agenda TEST sans connexion Google

- Base : branche `codex/admin-unified-agenda`, HEAD local `5b501841`.
- Ajoute un mode de simulation fermé par défaut, activable uniquement par
  `RDV_AGENDA_TEST_SIMULATION=true` dans le Preview du projet Vercel agenda TEST,
  avec l'URL Supabase TEST exacte, le praticien `seb-test`, une adresse
  `qa-interface-...@example.invalid` et `google_event_id IS NULL`.
- Seule la lecture Google d'occupation est omise pour ce jeu de démonstration.
  Les requêtes PostgreSQL de disponibilité et la RPC transactionnelle
  versionnée/idempotente restent obligatoires; les contrôles financiers SQL ne
  sont pas modifiés. Toute autre réservation garde le contrôle Google et renvoie
  `google_calendar_unavailable` si le calendrier est indisponible.
- Vérifications locales : tests agenda ciblés 11/11, ESLint cible et build Vite
  réussis (avertissement préexistant de chunk > 500 kB). Aucun accès Supabase,
  Google, PayPal, e-mail/SMS, migration, push ou déploiement n'a été effectué.
- Restant : revue du diff. Ne pas activer la variable distante, pousser ni
  déployer sans autorisation distincte; vérifier ensuite uniquement le Preview TEST.
- Production : NO-GO.

## Reprise du 18 octobre 2026 - agenda unifie, lot 2

- Projet : seb241181/mediumnia-site ; branche locale codex/admin-unified-agenda.
- PR cible : #165, brouillon. PR #156 conservee sans modification.
- GO du proprietaire : developpement et tests locaux uniquement ; aucun remboursement,
  message client, migration distante, fusion ou changement Production.
- PR #165 demande un reschedule idempotent Paris avec verrou/version, outbox Google
  durable, annulation par le vrai parcours Lumia, historique et aucun remboursement
  automatique. Sa consigne antérieure « aucune action distante » reste respectee ici.
- Termine localement : replanification owner-only, validation des disponibilites,
  buffers, duree de service et heure DST; transaction SQL versionnee et idempotente;
  outbox Google avec reprise GET avant tout second PATCH; historique des deplacements
  et des intentions Lumia; acces a Lumia avec brouillon date/heure sans execution auto.
- Aucun email client ni paiement/remboursement n'est declenche par ces actions.
  Google-only reste sans client/paiement; le registre MediumIA n'est pas affirme comme
  verification provider. Les arrhes restent bloquees aux gardes du noyau Lumia.
- Migration additive preparee seulement :
  supabase/migrations/20261018165006_rdv_agenda_operations.sql. Aucun DDL distant.
- Tests finaux : npm test 902/902, 0 echec, 0 skip; build complet reussi avec
  902 tests, controle bundle ChronoSphere V2 et 30 routes. Tests cibles agenda 16/16.
- ESLint cible sur operations/agenda reussi.
- Test navigateur local et captures non executes : la dependance `playwright` est
  absente de ce checkout. Tentative sur serveur loopback arretee sans appel externe.
- Le cycle npm test/build a ete execute dans une copie jetable car les hooks apply-*
  reecrivent des sources. Deux ancres de patch historiques ont ete alignees au nouveau
  wiring de Lumia. Les sorties de validation n'ont pas ete integrees a la branche.
- Blocage : Docker local absent; PostgreSQL multi-connexion, isolation Supabase TEST,
  transactions Google reelles et parcours authentifie TEST restent non verifies.
  Aucun evenement Google reel n'a ete deplace/annule. La politique n'invente pas de
  difference de remboursement avant/apres H-48 : annulation Lumia existante, aucune
  restitution automatique, arrhes a rapprocher separement.
- Restant : revue SQL avec moteur PostgreSQL; tester concurrence vraie, fuseau/DST,
  buffers, erreurs Google ambigues et reprise; tester les cas <48h/>48h contre TEST;
  verifier affichage admin authentifie TEST; trier les alertes npm audit avant toute
  mise en production.
- Prochaine action exacte : revue technique finale du diff puis commit/push de la
  branche et mise a jour de PR #165 effectues. Commit lot 2 :
  b2b5f13c6e50bb9cc491799148a11ef94dad68b3. La PR reste brouillon, ouverte et non
  fusionnee. Vercel a demarre automatiquement un Preview apres le push; ne pas l'ouvrir
  tant que l'isolation TEST n'est pas prouvee. Ne lancer aucun deploiement manuel.
- Prochaine action exacte : demander un GO distinct pour appliquer la migration sur
  Supabase TEST isole; apres ce GO, executer concurrence PostgreSQL multi-connexion et
  verification authentifiee TEST. Aucun GO TEST recu dans cette etape.
- Production : NO-GO. Aucun secret, donnee client, migration distante ou action externe
  conservee ou executee dans cette etape.

## Revue corrective PR #165 - securite et reprise

- Commentaire de revue traite : #6252742534. La relation PostgREST utilise maintenant
  le filtre sur l'alias `practitioner.owner_id`; la route `agenda-sync` passe par le
  meme helper owner-only que les autres actions agenda.
- Rejeu reschedule : le serveur cherche d'abord l'historique idempotent du proprietaire
  et rejoue le resultat enregistre avant de comparer la version stale ou de recalculer
  les disponibilites. Une cle reutilisee pour un autre creneau est refusee. Un replay
  exact peut relancer le job Google par sa cle durable sans refaire la mutation DB.
- Outbox : un job `pending` orphelin ou `retry` est reprenable par l'action explicite
  owner-only; les erreurs ambigues Google sont reconciliees par GET avant PATCH. Il n'y
  a pas de worker/cron automatique prouve : la reprise depend du retry explicite dans
  l'agenda ou du replay reschedule. Les jobs `review` restent bloques pour intervention.
- Tests locaux de la correction : tests cibles agenda 8/8 reussis, incluant perte de
  reponse puis replay exact sans RPC supplementaire, conflit de cle, reprise pending,
  refus owner fail-closed, PATCH ambigu sans deuxieme mutation et erreur permanente
  en revue. Suite complete : 904/904, aucun echec ni skip; build complet dans une
  copie propre reussi, bundle ChronoSphere V2 verifie et 30 pages generees; ESLint
  cible et verification syntaxique reussis.
- Isolation relue sans dechiffrer de valeurs : Supabase TEST confirme `wnbwhnqiulsdjcvkuwos`;
  les tables `rdv_booking_action_history` et `rdv_calendar_sync_jobs` sont absentes,
  conforme a une migration encore non appliquee. Sur Vercel `mediumia-site`, aucune
  variable Preview ciblee pour `codex/admin-unified-agenda` n'a ete trouvee; des variables
  Preview partagees existent. Leurs valeurs n'ont pas ete dechiffrees, donc la cible
  Supabase et l'absence de capacite d'e-mail reel ne sont pas demontrees. Ne pas ouvrir
  ni utiliser la Preview comme environnement de test. Aucun secret n'a ete dechiffre.
- Blocage publication : pousser sur la branche declenche le deploiement Preview Vercel;
  sans isolation prouvee, la nouvelle version ne doit pas etre publiee/ouverte. Les
  corrections restent locales jusqu'a configuration Preview ciblee TEST sans e-mail
  reel, puis nouvelle verification des seuls noms/cibles d'environnement.
- Restant : migration jamais appliquee; concurrence PostgreSQL multi-connexion, vraie
  auth PostgREST et Google TEST non valides. Pas de worker/cron : reprise de l'outbox
  manuelle owner-only, pas d'engagement de reprise automatique. Aucun remboursement,
  message, mutation Google ou action Production.
- Prochaine action exacte : isoler les variables Preview de `codex/admin-unified-agenda`
  sur Supabase TEST et neutraliser tout transport d'e-mail; ensuite seulement pousser
  la correction pour mise a jour du diff PR #165. Demander ensuite un GO distinct avant
  migration TEST et essais multi-connexion. Ne pas ouvrir la Preview avant preuve.
- Production : NO-GO. PR #156 preservee, migrations non appliquees, aucun changement Google.

## Reprise du 18 octobre 2026 - agenda administrateur

- Projet confirme par le proprietaire : seb241181/mediumnia-site ; issue
  seb241181/mediumia#1 = cahier des charges uniquement.
- Checkout propre isole : /private/tmp/mediumia-unified-agenda.
- Branche : codex/admin-unified-agenda ; base main recuperee :
  23a5df6f06d73984312695e8d3727bcba9d6d694.
- Audit source et plan : docs/admin-agenda-audit.md. Les preuves PayPal historiques
  ci-dessous sont conservees, sans refaire les audits ni modifier la PR #156.
- Termine : lecture issue, clarification depot, audit cible auth/RDV/finance/
  Google/Lumia. Aucun acces ni changement de donnees Production.
- Termine : consultation owner-only, vues jour/semaine/mois Paris, filtres et detail
  des paiements du registre. Pas de verification PayPal distante revendiquee.
- Restant : replanification/annulation protegees, historique, modalite choisie,
  validation authentifiee TEST. Ce lot est volontairement non executable en mutation.
- Blocage technique identifie : le sync Google existant ne deplace pas les
  evenements lies ; ne pas le reutiliser comme une replanification.
- Tests de cette branche : 15 nouveaux tests serveur passes ; npm test 896/896,
  build complet reussi avec 896 tests prebuild, lint cible reussi, 18 controles
  navigateur desktop/mobile fictifs et externes bloques. Captures agenda-captures.
- Les scripts apply-* generent 29 changements hors scope, retires de ce checkout
  uniquement depuis l'index contenant le lot manuel. Ne pas les committer.
- Prochaine action : concevoir la replanification atomique et l'outbox (version,
  conflits/buffers, paiements en cours, reprise Google), puis presenter le SQL local
  avant application distante. Ne pas activer les boutons sans ces protections.
- GO developpement et tests isoles. NO-GO Production, paiement/remboursement reel,
  envoi client, migration distante et fusion. Aucun secret conserve ici.
- Premier commit fonctionnel : 2409ef54f7dc320585eab31ca665867368d8357b.
- PR #165 creee en brouillon, branche poussee ; PR #156 inchangee. Controle GitHub :
  Vercel Preview automatique en cours au premier controle, pas de validation distante
  revendiquee. Aucun deploiement manuel ni Production lance.
- Demo locale fictive : http://127.0.0.1:4193/tests/fixtures/unified-agenda-preview.html?demo
  (serveur Vite local ; aucune donnee/authentification reelle).

## Archives PR #156

## Reprise du 15 octobre 2026 - synchronisation et preflight TEST

- Checkout : /private/tmp/mediumia-pr156-test-validation ; les anciens checkouts
  ne sont plus presents. Aucun travail des autres branches touche. Chemin sans espace
  requis par deux tests existants (leur conversion URL locale est incorrecte).
- PR #156 ouverte/en brouillon, correctif 6dd3a7e1169cf4d54825172bbbe05247df64b529.
- Main recupere : 2465ba068d7935e9bcb33d8fc4deb6e92e7681fa (fusion #157).
- Integration main sans conflit ; les cinq fichiers Coulisses sont identiques a main.
- Supabase TEST wnbwhnqiulsdjcvkuwos interroge uniquement en lecture : colonne absente,
  table compatible, RLS/FORCE RLS actifs et aucun trigger applicatif.
- Aucun DDL distant, paiement, webhook externe, e-mail ou modification Production.
- npm ci verrouille, sans scripts d'installation. npm test final : 868/868, aucun
  echec/skip. Premier passage sous New project : 866/868 a cause du chemin encode.
- Build complet : reussi, 868 tests prebuild, bundle V2 verifie, 30 pages prerendues.
  URL Supabase TEST et cle factice de compilation, aucun secret ni acces metier.
- Sorties generees npm exclues du commit ; fichiers Coulisses identiques a main.
- Registre webhook et RPC claim/finish presents sur TEST, ne pas les reappliquer.
- Rapport/protocole : docs/paypal-test-validation-preflight.md.
- Prochaine action : demander GO migration TEST, sans transaction Sandbox. Une fois
  la colonne verifiee, demander un GO distinct avant le scenario concurrent prepare.
- Attendre ensuite deux GO distincts : migration TEST, puis transactions Sandbox.
- Production : NO-GO ; ventes suspendues et PR en brouillon.

## Mission actuelle

Les sections ci-dessous conservent les preuves de la phase precedente ; le point
de reprise du 15 octobre ci-dessus est prioritaire.

Corriger le faux 409 paypal_capture_unconfirmed et les confirmations concurrentes.
Base exacte : c520bd5c7839aad2197c0aea7ab8ee3bb2e43fd4, branche distante
fix/guidance-paypal-repair-isolated. Checkout isole :
/private/tmp/mediumia-pr156-reconciliation. Worktree historique sale preserve.

## Termine

- Diagnostic du dernier commentaire GitHub repris, sans refaire l'audit Live.
- Regression reproduite : 409 avant correction, puis 503 retryable apres correction.
- Claim DB durable et reconciliation GET bornee implementes, migration locale seulement.
- 23/23 tests cibles, incluant concurrence, un seul POST, reprise et notification unique.
- PostgreSQL local : 5/5 (4 scenarios + test parent), huit connexions/transactions,
  rollback, claim durable, transition paid unique et nouvelle commande possible.
- Suite complete finale : 868/868, zero echec/skip (egalement executee par prebuild).
- npm run build : reussi depuis un checkout sans sorties pretest, bundle V2 valide.
- ESLint cible : reussi.
- Rapport : docs/paypal-capture-reconciliation.md.

## Restant / prochaine action exacte

Verifier le diff indexe et committer uniquement le correctif sur la branche de la PR #156.
Les scripts pretest/prebuild reecrivent des sources et ne sont pas idempotents entre
deux executions : retirer leurs sorties uniquement du checkout cree ici, jamais du
worktree historique. Build valide avec URL publique TEST et cle factice non secrete.
Ne pas reutiliser les credentials ni relancer une transaction Sandbox reelle.

## Limites / decisions

- Ancien audit des huit ordres termine ; ne pas le recommencer.
- Ancien essai Sandbox : capture unique, faux 409 identifie (rapport conserve dans
  /private/tmp/mediumia-pr156/docs/paypal-sandbox-b-results.md).
- Vrai webhook signe et authentification complete de l'admin Preview non valides.
- Claim sans POST apres crash : examen manuel, jamais reset automatique.
- Migration claim preparee et testee localement seulement ; son absence ferme le POST.
- Aucun jeton, serveur d'essai ou collecteur e-mail lance ; cluster PostgreSQL temporaire
  arrete apres suppression de la base jetable. Aucune transaction PayPal dans cette mission.
- GO developpement/tests simules et locaux. NO-GO production, migration distante,
  transaction reelle, fusion et ventes. Aucun secret dans ce point de reprise.

## Travaux anterieurs conserves

- Six P0 precedents : signature PayPal serveur, correlation webhook par order_id puis
  GET, registre prive event_id/capture_id, erreurs transitoires, timeouts et fixtures.
- Validation historique : 32 tests cibles, 854 tests complets, ESLint et build reussis.
- Commits precedents : 4db54de3107354bb8d3d60e9c03827b43fc7566e et
  8cf8855bbbb0b27104ba6e889ae72acc10859343. Preview historique READY,
  POST non signe rejete HTTP 401. Ces preuves ne valent pas webhook signe reel.
- Depuis : laboratoire TEST cree/configure, migration registre appliquee sur TEST,
  solution B executee sans relais public. Ne pas reprendre les etapes historiques
  indiquant encore le contraire dans d'anciens rapports.
- Checkpoint historique complet et rapports Sandbox : /private/tmp/mediumia-pr156/docs/.
# Paiement des rendez-vous — reprise des tentatives

- Branche `codex/rdv-checkout-retry`. Les créations simultanées côté navigateur partagent une requête. Après expiration, le nouvel identifiant n’est utilisé qu’au prochain clic. Après échec, une pause est imposée dans le formulaire actif. Les seuils serveur restent à 10/h et 30/j.
- Les 429 distinguent les fenêtres dans le journal technique et proposent une attente conservatrice via `Retry-After`. Les erreurs réseau de création sont signalées par un code fixe. Aucun changement de capture, de rapprochement ni de base.
- Un compteur agrégé ne permet pas d’attribuer les appels à une personne ni de prouver la cause du premier échec. Contrôler les étapes et codes anonymisés lors d’une prochaine occurrence.
- Revue PR #224 : le partage est désormais limité à la paire identifiant de checkout / choix de paiement. Une réponse obsolète ne met pas à jour le formulaire et une approbation obsolète ne déclenche pas de capture. Les délais de sécurité restent partagés entre les choix.


## 14 décembre 2026 — Réservations non finalisées, recette TEST

Branche codex/rdv-inacheves. Migration 20261214170445_rdv_incomplete_followup appliquée une seule fois sur TEST. Version locale alignée sur le registre. Aucun envoi ni changement de Production.
- RLS active sur les deux tables, anon/authenticated sans droits, service_role en lecture seule sur l'activation. FOR SHARE incompatible retiré, contrôle répété lors de la prise en charge.
- 10 tests ciblés réussis. Build et 1384 tests précédents acquis. Chrome isolé, fermeture complète après commande simulée, avertissement visible, zéro capture. Fermeture, refus et réseau simulés à 390 et 1440 px.
- Cinq états relus en SQL après commit. Test de capture tardive fictive, virement et réservation manuelle sans autorisation d'envoi. Deux sessions simultanées avec verrou constaté via pg_blocking_pids, un seul droit d'envoi. Tâches retirées et données QA supprimées, 24 tentatives et 24 paiements avant et après. Zéro activation.
- Hermès en lecture seule via le bilan existant du propriétaire, incomplete_report.new_24h, upcoming_48h et review (identifiants). null si lecture indisponible. Aucun droit direct supplémentaire. Les 12 contacts restent à pointer manuellement dans Secrétariat > Demandes > Réservations non finalisées.
- Preview protégée statique, sans connexion externe, données fictives en mémoire. https://mediumia-agenda-test-r0ga7xn66-seguins-projects-a1d4673f.vercel.app
- Reste à valider séparément : parcours authentifié PostgREST et fréquence avant toute activation. Cron quotidien 07:00 UTC, dix candidats prioritaires par praticien, seuls les ordres VOIDED strictement vérifiés sont admissibles. Pas de garantie pour les créneaux proches. Aucun envoi rétroactif.
- Retour arrière : laisser RDV_INCOMPLETE_NOTICE_ENABLED désactivé et la table d'activation vide. Retirer la Preview ou revenir au commit applicatif antérieur, conserver l'historique et la migration additive. Ne jamais réémettre les avis claimed/review. Production NO-GO.

## Lumïa Oracle — fiabilité et continuité P0/P1 · TEST local

- Branche codex/lumia-p01 issue de lumia/api-continuite (1605e87c), synchronisée localement avec main (0935e133). Aucun changement distant.
- Droits par adresse vérifiée et gestion propriétaire, historique des décisions, budget estimatif quotidien UTC (LUMIA_DAILY_USD_CENTS, défaut 100, pause à 0), demandes idempotentes, reprise de sauvegarde signée 15 min. Une réponse non conservée ne peut pas être reconstituée après perte complète.
- Contexte du fil, histoire et repères symboliques facultatifs. Les deux derniers sont saisis et modifiables par le membre. Supprimer un fil ne supprime pas les repères indépendants.
- Contrôle des 45 cartes numérotées 0 à 44 par les rectos 004 à 048 du dossier d’impression. Table et notice 003 concordantes pour Le Pont (7) → Le Passage (piste 4) et L’Empreinte (12) → La Guérison (piste 7). 36 liens, 34 cartes associées, deux doubles associations (39 et 43), 11 sans piste officielle.
- Preuves locales sur données fictives : 46 tests ciblés, ESLint ciblé, build isolé et 1 532 tests sans échec ni omission. PostgreSQL local jetable, blocage observé via pg_blocking_pids, réservation de coût unique et finalisation idempotente. WebKit simulé 320/390/430 px, brouillon et reprise, mémoire, 51 échanges, sélection et focus. Aucun appel IA payant.
- Migration 20261219120000_lumia_reliability.sql préparée et testée localement uniquement. Avant recette distante, vérifier les deux migrations Lumïa précédentes, les fonctions et rôles, la compatibilité du référentiel privé et l’isolation TEST. Tester deux comptes fictifs, suspension et effacement, iPhone réel et qualité des dialogues avec autorisation. Retour arrière prudent : suspendre le service, conserver les tables et historiques, restaurer uniquement un couple application/fonctions compatible après revue des droits. Ne jamais réouvrir une ancienne RPC sans contrôle.
- NO-GO Production. Aucune publication, aucune migration distante, P2 hors périmètre.

## Lumïa — recette distante TEST
- Migration lumia_reliability appliquée à Supabase TEST. Nom local aligné sur 20261219213903, ne pas rejouer le fichier antérieur 20261219120000.
- 48 tests ciblés PASS, ESLint ciblé, PostgreSQL local concurrent PASS. TEST distant avec deux utilisateurs fictifs et rollback réussi (notes, effacement, historique, idempotence, plafond). Après contrôle, 18 échanges, zéro demande et zéro note. Aucun accès direct authenticated aux notes ni à lumia_begin.
- GPT-6 Luna conservé. Budget mensuel UTC LUMIA_MONTHLY_USD_CENTS par défaut 300, alerte visuelle au chargement du pilotage à 80 %. Provision prudente au tarif écriture cache.
- Publication Preview refusée par le contrôle automatique sur le projet partagé. Reprendre sur un laboratoire TEST à variables isolées. Tester le référentiel privé, connexion iPhone et dialogue après validation des dépenses. Aucun appel IA facturé. Production NO-GO.

### Laboratoire Lumïa indépendant
- Projet mediumia-lumia-test (prj_mH0CbidGFBxBGVO4nQ3GtDGhKsxv), protection active, seul domaine mediumia-lumia-test.vercel.app. mediumia.fr et www.mediumia.fr restent rattachés au projet distinct mediumia-site, déploiement Production READY.
- Premier déploiement du laboratoire automatiquement classé Production selon la documentation Vercel, retiré. Contrôle : zéro déploiement. Aucun secret Production utilisé.
- Preview uniquement : URL Supabase serveur et navigateur TEST wnbwhnqiulsdjcvkuwos, clé publique renseignée, LUMIA_MONTHLY_USD_CENTS=5, LUMIA_DAILY_USD_CENTS=5, LUMIA_ORACLE_ENABLED=false.
- Variables manquantes : LUMIA_SUPABASE_TEST_KEY, OPENAI_API_KEY, LUMIA_ACCESS_SECRET, LUMIA_ORACLE_REFERENCE_JSON. Toutes de type Secret, exclusivement Preview. Conserver 5 cents comme limite mensuelle et journalière pendant la recette ; cible mensuelle de 300 cents après validation distincte. Préparer un état de déploiement compatible avec la règle du premier déploiement Vercel, sans secrets ni accès applicatif pour une éventuelle initialisation.
- Prochaine action : configuration des secrets dédiés via Vercel et vérification de leur provenance, puis Preview strictement isolée et recette à budget limité. Aucun appel IA facturé. Production NO-GO.

### Amorçage du laboratoire Lumïa
- Déploiement statique neutre READY, classé Production du laboratoire exclusivement par la règle de premier déploiement, sans API, secrets ou données. HTTP anonyme 302. Aucune action sur mediumia-site.
- Référentiel privé généré localement à partir des sources canoniques de lumia-renaissance 0.2.1 ; validation parseLumiaReference 45 cartes, 12 méditations, 36 liens. Fichier temporaire privé : /private/tmp/lumia-reference.JyuLgEnY/reference.json. Ne pas versionner.
- Deux tentatives d'installation via stdin CLI refusées par le CLI (git_branch_required, même avec --yes). Variables privées encore absentes. Aucune dépense.
- Étape suivante : créer une clé Supabase TEST dédiée et la renseigner via interface Vercel Secret Preview uniquement ; puis clé OpenAI TEST et secret aléatoire, référentiel privé. Valider l'isolation et le plafond 5 cents avant toute génération. NO-GO MediumIA Production.

### Preview Lumïa activée et isolée
- Quatre secrets installés par Sébastien, portée Preview uniquement. Health réel : ready=true, toutes vérifications true. Diagnostic réel : preview=true, testDatabase=true (lecture HTTP avec clé serveur TEST), monthlyCents=5, dailyCents=5, generationEnabled=true, externalServiceVariablesPresent=[]. Aucun secret affiché.
- Deuxième déploiement neutre READY en Preview, HTTP anonyme 302 ; déploiement applicatif ensuite autorisé. Correctif du motif .vercelignore pour inclure site/index.html. Formulaire Lumïa réel observé sur le laboratoire. Preview active READY : https://mediumia-lumia-test-bytofxbym-seguins-projects-a1d4673f.vercel.app/lumia
- Garde API du laboratoire limitant les routes à Lumïa et refusant tout environnement sauf Preview, URL TEST et plafonds à 5 cents. Aucun déploiement sur mediumia-site. La page neutre initiale reste seule cible Production du laboratoire.
- Compteur SQL TEST avant recette : 1 accès actif, 0 micro-USD ce mois. Prochaine action : connexion du propriétaire avec son compte TEST autorisé (pas de mot de passe transmis), démarrer des échanges fictifs, vérifier usage réellement retourné et mémoire, terminer avant 5 cents. Aucun appel IA encore effectué.

### Recette conversationnelle réelle — laboratoire Lumïa
- Session TEST propriétaire connectée. Trois réponses GPT-6 Luna reçues via l'interface et trois demandes terminées en DB. Tirage fictif poterie cartes 7 et 12 : images et titres corrects, méditations Le Passage et La Guérison exactes, conseil symbolique contextualisé ; deuxième réponse reprend la poterie sans répéter la question.
- Après rechargement, session conservée ; conversation enregistrée accessible par menu Historique, 2 réponses et cartes restaurées. Le fil n'est pas réouvert automatiquement par ce rechargement.
- Repères initialement vides. Enregistrement de deux repères fictifs, rappel exact dans une nouvelle conversation non conservée, rectification vérifiée en DB. Après confirmation de nouvelle conversation, contrôle navigateur interrompu (timeout deux fois), rappel du repère rectifié non testé. Suppression ciblée des seuls repères fictifs via SQL : 1 ligne supprimée, 0 restant. Deux échanges fictifs conservés pour consultation ; aucun autre historique modifié.
- Compteur agrégé : 19 349 tokens entrants, 430 sortants, provision prudente 2 635 micro-USD (0,002635 USD ; coût standard estimé 0,002150 USD hors cache). Trois générations terminées. Plafond 0,05 USD maintenu, budget cible futur 3 USD/mois. Facture fournisseur non rapprochée.
- Preview utilisable pour validation personnelle/iPhone : https://mediumia-lumia-test-bytofxbym-seguins-projects-a1d4673f.vercel.app/lumia. iPhone physique à valider. Aucune fusion ni modification Production. NO-GO Production.

### Dictée française — correctif iPhone
- Correctif contextualisé des nombres en lettres et mixtes, sans découper les composés hors plage ; conserve ordre et limite 7. Commit c9df2a78a95f11ca786476e9d8186b7b270b64c1 ; 29 tests ciblés PASS, ESLint et diff check PASS.
- WebKit local 320/390/430 : la dictée exacte « j'ai pris quatre cartes, la 12, la 33, la 42 et la une » soumet [12,33,42,1] et les quatre illustrations dans cet ordre. Réseau simulé, aucun appel IA. Preview TEST finale READY : https://mediumia-lumia-test-63pcckd5o-seguins-projects-a1d4673f.vercel.app/lumia. iPhone réel à revérifier.
### Audit accès acheteurs, sans développement
- Main GitHub : OraclePage utilise le lien PayPal NCP externe ; lib/lumiaOracle.js absent. Boutique et lien identiques dans le snapshot local. Aucun retour de capture ni rapprochement Oracle→Lumïa dans les sources examinées.
- Branche TEST : registre 500, réservation manuelle e-mail (grant), suspension/restauration, propriétaire authentifié, adresse vérifiée et rattachement au compte commun. Aucun motif cadeau distinct ni référence de transaction. Auth Supabase existante, persistance par défaut ; code e-mail connexion sans création automatique si absent, parcours de création distinct.
- Proposition à valider avant développement : vérifier si le lien PayPal actuel fournit les événements/identifiants nécessaires pour une attribution idempotente et sûre ; sinon commande dédiée Orders API réutilisant les mécanismes existants ; octroi depuis capture confirmée, source achat/ancien/cadeau, réconciliation des pertes, gestion quota sans compromettre l'accès payé, refus des achats incertains. Connexion unique MediumIA, première vérification e-mail après autorisation ; aucun compte Lumïa séparé.
- Aucun changement PayPal, données, Production ni implémentation de l'intégration. PRODUCTION NO-GO.

### Oracle — accès Lumïa automatique après paiement
- Lien NCP fixe actuel : aucune référence de commande MediumIA ou adresse de bénéficiaire liée côté serveur dans le code. Webhooks PayPal limités à leur app selon la documentation officielle ; compatibilité réelle du lien historique non démontrée. Nouveau parcours Orders API Sandbox exclusivement, prix 29,90 + livraison 4,79 = 34,69 EUR, consentement CGV enregistré, vérification de commande, montant, devise, marchand, référence, capture complète, livraison métropolitaine.
- Création idempotente et réconciliation GET, capture sous claim atomique, notifications PayPal vérifiées par API, retour navigateur et événement APPROVED partagent le même claim. Pas de nouvelle capture après réponse incertaine ; réconciliation par GET, dossier à vérifier si aucune capture n'est confirmée.
- Registre étendu au-delà de 500, anciennes lignes conservées, accès distincts par source, cadeaux attribués au bénéficiaire, achats répétés pour une même adresse enregistrés sans dupliquer l'accès. Une suspension existante reste à traiter par le propriétaire (paid_review). File transactionnelle d'envoi unique, expédition inactive en TEST. Un traitement ambigu de notification conserve sa réservation en attente de vérification. Accès commun Supabase par code e-mail, persistance par défaut, badge Mon espace.
- Migration 20261219223851_lumia_oracle_purchases appliquée UNIQUEMENT sur wnbwhnqiulsdjcvkuwos ; nom local aligné sur registre. Preflight 500 accès dont 1 attribué, 23 échanges, 6 demandes, 0 repère. Recette SQL distante sous rollback PASS (commande, cadeau, compte vérifié, répétition, accès historique, permissions), contrôles finaux identiques, zéro commande, notification ou compte QA restant. Ne pas rejouer.
- PostgreSQL local jetable : contention réelle A 59509/B 59517 Lock, deux retours paid, un seul accès et une notification ; 501e accès et au-delà, capture dupliquée annulée atomiquement, anciens/cadeaux, suspension/restauration, droits PASS. Playwright WebKit local 390/1440, formulaire prérempli, cadeau, CGV, paiement simulé sans réseau. 57 tests directement ciblés PASS ; build isolé complet 1543 PASS, ESLint ciblé PASS. Aucun paiement, e-mail ou appel IA réel.
- Le laboratoire mediumia-lumia-test n'a pas de config PayPal Sandbox. Suite : préparer Preview du parcours Oracle avec API restreinte et PAYPAL_ENV=sandbox, PAYPAL_ORACLE_ENABLED=true, PAYPAL_CLIENT_ID et PAYPAL_CLIENT_SECRET Sandbox, PAYPAL_ORACLE_MERCHANT_ID et PAYPAL_ORACLE_WEBHOOK_ID Sandbox. VERCEL_URL du laboratoire détermine le retour. Le webhook externe doit être validé sans exposer de secrets ni affaiblir la protection ; la vraie transaction et livraison signée restent NON TESTÉES. Préserver la Preview Lumïa dictée et budget 0,05 USD en recette, cible 3 USD/mois. Aucun push/merge/déploiement Production, NO-GO.

## Lumïa Oracle · finalisation TEST du 20 décembre 2026

Branche codex/lumia-p01. Aucun changement de Production. Supabase TEST wnbwhnqiulsdjcvkuwos uniquement, migration 20261220080851_lumia_oracle_finance appliquée et vérifiée. Ne pas rejouer. Laboratoire privé mediumia-lumia-test, registre de recette /registre sur mediumia-lumia-test-kyiszfxgp-seguins-projects-a1d4673f.vercel.app. Contrôle HTTP 200 et API comptable anonyme 401. Pas de nouvelle vente sur cette Preview. Pas de test propriétaire de l'écran complet, ni d'OTP ou d'envoi.

- Deux commandes fictives Sandbox vérifiées par GET vendeur, capture et montant. Deux rapprochements simultanés par commande sans doublon. Deux notifications internes avec adresse d'expédition complète. Aucune notification e-mail expédiée. TVA de recette 2000 points de base sur le total port compris, instantané par vente, variable ORACLE_VAT_BPS à confirmer avant Live.
- Auth TEST réelle par mot de passe éphémère, adresses fictives validées par admin TEST. Achat perso et cadeau, plus ancien acheteur. Deux connexions par compte, catalogue 45 cartes HTTP 200 à chacune. Refus avant attribution et refus d'inventaire pour l'ancien acheteur. Attribution legacy via RPC avec identifiant propriétaire TEST dans le banc, pas un clic du propriétaire. Trois comptes fictifs conservés, sessions de test déconnectées.
- Remboursement partiel puis total simulé sous rollback. Ensuite vrai remboursement PayPal Sandbox de la vente personnelle uniquement. Signature vérifiée sur corps brut côté fonction TEST, puis vérifiée via PayPal dans le handler en Preview privée avec relais manuel. HTTP 200 refunded puis 200 replay. Une seule écriture négative, une seule suspension, accès cadeau et ancien toujours actifs. Aucune notification externe client. Total net des remboursements 3469 TTC, 2891 HT, 578 TVA, frais 286 et aucun frais restitué, net PayPal 3183 centimes.
- Webhook Sandbox supprimé et absence vérifiée via API, fonction temporaire Supabase supprimée (404 GET et POST), table transitoire supprimée, trois déploiements de contrôle retirés. Aucun accès de contournement créé. Seul PAYMENT.CAPTURE.REFUNDED réellement livré. Vérifier la livraison directe des événements d'achat et la reprise hors ordre avant activation.
- PostgreSQL local PASS verrou 87041/87049, remboursements et droits distincts. Build complet isolé 1545/1545 PASS après autorisation loopback, quatre erreurs ESLint existantes vérifiées contre HEAD (rdv-admin, AccountingSection). Tests ciblés 15/15 PASS. Aucune génération IA, plafond TEST 0,05 USD, cible mensuelle 3 USD.
- NO-GO Production. Confirmer taux et politique de remboursement, recette écran propriétaire et export, configuration Live séparée à développer sous GO, ne jamais inclure les données Sandbox. Déploiement futur en mode fermé, migration additive, validation en lecture seule puis activation distincte. Retour arrière par fermeture des nouvelles commandes, préserver rapprochement des opérations en cours, registre, remboursements et audit. Aucun DROP financier.

## Lumïa — reprise du webhook et prévisualisation CSV
Preview privée https://mediumia-lumia-test-dlm3sze1r-seguins-projects-a1d4673f.vercel.app/registre (Ready, redirection anonyme HTTP 302). TEST uniquement.
PayPal Sandbox a relivré sur demande un événement de remboursement déjà enregistré. Incident de traitement simulé, reprise automatique retry/replay/done, deux tentatives, charge effacée. Toujours deux commandes, un remboursement, une suspension et zéro envoi. Webhook supprimé, fonction retirée (404 GET et POST), table éphémère et console Vercel retirées. Aucun traitement périodique permanent.
23 tests ciblés réussis, build laboratoire OK. Une expédition à examiner. Export attendu sur trois mouvements en centimes TTC 3469 HT 2891 TVA 578 frais 286 net 3183. Ouvrir le registre propriétaire TEST, actualiser, vérifier l’avis unique, télécharger et comparer le CSV, essayer docs/lumia-test/anciens-acheteurs.csv. Aperçu fictif uniquement, sans attribution.
Production NO-GO. Avant bascule, confirmer TVA et frais avec comptable, tester livraison spontanée de capture et reprise persistante après redémarrage, isoler les secrets et la file permanente, vérifier les permissions et la restauration. Préparer séparément la validation transactionnelle des imports avec nouvelle vérification des droits sous verrou et rattachement après vérification e-mail, sans création forcée. Après GO distinct, sauvegarde vérifiée, changements SQL additifs, déploiement désactivé puis ouverture progressive après rapprochement. Retour arrière par fermeture des nouvelles ventes et imports, maintien de la réception signée et réconciliation des captures en cours, conservation des droits, journaux et écritures, restauration applicative compatible. Aucun renvoi automatique.
Recette propriétaire authentifiée réussie. Deux commandes visibles, une alerte et une remboursée à ne pas expédier. Totaux écran conformes à SQL. Export déclenché mais fichier non retrouvé dans Téléchargements. Sélection automatisée du CSV fictif bloquée par Chrome. Vérifier manuellement ces deux fichiers dans la Preview sans élargir les permissions. Aucun import ni envoi.

## Lumïa — contrôle local sans import
44 ventes distinctes par référence et 43 adresses. Les 43 lignes acheteurs figurent dans le contrôle. Une identité à confirmer exclue en mémoire. Après adaptation des en-têtes et substitution locale des adresses fictives, 42 candidats syntaxiques (35 PayPal, 7 Etsy), 43 ventes dont une adresse répétée avec noms concordants après normalisation. Ne pas déduire deux droits ni effacer une vente. Aucun fichier client transformé conservé, aucun rapprochement distant des droits.
Registre en simulation isolée WebKit + Chromium 390 px, téléchargement CSV de trois mouvements fictifs vérifié en centimes et prévisualisation 44/43. Achat personnel et cadeau simulés WebKit. Pas de preuve iPhone physique. PostgreSQL local et processus interrompus après écriture fictive, lease respectée puis reprise explicite, 2 tentatives / 1 ligne et aucun travail restant. Serveur local arrêté.
STOP avant Production. Laboratoire privé en mode fermé (create interdit, config désactivée, webhook interdit par le contrôleur tandis que le moteur exige son ID). Préparer séparément la fenêtre de capture Sandbox avec contrôle strict d’un seul webhook et une commande QA, vérifier livraison spontanée et reprise planifiée de bout en bout, retirer la route et le webhook temporaires. Pas de transfert client ni import.

## Recette capture spontanée
Supabase TEST wnbwhnqiulsdjcvkuwos uniquement, tâche lumia-qa-capture-recovery active toutes les 2 minutes, première exécution réussie à vide. File RLS, refus écriture authenticated et exécution anon. Commande unique fictive 6c87d8c9-f25c-47e3-b0c3-be207244890d. Console temporaire https://mediumia-lumia-test-6sjx8dzcu-seguins-projects-a1d4673f.vercel.app/sandbox.html (dpl_7e6B9wsx5TgRbQAS6NBKtB4iywL2). Vérifier status APPROVED et mainland avant déploiement temporaire de qa-lumia-capture-2012 (capEdge) puis capture unique. En cas de doute GET uniquement. Retirer hook via stop, vérifier sa disparition, supprimer fonction et console. Vérifier deux passages cron, statut, une attribution, pas d’envoi. Ne jamais déposer de CSV réel.

## 20 décembre 2026 — capture terminée, ne pas rejouer
Sandbox 34,69 EUR confirmée par GET. Webhook signé spontané reçu 12:07:38 UTC, premier passage retry sans activation, second passage 12:10:00 paid, deux exécutions cron, une commande liée à la capture, un grant, une notification en file, un avis interne, aucun envoi. Tâche SQL TEST active toutes les 2 min, 8 tentatives maximum. Pas de redémarrage du serveur distant. Webhook retiré et vérifié, fonction supprimée (404 GET et POST), console éphémère supprimée. Aucun transfert des fichiers acheteurs. Preview privée https://mediumia-lumia-test-dlm3sze1r-seguins-projects-a1d4673f.vercel.app/registre et /lumia. Attendu 4 mouvements, 69,38 TTC, 57,82 HT, 11,56 TVA, frais 4,29, net 65,09. Recette iPhone physique à réaliser par Sébastien. Plan docs/lumia-test/bascule-oracle.md. Aucun GO Production, import ou e-mail.

## 20/12 — Renaissance Lumïa, finalisation isolée
Branche locale codex/lumia-renaissance-test. Base main 0935e133 incluse. Reprise depuis 30de328f, code dfd55b5. Sauvegarde initiale et restauration comparée. Voir docs/lumia-test/PR-renaissance.md et bascule-oracle.md. Tests ciblés 266/266, suite 1557/1557 après prébuild, compilation OK. PostgreSQL local arrêté. Comptes et données fictifs exclusivement.
Prochaine étape : contrôler les dépendances de lumia_oracle_confirm et faire valider les migrations TEST 20261220190100 puis 20261220190200. Valider la route privée pour la réception et la reprise avant toute recette distante. Aucun changement distant, import réel, envoi ni ouverture Live autorisé. NO-GO Production.

## 22/12 — Coffret Oracle, ouverture PayPal fermée
Branche codex/oracle-paypal-ouverture. Voir docs/lumia-test/PR-ouverture-oracle.md. 34 tests Node réussis, ESLint ciblé et Vite OK. PostgreSQL local arrêté, contention réelle du dernier exemplaire PID 27916/27925, une réservation et un refus. Aucun changement distant. TEST historique : 3 captures, 1 remboursement, 0 reçu dans la file actuelle. Production : configuration publique fermée, base sandbox, ancienne notification du 20/12 toujours en attente, Fanny neutralisée. Prochaine étape après GO : migration de stock TEST et recette Sandbox de cette version. Ni push ni ouverture Live autorisés.
