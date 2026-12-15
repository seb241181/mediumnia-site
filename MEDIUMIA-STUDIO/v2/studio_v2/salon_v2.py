"""Salon V2 : ambiance nocturne cinématographique (bleu nuit / violet / or), formes douces facettées."""
import math
import random
import bpy
from mathutils import Vector
from organique import Volume, mat, prim, srgb


def lumiere(nom, type_, loc, energie, couleur, taille=0.5, cible=None, coll=None, spot=None):
    d = bpy.data.lights.new(nom, type_)
    d.energy = energie
    d.color = srgb(couleur)[:3]
    if type_ == "AREA":
        d.size = taille
    else:
        d.shadow_soft_size = taille
    if spot:
        d.spot_size, d.spot_blend = spot
    o = bpy.data.objects.new(nom, d)
    (coll or bpy.context.scene.collection).objects.link(o)
    o.location = loc
    if cible:
        o.rotation_euler = (Vector(cible) - Vector(loc)).to_track_quat("-Z", "Y").to_euler()
    return o


def monde():
    w = bpy.data.worlds.new("NuitV2")
    w.use_nodes = True
    bg = w.node_tree.nodes["Background"]
    bg.inputs["Color"].default_value = srgb("#140f33")
    bg.inputs["Strength"].default_value = 0.25
    bpy.context.scene.world = w


def construire(coll=None, graine=4):
    rnd = random.Random(graine)
    monde()
    velours = mat("v2_velours", "#4e2222", 0.9, sheen=0.5)
    velours2 = mat("v2_velours_sombre", "#5e2a28", 0.9, sheen=1.0)
    violet = mat("v2_coussin_violet", "#5a2f8f", 0.9, sheen=0.8)
    mur = mat("v2_mur", "#2a2050", 0.95)
    bois = mat("v2_bois", "#4a2c1e", 0.5)
    bois_c = mat("v2_bois_table", "#3a2418", 0.35)

    # sol, murs
    prim("cube", "v2_sol", mat("v2_parquet", "#3a2620", 0.45), (0, 0, -0.05), (10, 10, 0.1), coll=coll)
    prim("cube", "v2_mur_fond", mur, (0, 1.35, 1.6), (10, 0.1, 3.4), coll=coll)
    prim("cube", "v2_mur_g", mur, (-2.2, 0, 1.6), (0.1, 8, 3.4), coll=coll)
    prim("cube", "v2_tapis", mat("v2_tapis", "#2e2350", 0.95, sheen=0.5), (0, -0.4, 0.005), (3.2, 2.0, 0.01), coll=coll)

    # grande fenêtre : ciel dégradé + skyline + lumières de la ville
    ciel = bpy.data.materials.new("v2_ciel")
    ciel.use_nodes = True
    nt = ciel.node_tree
    em = nt.nodes.new("ShaderNodeEmission")
    ramp = nt.nodes.new("ShaderNodeValToRGB")
    tc = nt.nodes.new("ShaderNodeTexCoord")
    sep = nt.nodes.new("ShaderNodeSeparateXYZ")
    ramp.color_ramp.elements[0].color = srgb("#3a2aa8")
    ramp.color_ramp.elements[1].color = srgb("#0b0a2a")
    nt.links.new(tc.outputs["Generated"], sep.inputs[0])
    nt.links.new(sep.outputs["Z"], ramp.inputs[0])
    nt.links.new(ramp.outputs[0], em.inputs["Color"])
    em.inputs["Strength"].default_value = 1.6
    nt.links.new(em.outputs[0], nt.nodes["Material Output"].inputs[0])
    prim("cube", "v2_ciel", ciel, (0.2, 1.31, 1.75), (3.2, 0.01, 2.5), coll=coll)
    cadre = mat("v2_cadre", "#16122a", 0.4)
    for x in (-1.0, -0.2, 0.6, 1.4):
        prim("cube", f"v2_montant_{x}", cadre, (x, 1.28, 1.75), (0.05, 0.05, 2.5), coll=coll)
    prim("cube", "v2_traverse", cadre, (0.2, 1.28, 2.2), (3.2, 0.05, 0.05), coll=coll)
    nuit = mat("v2_immeubles", "#0d0b24", 0.9)
    fen = [mat(f"v2_fen_{i}", "#000000", 1, emission=c, force=f) for i, (c, f) in
           enumerate((("#ffb347", 6), ("#ff6ad5", 5), ("#7fd0ff", 5), ("#ffd27a", 4)))]
    x = -1.3
    while x < 1.8:  # skyline
        w, hgt = rnd.uniform(0.12, 0.3), rnd.uniform(0.25, 0.95)
        prim("cube", f"v2_imm_{x:.2f}", nuit, (x + w / 2, 1.3, 0.5 + hgt / 2), (w, 0.01, hgt), coll=coll)
        for _ in range(int(hgt * 10)):
            if rnd.random() < 0.55:
                prim("cube", f"v2_fenville_{x:.2f}_{_}", rnd.choice(fen),
                     (x + rnd.uniform(0.02, w - 0.02), 1.295, 0.55 + rnd.uniform(0, hgt - 0.08)), (0.014, 0.004, 0.02), coll=coll)
        x += w + rnd.uniform(0.0, 0.05)
    etoile = mat("v2_etoile", "#ffffff", 1, emission="#ffffff", force=10)
    for i in range(30):
        prim("ico", f"v2_etoile_{i}", etoile, (rnd.uniform(-1.2, 1.7), 1.295, rnd.uniform(1.6, 2.9)), coll=coll,
             r=rnd.uniform(0.004, 0.009), sub=1)

    # canapé arrondi en velours
    c = Volume("v2_canape", 0.025)
    for x in (-0.55, 0.0, 0.55):
        c.ellipsoide((x, -0.02, 0.36), (0.3, 0.36, 0.12))          # coussins d'assise
        c.ellipsoide((x, 0.33, 0.78), (0.3, 0.12, 0.3), rot=(-0.12, 0, 0))  # dossier
    for s in (1, -1):
        c.ellipsoide((0.98 * s, 0.05, 0.55), (0.14, 0.42, 0.2))     # accoudoirs
    c.ellipsoide((0, 0.08, 0.18), (1.05, 0.42, 0.13))               # base
    c.construire(velours, 0.05, coll, jitter=0.004)
    for i, (x, rx) in enumerate(((0.6, -0.25), (-0.72, -0.2))):
        cv = Volume(f"v2_coussin_{i}", 0.012)
        cv.ellipsoide((x, 0.22, 0.68), (0.19, 0.07, 0.17), rot=(rx, 0, 0.25 * (1 if x > 0 else -1)))
        cv.construire(violet, 0.08, coll, jitter=0.003)
    for x in (-0.95, 0.95):
        for y in (-0.25, 0.35):
            prim("cyl", f"v2_pied_canape_{x}_{y}", bois, (x, y, 0.04), coll=coll, v=6, r=0.03, h=0.08)

    # bibliothèque à gauche, chaude
    prim("cube", "v2_biblio", bois, (-1.65, 1.1, 1.2), (1.0, 0.35, 2.4), coll=coll)
    couleurs = ["#8a3a2e", "#d9a441", "#4b3b8a", "#2f5d62", "#c46a3a", "#e7d9b4", "#6a3a7a"]
    for z in (0.35, 0.85, 1.35, 1.85):
        prim("cube", f"v2_etagere_{z}", bois, (-1.65, 0.95, z), (0.95, 0.3, 0.025), coll=coll)
        xx = -2.1
        while xx < -1.2:
            w = rnd.uniform(0.03, 0.06)
            hh = rnd.uniform(0.25, 0.4)
            prim("cube", f"v2_livre_{z}_{xx:.2f}", mat(f"v2_livre_{rnd.randrange(7)}", rnd.choice(couleurs), 0.7),
                 (xx + w / 2, 0.93, z + 0.013 + hh / 2), (w, 0.24, hh), coll=coll)
            xx += w + 0.004
    # lampe sur pied chaude (à gauche) + guirlande
    abat = mat("v2_abat", "#f6d6a0", 0.9, emission="#ffb35a", force=6)
    prim("cone", "v2_abat_jour", abat, (-1.15, 0.6, 1.55), coll=coll, v=10, r1=0.22, r2=0.14, h=0.26)
    prim("cyl", "v2_lampe_pied", mat("v2_laiton", "#b08a4a", 0.3, metal=1), (-1.15, 0.6, 0.72), coll=coll, v=8, r=0.012, h=1.45)
    ampoule = mat("v2_guirlande", "#ffd28a", 1, emission="#ffb84d", force=18)
    for i in range(26):
        f = i / 25
        prim("ico", f"v2_guirl_{i}", ampoule, (-1.2 + 2.9 * f, 1.25, 2.85 - 0.15 * math.sin(f * math.pi * 5) ** 2), coll=coll, r=0.014, sub=1)
    # table basse ronde au premier plan : bougie, lanterne, cookies, plante
    prim("cyl", "v2_table", bois_c, (0.05, -0.95, 0.42), coll=coll, v=20, r=0.55, h=0.04)
    prim("cyl", "v2_table_pied", bois_c, (0.05, -0.95, 0.2), coll=coll, v=8, r=0.06, h=0.4)
    prim("cyl", "v2_bougie", mat("v2_cire", "#f6ecd8", 0.6, sss=0.3), (0.12, -0.78, 0.5), coll=coll, v=10, r=0.045, h=0.12)
    prim("uv", "v2_flamme", mat("v2_flamme", "#ffb040", 1, emission="#ffb040", force=25), (0.12, -0.78, 0.585), (0.012, 0.012, 0.025), coll=coll)
    prim("cyl", "v2_lanterne", mat("v2_lanterne", "#1e1a26", 0.4), (0.32, -0.85, 0.5), coll=coll, v=8, r=0.055, h=0.12)
    prim("cyl", "v2_lanterne_l", mat("v2_lanterne_lum", "#000000", 1, emission="#ffa83a", force=8), (0.32, -0.85, 0.5), coll=coll, v=8, r=0.047, h=0.1)
    prim("cyl", "v2_assiette", mat("v2_assiette", "#3a2f5a", 0.4), (-0.15, -0.82, 0.447), coll=coll, v=14, r=0.11, h=0.01)
    for i in range(3):
        prim("cyl", f"v2_cookie_{i}", mat("v2_cookie", "#c98a4a", 0.8), (-0.18 + 0.05 * i, -0.82 + 0.02 * (i % 2), 0.46 + 0.012 * i),
             coll=coll, v=9, r=0.04, h=0.015)
    pot = prim("cyl", "v2_pot", mat("v2_pot", "#b8703a", 0.6), (-0.3, -0.92, 0.52), coll=coll, v=8, r=0.07, h=0.15)
    feuille = mat("v2_plante", "#5f8f3a", 0.6)
    for i in range(10):
        a = i / 10 * math.tau
        prim("cone", f"v2_plante_{i}", feuille, (-0.3 + 0.05 * math.cos(a), -0.92 + 0.05 * math.sin(a), 0.66),
             (1, 0.35, 1), rot=(0.7 * math.sin(a), -0.7 * math.cos(a), a), coll=coll, v=4, r1=0.05, h=0.2)

    # éclairage : chaud à gauche, bleu-violet en contre-jour, bougie au premier plan
    L = {}
    L["cle"] = lumiere("v2_cle", "AREA", (-1.3, -1.3, 1.7), 80, "#ffb070", 0.8, cible=(0, 0, 1.25), coll=coll)
    L["contre"] = lumiere("v2_contre", "AREA", (1.0, 0.9, 1.8), 260, "#6e55ff", 0.6, cible=(0, 0, 1.3), coll=coll)
    L["fenetre"] = lumiere("v2_fenetre", "AREA", (0.2, 1.2, 1.7), 45, "#4a4cff", 3.0, cible=(0.2, -1, 1.0), coll=coll)
    L["lampe"] = lumiere("v2_lampe", "POINT", (-1.15, 0.6, 1.5), 70, "#ffa552", 0.15, coll=coll)
    L["bougie"] = lumiere("v2_bougie_l", "POINT", (0.12, -0.78, 0.62), 6, "#ff9a3a", 0.03, coll=coll)
    L["remplissage"] = lumiere("v2_rempl", "AREA", (1.4, -1.6, 1.0), 18, "#ffb38a", 1.5, cible=(0, 0, 1.0), coll=coll)
    return L
