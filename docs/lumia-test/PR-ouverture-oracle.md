# Brouillon — Protéger la vente du coffret Oracle par PayPal

Base main e52e0e55. Aucun changement de tarif ni intégration de carte bancaire.
Un coffret à 29,90 € et 4,79 € de port France métropolitaine, soit 34,69 € TTC.
Le stock physique est à compter. Ne jamais utiliser une approximation pour ouvrir.

## Changements et limites

- La nouvelle RPC réserve une unité sous verrou avant capture, y compris si la réponse se perd. Plafond cumulé par environnement, initialement nul. Les tentatives incertaines, les ventes et les retours ne libèrent jamais de stock automatiquement. Rapprocher les mouvements avant ajustement du plafond.
- Une seule capture par commande. Pour deux commandes, même acheteur et même bénéficiaire, blocage durant 24 h après capture ou tant que la capture reste incertaine. Ce choix prudent peut bloquer un deuxième achat légitime. Les commandes PayPal non capturées distinctes restent possibles. Deux adresses différentes ne constituent pas une identité certaine.
- La confirmation vérifie le vendeur, la commande, le rattachement, le montant, la devise et la capture par GET PayPal. Vérification du nom, de la rue, de la ville et du code postal avant capture. Une adresse n'est pas certifiée livrable.
- La confirmation ne traite plus la file de notifications. Aucun envoi automatique autorisé. L’accès peut être récupéré après vérification de l'adresse bénéficiaire. Ne pas traiter la file globale pour confirmer une vente.
- Une ancienne tentative peut être vérifiée même quand la vente est fermée. Une capture incertaine ne doit jamais être rejouée. Un webhook jamais reçu exige un rapprochement GET séparé.

## Recette à autoriser avant publication

1. Projet TEST wnbwhnqiulsdjcvkuwos uniquement, vérifier mode sandbox et appliquer uniquement 20261221220000_oracle_stock_guard.sql après GO. Fixer un plafond de test tenant compte des captures et tentatives existantes. Vérifier la RPC en service_role et le refus anon/authenticated.
2. Preview privée mediumia-lumia-test, variables uniquement Preview, SUPABASE_URL et VITE_SUPABASE_URL TEST, PAYPAL_ENV=sandbox, identifiants Sandbox, PAYPAL_ORACLE_MERCHANT_ID, PAYPAL_ORACLE_WEBHOOK_ID, PAYPAL_ORACLE_ENABLED=true, ORACLE_VAT_BPS=2000 simulé, ORACLE_RECOVERY_SECRET dédié. Aucune clé réelle. Préparer un point d’entrée signé restreint compatible avec cette version pour les webhooks et protéger la reprise sans ouvrir la Preview. Ne pas réutiliser l’ancien relais supprimé.
3. Vérifier une commande sans compte, un cadeau avec compte, double clic, perte réseau avant retour, webhook signé spontané, doublon, reprise après 503, remboursement partiel et total. Vérifier reçu fini, commande, historique et droit unique, accès indépendant conservé, adresse et avis d'expédition, export, aucun e-mail. Vérifier sur iPhone.
4. En local, tests ciblés Node, tests/lumiaPurchaseLocalQA.sh sur PostgreSQL privé, ESLint et compilation Vite. Aucun de ces tests ne prouve la livraison distante.

## Production — plan uniquement, après GO séparé

- Vérifier sauvegarde, mode sandbox, zéro vente, file du 20/12 inchangée et confirmation Gmail déjà enregistrée. Conserver LUMIA_ACCESS_SECRET, LUMIA_ORACLE_ENABLED et le référentiel. Ne pas modifier les identifiants PayPal communs. Vérifier PAYPAL_ENV=live, VERCEL_PROJECT_PRODUCTION_URL=mediumia.fr, SUPABASE_URL et VITE_SUPABASE_URL du projet uotkpygeqqnekpolezts. ORACLE_CHECKOUT_TEST_ORIGIN absent.
- Préparer la nouvelle migration uniquement, stock_limit=0. Déployer fermé. Configurer sur la bonne application Live https://mediumia.fr/api/rdv-config?oraclePurchaseAction=webhook pour CHECKOUT.ORDER.APPROVED, PAYMENT.CAPTURE.COMPLETED, PAYMENT.CAPTURE.REFUNDED. Vérifier en amont la procédure de chaque événement sur TEST.
- PAYPAL_ORACLE_MERCHANT_ID et PAYPAL_ORACLE_WEBHOOK_ID du marchand confirmé, ORACLE_VAT_BPS validé par le comptable (un seul taux sur le total), ORACLE_RECOVERY_SECRET dédié. LUMIA_ORACLE_ACCOUNTING=true et VITE_LUMIA_ACCOUNTING=true ensemble. Garder LUMIA_ACCESS_NOTIFICATIONS_ENABLED absent ou false et LUMIA_LEGACY_IMPORT fermé. Aucun traitement manuel global de notifications.
- Après accord, passer lumia_oracle_mode.environment à live. Installer docs/lumia-test/installer-reprise.sql après vérification de Vault, pg_net et pg_cron, lumia_worker_origin=https://mediumia.fr et lumia_worker_token identique au secret de reprise. Vérifier réponse HTTPS, pas seulement cron. Huit tentatives maximum par reçu. PAYPAL_ORACLE_LIVE_APPROVED=true, PAYPAL_ORACLE_ENABLED=false. Appliquer par redéploiement et vérifier fermeture. Activer PAYPAL_ORACLE_ENABLED=true en dernier avec redéploiement puis ouvrir le plafond exact sous contrôle du propriétaire. Contrôler la première vente naturelle.
- Arrêt immédiat des nouvelles prises par stock_limit=0, puis PAYPAL_ORACLE_ENABLED=false et redéploiement. Conserver le traitement des captures déjà engagées, reçus et remboursements. Ne pas basculer la base en sandbox ni supprimer de lignes. Contrôler par GET les captures incertaines avant toute reprise. Ne restaurer qu’une version compatible avec le verrou et les ventes fermées.
