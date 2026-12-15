# MEDIUMIA STUDIO 🎬

Le studio d'animation 3D low poly de la famille : Sébastien, Lumy, Claude, Codex et Cléa.
Tout est local et gratuit (Blender + Python + ffmpeg + voix locales), sans API payante.

## Démarrage sur le Mac (M3, 8 Go)

```bash
bash outils/verifier_mac.sh                      # ce qui est installé / ce qui manque
python3 produire.py episodes/ep01 --apercu       # aperçu rapide
python3 produire.py episodes/ep01                # version finale 1080×1920
```

Il faut **Blender 5.x** (blender.org, gratuit) et **ffmpeg** (`brew install ffmpeg`).
Sur le Mac, le rendu passe automatiquement en EEVEE, rapide sur la puce M3 et sans souci avec 8 Go de RAM.
Les voix utilisent `say`, intégré à macOS. Pour de meilleures voix, ajouter gratuitement les versions
« Améliorée » dans Réglages › Accessibilité › Contenu énoncé.

## Créer un nouvel épisode

1. Copier `episodes/ep01` vers `episodes/ep02`.
2. Modifier `scenario.json` : placement des personnages, caméras, puis la `sequence` des répliques.
   Chaque réplique contient le personnage, le texte (sous-titre), éventuellement `dit` (prononciation),
   un geste, les plans de caméra et les réactions des autres personnages.
3. Lancer `python3 produire.py episodes/ep02`.

Gestes disponibles (`studio/anim.py`) : `montre_telephone`, `carnet_methodique`, `euphorie`,
`leve_yeux`, `baisse_tete_lente`, `sourire_calme`, `gorgee_cafe`, `acquiesce`.
Ajouter un geste revient à écrire une petite fonction Python de keyframes.

Automatique : respiration, clignements des yeux, lip-sync calé sur l'amplitude de la voix,
regards tournés vers celui qui parle, coupes de caméra avec léger travelling, sous-titres colorés
par personnage, jauge de quota de Codex.

## Organisation

| Fichier | Rôle |
|---|---|
| `produire.py` | Pipeline complet : voix → timing → Blender → mixage + sous-titres → MP4 |
| `studio/personnages.py` | Les 5 personnages, construits par code. Couleurs dans `PALETTES` |
| `studio/decor.py` | Le salon de nuit et ses lumières |
| `studio/anim.py` | Gestes, expressions, lip-sync, clignements, jauge de quota |
| `studio/voix.py` | Casting vocal : piper / say / espeak-ng, une voix distincte par personnage |
| `studio/rendu.py` | Réglages de rendu (EEVEE sur Mac, Cycles CPU ailleurs) |
| `studio/construire_bibliotheque.py` | Recrée `bibliotheque/*.blend` et la fiche personnages |
| `bibliotheque/` | Personnages + salon en `.blend`, réutilisables et ouvrables dans Blender |
| `episodes/ep01/` | Scénario, voix, timing, sous-titres et scène `episode.blend` |
| `sorties/` | Vidéos finales (avec et sans sous-titres) + `.srt` |

## Voix

| Personnage | macOS `say` | espeak-ng + MBROLA | Effet |
|---|---|---|---|
| Sébastien | Thomas | mb-fr1 | — |
| Claude | Jacques | mb-fr6, posé | — |
| Lumy | Amélie | mb-fr4, aigu | voix robotique (pitch + écho + chorus) |
| Codex | Nicolas | mb-fr3 | un peu ralenti, fatigué |
| Cléa | Marie | mb-fr2 | — |

Les voix se changent dans `CASTING` (`studio/voix.py`). Pour la meilleure qualité, toujours gratuite :
[Piper](https://github.com/rhasspy/piper). Placer les modèles français `.onnx` dans `voix/piper/`,
et `produire.py` les utilise automatiquement.
`python3 studio/voix.py` fait se présenter chaque personnage, pratique pour comparer les voix.

## Notes

- La vidéo de l'épisode 1 jointe a été rendue sur un serveur Linux sans GPU : Cycles CPU en 726×1290,
  agrandie en 1080×1920, avec des voix espeak-ng + MBROLA. Sur le Mac, la même commande donne
  du 1080×1920 natif avec les voix macOS.
- Les `.blend` ont été enregistrés avec Blender 5.3. Si besoin, `construire_bibliotheque.py` et
  `produire.py` les régénèrent depuis le code avec n'importe quel Blender 4.2+.
- Usage privé : aucune publication automatique.
