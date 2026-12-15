"""Construit les 5 personnages + le salon, sauve la bibliothèque .blend et une fiche personnages.

Mac :   /Applications/Blender.app/Contents/MacOS/Blender -b --factory-startup -P studio/construire_bibliotheque.py
Linux : python3 studio/construire_bibliotheque.py   (avec le module pip 'bpy')
"""
import math
import os
import sys

ICI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, ICI)
RACINE = os.path.dirname(ICI)

import bpy  # noqa: E402
import outils3d  # noqa: E402
import personnages  # noqa: E402
import decor  # noqa: E402
import rendu  # noqa: E402


def main():
    apercu = "--apercu" in sys.argv
    bpy.ops.wm.read_factory_settings(use_empty=True)
    outils3d.reset_cache()
    decor.monde_nuit()
    decor.salon()
    ordre = ["clea", "claude", "sebastien", "lumy", "codex"]
    for i, nom in enumerate(ordre):
        x = -1.6 + i * 0.8
        r = personnages.construire(nom, (x, 0.2 if nom != "codex" else 0.5, 0))
    # pouf pour Codex (assis)
    outils3d.forme("cyl", "pouf_fiche", outils3d.mat("pouf", "#c46a3a", 0.9), (1.6, 0.58, 0.2), r=0.24, h=0.4, v=8)
    cam_d = bpy.data.cameras.new("Fiche")
    cam_d.lens = 30
    cam = bpy.data.objects.new("Fiche", cam_d)
    bpy.context.scene.collection.objects.link(cam)
    cam.location = (0, -4.2, 1.25)
    outils3d.viser(cam, (0, 0.3, 0.95))
    bpy.context.scene.camera = cam
    rendu.regler(1600, 900, moteur="auto", echantillons=16 if apercu else 48, pourcentage=50 if apercu else 100)
    os.makedirs(os.path.join(RACINE, "bibliotheque"), exist_ok=True)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(RACINE, "bibliotheque", "mediumia_personnages_salon.blend"), compress=True)
    bpy.context.scene.render.filepath = os.path.join(RACINE, "bibliotheque", "fiche_personnages.png")
    bpy.ops.render.render(write_still=True)
    print("OK fiche personnages")


main()
