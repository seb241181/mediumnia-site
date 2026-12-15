"""Construit, anime et rend un épisode à partir de scenario.json + timing.json.

Lancé par produire.py (ne pas appeler à la main sauf pour déboguer) :
  Blender -b --factory-startup -P studio/construire_episode.py -- episodes/ep01 [--apercu] [--sans-rendu] [--image N]
"""
import json
import math
import os
import sys

ICI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, ICI)

import bpy  # noqa: E402
from mathutils import Vector  # noqa: E402
import outils3d  # noqa: E402
import personnages  # noqa: E402
import decor  # noqa: E402
import anim  # noqa: E402
import rendu  # noqa: E402


def args():
    a = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
    opts = dict(dossier=a[0], apercu="--apercu" in a, sans_rendu="--sans-rendu" in a, image=None,
                echelle=100, echantillons=None)
    for cle in ("--echelle", "--echantillons"):
        if cle in a:
            opts[cle[2:]] = int(a[a.index(cle) + 1])
    if "--image" in a:  # une ou plusieurs images de test : --image 50,120,200
        opts["image"] = [int(x) for x in a[a.index("--image") + 1].split(",")]
    return opts


def position_tete(nom):
    o = bpy.data.objects.get(nom + ".crane") or bpy.data.objects[nom]
    return o.matrix_world.translation.copy()


def creer_cameras(sc, defs, cuts, fin):
    cams = {}
    coll = outils3d.collection("Cameras")
    bpy.context.view_layer.update()
    for nom, d in defs.items():
        cd = bpy.data.cameras.new(nom)
        cd.lens = d.get("focale", 35)
        cd.sensor_fit = "AUTO"
        cd.clip_start = 0.05
        cam = bpy.data.objects.new(nom, cd)
        coll.objects.link(cam)
        if "sur" in d:
            cible = position_tete(d["sur"]) + Vector((0, 0, d.get("cible_dz", 0)))
            pos = cible + Vector(d["decalage"])
        else:
            cible, pos = Vector(d["cible"]), Vector(d["position"])
        cam.location = pos
        outils3d.viser(cam, cible)
        cam["cible"] = list(cible)
        cam["travelling"] = d.get("travelling", 0.0)
        cams[nom] = cam
    # coupes + léger travelling avant/arrière pendant chaque plan
    for i, (f, nom) in enumerate(cuts):
        cam = cams[nom]
        m = sc.timeline_markers.new(f"{nom}_{f}", frame=f)
        m.camera = cam
        f_fin = cuts[i + 1][0] if i + 1 < len(cuts) else fin
        depart = cam.location.copy()
        cible = Vector(cam["cible"])
        arrivee = depart + (cible - depart) * cam["travelling"]
        outils3d.k(cam, "location", f, depart, "LINEAR")
        outils3d.k(cam, "location", f_fin, arrivee, "LINEAR")
        outils3d.viser(cam, cible)
    sc.camera = cams[cuts[0][1]]
    return cams


def main():
    o = args()
    dossier = os.path.abspath(o["dossier"])
    scen = json.load(open(os.path.join(dossier, "scenario.json"), encoding="utf-8"))
    tim = json.load(open(os.path.join(dossier, "timing.json"), encoding="utf-8"))
    fps = scen["fps"]

    bpy.ops.wm.read_factory_settings(use_empty=True)
    outils3d.reset_cache()
    sc = bpy.context.scene
    sc.frame_start, sc.frame_end = 1, tim["frames"]
    decor.monde_nuit()
    decor.salon()

    rigs, place = {}, scen["placement"]
    for nom, p in place.items():
        rigs[nom] = personnages.construire(nom, tuple(p["pos"]), p.get("rz", 0.0))
    fin = tim["frames"]

    # automatismes
    for i, (nom, r) in enumerate(rigs.items()):
        anim.respiration(r, fin, phase=i * 1.3, fps=fps)

    def regarder(nom, cible_nom, f, part=1.0):
        p = place[nom]
        cible = place[cible_nom]["pos"] if cible_nom else (0, -4, 0)
        anim.regard(rigs[nom], f, part * outils3d.angle_vers(p["pos"], p.get("rz", 0), cible))

    for b in tim["beats"]:
        f0, f1, perso = b["f0"], b["f1"], b["perso"]
        # regards : tout le monde regarde celui qui parle (sauf les "absorbés")
        for nom in rigs:
            if nom == perso:
                regarder(nom, None, b["f_coupe"], 0.6)  # celui qui parle regarde vers nous
            elif not place[nom].get("absorbe"):
                regarder(nom, perso, b["f_coupe"] + 2)
        if b.get("geste"):
            anim.GESTES[b["geste"]](rigs[perso], f0, f1, fps)
        for re in b.get("reactions", []):
            fr = f0 + int(re["a"] * (f1 - f0))
            if re["perso"] == "codex" and re["geste"] == "leve_yeux":
                regarder("codex", perso, fr)
                anim.leve_yeux(rigs["codex"], fr, f1, fps)
            elif re["perso"] == "codex":
                anim.GESTES[re["geste"]](rigs["codex"], fr, f1, fps)
            else:
                anim.GESTES[re["geste"]](rigs[re["perso"]], fr, min(fin - 2, fr + int(1.2 * fps)), fps)
        if b.get("env"):
            anim.lipsync(rigs[perso], f0, b["env"])
        if b.get("quota"):
            if perso == "codex":
                regarder("codex", None, f0)  # revient face à son écran
            anim.quota(rigs["codex"], [(f0 + int(a * (f1 - f0)), p) for a, p in b["quota"]], fps)
    if not any(b.get("quota") for b in tim["beats"]) and "codex" in rigs:
        anim.quota(rigs["codex"], [(1, 38)], fps)
    for i, (nom, r) in enumerate(rigs.items()):
        anim.clignements(r, fin, graine=11 + i * 7, fps=fps)

    creer_cameras(sc, scen["cameras"], [tuple(c) for c in tim["coupes"]], fin)

    w, h = scen["format"]
    pct = o["echelle"]
    moteur = rendu.regler(w, h, fps, "auto", o["echantillons"] or (8 if o["apercu"] else None), pct)
    bpy.ops.wm.save_as_mainfile(filepath=os.path.join(dossier, "episode.blend"), compress=True)
    print(f"Scène construite : {fin} images, moteur {moteur}")
    if o["sans_rendu"]:
        return
    images = os.path.join(dossier, "images")
    os.makedirs(images, exist_ok=True)
    if o["image"]:
        for f in o["image"]:
            sc.frame_set(f)
            sc.render.filepath = os.path.join(dossier, "tests", f"test_{f:04d}.png")
            bpy.ops.render.render(write_still=True)
        return
    sc.render.filepath = os.path.join(images, "")
    sc.render.use_overwrite = False  # reprise possible après interruption
    sc.render.use_placeholder = True
    bpy.ops.render.render(animation=True)


main()
