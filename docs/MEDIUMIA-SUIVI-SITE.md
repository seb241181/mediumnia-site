# MEDIUMIA — SUIVI DU SITE

Document de référence pour les décisions produit, commerciales et techniques validées pour `mediumia.fr`.

Dernière mise à jour : 8 décembre 2026.

## MUSE.001 — Accueil V2 (8 décembre 2026)

- **Statut : clôturé en Production.** PR [#264](https://github.com/seb241181/mediumnia-site/pull/264) fusionnée après GO explicite de Sébastien et avis favorables de MUSE.777 et LUMIA.777.
- Commit validé : `7d353715e4cd6e0fc90ddbf2eaf58b43610f96d3`. Commit de fusion sur `main` : `6099c0db354332152367aa8e507e3de093baf38c`.
- Déploiement Vercel Production : `dpl_7trzBMUxUaen7kovyincz6fiMHQV`, **READY**, alias `mediumia.fr` et `www.mediumia.fr`. Déploiement précédent conservé pour retour arrière : `dpl_jpFJCsLn3VBtp4WyinsLKY3CE9Fv`.
- Changements : accueil centré sur Sébastien, intentions, parcours existants et créations ; Hero mobile lisible, « Mon espace » et Gardien non persistants pendant le défilement mobile, barre de réservation/découverte conservée, rail plus contrasté, visuel CODEX existant. La carte ChronoSphère précise « 1 tirage : 5 € TTC ». L’offre constatée est 5 € le tirage, 9,90 € les trois tirages et 19,90 € pour MAX ; aucun montant ni traitement de paiement modifié. La décision tarifaire de septembre ci-dessous décrit un état historique et ne doit pas être interprétée comme le catalogue actuel.
- Validation avant fusion : 1 330/1 330 tests PASS dans `npm run build` ; build PASS ; contrôles de largeur navigateur 320, 375, 390, 430, 500, 768 et 1 440 px. Les audits MUSE/LUMIA ont été déclarés favorables par Sébastien. Un essai sur iPhone physique n’a pas été réalisé par Codex.
- Contrôles Production : `/`, `/chronosphere`, `/formation`, `/quiz-sensibilite`, `/rdv/sebastien-seguin` et `/reseau` répondent HTTP 200. Le bundle servi contient les nouveaux contenus ; le module de réservation et ses libellés de disponibilité sont accessibles en HTTP 200. Aucun paiement, création de réservation ou message client n’a été déclenché. Le navigateur automatisé n’étant pas disponible lors de cette vérification, le parcours de réservation complet n’a pas été testé en interaction.
- Retour arrière en cas de régression : rediriger le trafic Production vers le déploiement précédent `dpl_jpFJCsLn3VBtp4WyinsLKY3CE9Fv` via la fonction de rollback Vercel, vérifier les alias et les routes, puis préparer le revert du commit de fusion sur `main` pour éviter qu’un déploiement ultérieur réintroduise le changement. Aucun rollback n’a été nécessaire.

---

## 1. FORMATION — UPGRADE DÉCOUVERTE VERS FULL

### Décision métier

- Un achat Full sans accès existant ouvre immédiatement 365 jours d'accès aux 25 modules.
- Un achat Full pendant un accès Discovery actif est un upgrade immédiat : les jours Discovery restants ne décalent pas le départ du Full.
- Un nouvel achat Full pendant un Full actif conserve le renouvellement historique à partir de l'expiration du Full en cours.
- Le rejeu d'un même paiement reste idempotent et ne crée aucun second entitlement.

### Contrôle des droits

- Discovery : Module 1 uniquement, coach limité à l'Introduction et au Module 1, PDF Découverte protégé.
- Full : Modules 1 à 25, coach complet et PDF complet protégé.
- Le niveau d'accès et le PDF sont déterminés côté serveur, jamais élargis par le frontend.

### Statut

- **Migration additive : APPLIQUÉE**
- **Tests PostgreSQL locaux : 4/4 VALIDÉS**
- **Site public : EN ATTENTE DE LA FUSION DE LA PR SITE #9**

## 2. CHRONOSPHÈRE — TARIFICATION VALIDÉE

### Décision commerciale

- **Offre cible : 9,90 € TTC pour 3 tirages Chronosphère.**
- L'ancien fonctionnement **5,00 € TTC pour 1 tirage unique** est désormais considéré comme **tarif / fonctionnement historique à remplacer**.
- Le prix de 9,90 € correspond à un **pack de 3 crédits de tirage**, pas à trois paiements séparés.

### Fonctionnement attendu

1. Le client paie une seule fois **9,90 € TTC** via PayPal.
2. Après confirmation serveur du paiement, son accès reçoit **3 crédits Chronosphère**.
3. Chaque tirage terminé consomme **1 crédit**.
4. Les crédits restants persistent afin que le client puisse revenir plus tard utiliser les tirages non consommés.
5. Tant qu'il reste au moins 1 crédit, **aucun nouveau paiement PayPal ne doit être demandé**.
6. Une fois les 3 crédits consommés, proposer l'achat d'un nouveau pack de 3 tirages à 9,90 € TTC.
7. Le crédit ne doit jamais être accordé sur la seule foi du navigateur : l'attribution et la consommation doivent être contrôlées côté serveur.
8. Prévoir une protection contre la double consommation d'un même crédit en cas de double clic, reprise ou requêtes concurrentes.

### Statut

- **Décision validée : OUI**
- **Implémentation sur le site : À FAIRE**
- **Production actuelle connue avant modification : 5,00 € TTC / tirage unique**

---

## 3. RDV — CALENDRIER MENSUEL

### Décision UX validée

Remplacer la sélection de dates précédente par un calendrier mensuel complet :

- mois entier visible ;
- navigation mois précédent / suivant ;
- les jours ayant réellement au moins un créneau disponible sont affichés avec **un cercle clair autour du numéro** plutôt qu'un simple petit point ;
- le **jour sélectionné** est affiché avec **un cercle plein dans la couleur profonde MediumIA** et un contraste fort ;
- les jours sans disponibilité restent **sans cercle**, grisés et non sélectionnables ;
- clic sur un jour disponible → affichage immédiat des horaires disponibles sous le calendrier ;
- les horaires sont présentés sous forme de boutons larges et très lisibles, dans la logique de l'exemple Reservio fourni par Sébastien ;
- jours passés et jours complets non sélectionnables ;
- priorité au rendu mobile ;
- identité graphique MediumIA conservée : ne pas copier les couleurs ni la marque Reservio ;
- moteur de disponibilités, buffers, `max_per_day`, holds, PayPal, Google Meet, e-mails et annulation H-24 inchangés.

### Référence visuelle validée

Le comportement attendu est celui observé sur Reservio :

- **cercle clair = journée disponible** ;
- **cercle plein = journée sélectionnée** ;
- **aucun cercle = journée non disponible** ;
- après sélection, les créneaux restants du jour apparaissent directement sous le mois.

### Travail Claude du 5 septembre 2026

- Branche : `claude/quirky-keller-gxgAV`
- Commit initial : `a20ccc2ccdcdc8dfe61bb4a4a521bcdbff43435c`
- Correctif : `c1b5ce303d0b8f737f9aa3c237b55525c5508468`
- Le composant `CalendarPicker` a été remplacé par une grille mensuelle avec disponibilités réelles.
- Les étapes Date + Créneau ont été fusionnées en `Date & Heure`.
- Le Preview Vercel du correctif est `READY` et le nouveau parcours a été vérifié visuellement.
- **Ajustement visuel restant : remplacer les petits points de disponibilité par les cercles de date décrits ci-dessus.**

### Statut

- **Décision UX : VALIDÉE**
- **Preview : VALIDÉ fonctionnellement**
- **Ajustement visuel Reservio-like : À FAIRE**
- **Production : NON MODIFIÉE par la branche Claude tant qu'aucun merge n'est demandé**

---

## 4. RDV SÉBASTIEN — CAPACITÉ ET HORIZON

### Décision validée le 5 septembre 2026

Objectif de capacité : environ **100 rendez-vous par mois**.

Configuration de référence :

- jours ouverts : **lundi à vendredi** ;
- créneaux quotidiens : **08:00, 09:30, 11:00, 13:30, 15:00** ;
- soit **5 créneaux maximum par jour** ;
- `max_per_day = 5` ;
- horizon de réservation : **365 jours** ;
- préavis minimum : **24 h** ;
- buffer après rendez-vous : **30 min** ;
- buffer avant rendez-vous : **0 min**.

Le créneau de **08:00 était déjà présent du lundi au vendredi** dans les règles de disponibilité au moment de la vérification ; aucune duplication n'a été créée.

### Statut

- **Base MediumIA mise à jour : OUI**
- `booking_horizon_days = 365`
- `max_per_day = 5`

---

## Règle de suivi

Lorsqu'une décision commerciale ou fonctionnelle est validée par Sébastien, la consigner ici avant ou au moment de son implémentation afin d'éviter qu'une ancienne valeur ou un ancien fonctionnement soit réintroduit lors d'une future modification.
