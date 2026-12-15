# Étude des outils — MEDIUMIA STUDIO V2 (15/12/2026)

Critères : gratuit, local, sans télémétrie facultative, sans génération 3D distante, compatible Mac M3 8 Go.

## Verdict

| Outil | Licence | Maintenance | Sécurité / vie privée | Verdict |
|---|---|---|---|---|
| **Rigify** | GPL (fourni avec Blender) | Blender Foundation | 100 % local | ✅ **Adopté** pour articuler les personnages (déjà présent, rien à installer) |
| **mcp-for-blender** (ex-`blender-mcp`, ahujasid) v2.6.5 | GPL-3.0 | Très actif (commit du 15/12/2026) | Exécute du Python dans Blender (c'est le principe). Envoie par défaut un relevé d'usage anonyme. Vérifie au démarrage s'il existe une mise à jour sur GitHub. Services distants et payants (Hyper3D, Meshy, Tripo, Sketchfab, fal, RenderBoy…) désactivés par défaut | ✅ **Adopté sur le Mac, verrouillé** : `.mcp.json` du projet, version figée, télémétrie et vérification de mise à jour coupées, mode sûr activé, toutes les intégrations distantes laissées décochées |
| **blender-LPM-skill** (ozanzeng) | MIT | Actif (août 2026) | Scripts locaux, sauf `make_turnaround.py` et `hy3d_local_mv.py` (fal.ai, payant) | 🟡 **Méthode reprise, pas installé** : sa boucle « construire → rendre → regarder → comparer la silhouette » est intégrée à notre V2. Pensé pour les objets et décors durs, pas pour les personnages |
| **claude-blender-lowpoly-humanoid** (HUNGPHAM789) | MIT | Un seul commit (oct. 2026), chemins propres à son auteur | Local ; Hunyuan3D en option (local, mais trop lourd pour 8 Go) | 🟡 **Méthode reprise, pas installé** : son principe « volumes → union douce → maillage → décimation » est exactement celui de Sébastien V2. Orienté jeu vidéo et peu maintenu |
| **Poly Haven** | CC0 (domaine public) | Actif | Ressources téléchargées à la main, aucune API requise | 🟡 **Optionnel** : HDRI de nuit pour les reflets, éventuellement textures bois et tissu. Pas indispensable au style low poly |

## Installé dans cette session (conteneur cloud, pas sur le Mac)

Rien de nouveau côté 3D : Blender 5.3 (module `bpy`, avec Rigify inclus) et ffmpeg y étaient déjà.
Ajouté pour le post-traitement des images : Pillow (bibliothèque d'images, licence HPND).
Les dépôts étudiés ont été clonés dans un dossier temporaire pour lecture uniquement, et non copiés dans le projet.

## Sur le Mac : activer MCP for Blender (optionnel, local)

Le MCP permet à Claude de piloter le Blender ouvert sur le Mac et de voir le viewport.

1. `brew install uv`
2. `uvx mcp-for-blender==2.6.5 install-addon` (installe l'add-on dans Blender)
3. Lancer Blender avec `bash outils/lancer_blender_mcp.sh` (coupe la vérification de mise à jour)
4. Dans Blender : Préférences › Add-ons › MCP for Blender : laisser **décochés** la télémétrie, Poly Haven,
   Hyper3D, Sketchfab, Hunyuan3D, Tripo, Meshy, World Labs, fal et RenderBoy. Adresse : `localhost`.
5. Ouvrir Claude Code **dans le dossier MEDIUMIA-STUDIO** : le fichier `.mcp.json` du projet est proposé
   (à approuver). Il fixe `DISABLE_TELEMETRY=true` et `BLENDER_MCP_SAFE_MODE=1`.

Sans MCP, tout le studio fonctionne déjà en ligne de commande (`produire.py`, `v2/studio_v2/*.py`).

## Rigify : plan pour la suite

Rigify fournit un squelette humain complet (colonne, cou, bras et jambes en IK/FK, doigts, contrôles visage)
à partir d'une « metarig » qu'on recale sur le personnage.
Pour nos personnages, faits de plusieurs maillages (corps, barbe, cheveux, accessoires) :
1. construire chaque personnage au repos (pose en A) avec le code V2 ;
2. créer la metarig humaine, puis caler ses os sur les points du squelette `P` (déjà définis dans `sebastien_v2.py`) ;
3. générer le rig, lier le corps par poids automatiques, et attacher tête, barbe, cheveux et accessoires aux os ;
4. poser les épisodes avec les contrôles Rigify au lieu des pivots de la V1.
À faire une fois le look validé, comme demandé (la qualité visuelle d'abord).
