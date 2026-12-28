# Encaissements simultanés

`run.sh` crée une base PostgreSQL locale jetable, y installe la migration du ticket 347, puis envoie 40 encaissements en parallèle.

Attendu : une seule recette pour un même événement, un seul enregistrement pour un envoi répété, jamais plus que le tarif convenu.

Données fictives uniquement. Le script refuse toute base distante.
