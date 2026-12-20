# [Brouillon] Lumïa — réouverture des accès puis vente Oracle sous contrôle

Branche locale `codex/lumia-renaissance-test` vers `main` (base vérifiée 0935e133). Aucun lancement implicite. Code de recette dfd55b5. Les 12 commits locaux précédents et les fichiers de travail sont inclus. Ne pas publier vers une Preview héritant de secrets Live.

## A — Anciens acheteurs
- Accès par compte MediumIA avec e-mail vérifié, droits historiques préservés, aucune dépendance au paiement en ligne pour les anciens.
- Aperçu signé 15 minutes, confirmation propriétaire, transaction sous verrou. Références uniques par origine, un droit partagé, conservation des suspensions, aucun compte, mail, paiement ou historique de conversation créé par l’import.
- Plafond applicatif des réservations de coût limité à 300 cents/mois. Aucun changement de modèle, d’illustrations, de mémoire ou de personnalité par cette finalisation.

## B — Vente
- Contrôles distincts d’environnement, de mode SQL et d’ouverture des ventes. Journal privé après vérification PayPal, reprise avec bail, déduplication et GET de rapprochement. Remboursements compensés sans appel de remboursement.
- Export TTC, HT, TVA et frais avec étiquette propre à l’environnement. Notification interne d’expédition. Taux TEST provisoire de 20 %.

## Vérification
- 266 tests ciblés inclus dans 1 557 tests réussis, zéro échec. Scripts de préparation dans copie jetable avant tests et compilation. Avertissement de taille de chunks, 32 pages générées. Deux alertes ESLint set-state-in-effect préexistantes sur AccountingSection, confirmées sur 30de328f.
- PostgreSQL local sur socket privé. Attente réelle observée entre 25998 et 26006 sur la commande, puis 26030 et 26034 sur la prise du reçu. Une seule prise. Relecture d’un reçu après redémarrage, arrêt du serveur. Planificateur et PayPal simulés, aucun secret réel. Droits, conflit/suspension et rollback du lot, rattachement vérifié, remboursement partiel/total, rejeu, droits indépendants.
- Restent à valider sur la version déployable en laboratoire privé : vraie livraison Sandbox et reprise distante, comptes et mémoire sur Safari, configuration du marchand, budget et taux. Aucune donnée acheteur à téléverser pour la recette.
- Procédure et retrait dans [bascule-oracle.md](bascule-oracle.md). Aucun GO de fusion, d’import réel, d’envoi ou de Production.
