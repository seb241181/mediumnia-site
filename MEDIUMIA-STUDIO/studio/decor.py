"""Le salon cosy de nuit : canapé, bibliothèque, table basse, grandes fenêtres, lampes chaudes."""
import math
import random
import bpy
from outils3d import mat, forme, collection, hex_rgb

BOIS = "#7a4f32"


def _lumiere(nom, type_, loc, energie, couleur, taille=1.0, rot=(0, 0, 0), coll=None):
    d = bpy.data.lights.new(nom, type_)
    d.energy = energie
    d.color = hex_rgb(couleur)[:3]
    if type_ == "AREA":
        d.size = taille
    else:
        d.shadow_soft_size = taille
    o = bpy.data.objects.new(nom, d)
    (coll or bpy.context.scene.collection).objects.link(o)
    o.location = loc
    o.rotation_euler = rot
    return o


def monde_nuit():
    w = bpy.data.worlds.new("Nuit")
    w.use_nodes = True
    bg = w.node_tree.nodes["Background"]
    bg.inputs["Color"].default_value = hex_rgb("#1a1440")
    bg.inputs["Strength"].default_value = 0.35
    bpy.context.scene.world = w


def salon():
    c = collection("Decor_Salon")
    random.seed(42)
    bois = mat("bois", BOIS, 0.6)
    bois_clair = mat("bois_clair", "#a8754c", 0.55)
    mur = mat("mur", "#33285a", 0.9)
    # sol + murs
    forme("cube", "sol", mat("parquet", "#6e4a33", 0.5), (0, 0, -0.05), (9, 9, 0.1), coll=c)
    for i in range(-8, 9):
        forme("cube", f"lame_{i}", mat("joint", "#5a3b29", 0.6), (i * 0.45, 0, 0.001), (0.01, 9, 0.002), coll=c)
    forme("cube", "mur_fond", mur, (0, 2.5, 1.6), (9, 0.1, 3.2), coll=c)
    forme("cube", "mur_gauche", mur, (-2.7, 0, 1.6), (0.1, 9, 3.2), coll=c)
    forme("cube", "mur_droit", mur, (2.7, 0, 1.6), (0.1, 9, 3.2), coll=c)
    forme("cube", "plafond", mat("plafond", "#3a2c35", 0.9), (0, 0, 3.2), (9, 9, 0.1), coll=c)
    forme("cube", "plinthe", bois, (0, 2.44, 0.06), (9, 0.03, 0.12), coll=c)
    # tapis
    forme("cyl", "tapis", mat("tapis", "#3a2a5e", 0.95), (0.1, 0.35, 0.005), (1.6, 1.0, 1), coll=c, r=1.0, h=0.01, v=10)
    forme("cyl", "tapis_bord", mat("tapis2", "#6b4fa0", 0.95), (0.1, 0.35, 0.003), (1.7, 1.08, 1), coll=c, r=1.0, h=0.01, v=10)

    # grandes fenêtres (fond droit) : ciel nocturne émissif + lune + étoiles
    ciel = mat("ciel", "#0b1230", 1, emission="#2a2f8a", force=1.4)
    cadre = mat("cadre", "#2a2230", 0.5)
    for i, x in enumerate((0.25, 1.25)):
        forme("cube", f"fenetre_{i}", ciel, (x, 2.44, 1.55), (0.9, 0.02, 2.1), coll=c)
        for dx in (-0.45, 0, 0.45):
            forme("cube", f"montant_{i}_{dx}", cadre, (x + dx, 2.42, 1.55), (0.04, 0.04, 2.14), coll=c)
        for dz in (0.5, 1.55, 2.6):
            forme("cube", f"traverse_{i}_{dz}", cadre, (x, 2.42, dz), (0.94, 0.04, 0.04), coll=c)
    forme("cyl", "lune", mat("lune", "#fff6d8", 1, emission="#fff1c4", force=6), (1.05, 2.425, 2.25),
          rot=(math.pi / 2, 0, 0), coll=c, r=0.13, h=0.005, v=12)
    etoile = mat("etoile", "#ffffff", 1, emission="#ffffff", force=8)
    for i in range(22):
        forme("ico", f"etoile_{i}", etoile, (random.uniform(-0.15, 1.65), 2.425, random.uniform(1.1, 2.55)),
              coll=c, r=random.uniform(0.006, 0.013), sub=1)
    # silhouettes de toits / arbres au loin
    for i in range(5):
        h = random.uniform(0.25, 0.6)
        forme("cube", f"immeuble_{i}", mat("immeuble", "#070a18", 1), (-0.1 + i * 0.38, 2.43, 0.5 + h / 2), (0.3, 0.01, h), coll=c)
        if random.random() < 0.8:
            forme("cube", f"fenetre_loin_{i}", mat("fen_loin", "#000000", 1, emission="#ffcf7a", force=3),
                  (-0.1 + i * 0.38 + 0.05, 2.425, 0.55 + h * 0.6), (0.04, 0.005, 0.05), coll=c)
    # rideaux
    for x in (-0.3, 1.8):
        forme("cube", f"rideau_{x}", mat("rideau", "#2a2050", 0.95), (x, 2.38, 1.6), (0.25, 0.06, 2.6), coll=c)

    # bibliothèque (fond gauche)
    bx = -1.75
    forme("cube", "biblio_fond", bois, (bx, 2.32, 1.15), (1.4, 0.04, 2.3), coll=c)
    for cote in (-0.7, 0.7):
        forme("cube", f"biblio_cote_{cote}", bois, (bx + cote, 2.15, 1.15), (0.05, 0.38, 2.3), coll=c)
    couleurs = ["#9c3b30", "#2f5d62", "#d9a441", "#4b3b6b", "#6b8f47", "#c46a3a", "#e7d9b4", "#30415e"]
    for n, z in enumerate((0.05, 0.6, 1.15, 1.7, 2.28)):
        forme("cube", f"etagere_{n}", bois, (bx, 2.15, z), (1.4, 0.38, 0.04), coll=c)
        if z > 2:
            continue
        x = bx - 0.64
        while x < bx + 0.6:
            w = random.uniform(0.035, 0.07)
            h = random.uniform(0.3, 0.46)
            if random.random() < 0.12:
                x += 0.08
                continue
            penche = random.random() < 0.08
            forme("cube", f"livre_{n}_{x:.2f}", mat(f"livre_{random.randrange(len(couleurs))}", random.choice(couleurs), 0.8),
                  (x + w / 2, 2.12, z + 0.02 + h / 2), (w, 0.26, h), rot=(0, 0.25 if penche else 0, 0), coll=c)
            x += w + 0.004
    # guirlande lumineuse au-dessus de la bibliothèque et des fenêtres
    ampoule = mat("guirlande", "#ffd28a", 1, emission="#ffb84d", force=12)
    for i in range(30):
        t = i / 29
        x = -2.45 + t * 4.6
        z = 2.72 - 0.12 * math.sin(t * math.pi * 6) ** 2
        forme("ico", f"guirlande_{i}", ampoule, (x, 2.38, z), coll=c, r=0.018, sub=1)

    # canapé
    velours = mat("velours", "#6e3230", 0.95)
    sx, sy = -0.35, 1.85
    forme("cube", "canape_assise", velours, (sx, sy, 0.3), (2.1, 0.8, 0.3), coll=c)
    forme("cube", "canape_dossier", velours, (sx, sy + 0.33, 0.62), (2.1, 0.22, 0.65), coll=c)
    for d in (-1.08, 1.08):
        forme("cube", f"canape_accoudoir_{d}", velours, (sx + d, sy, 0.45), (0.22, 0.85, 0.42), coll=c)
    for i, (dx, col) in enumerate(((-0.65, "#d9a441"), (0.6, "#7b4fb8"), (0.1, "#c46a3a"))):
        forme("cube", f"coussin_{i}", mat(f"coussin_{i}", col, 0.95), (sx + dx, sy + 0.18, 0.62), (0.38, 0.14, 0.36),
              rot=(-0.2, 0, random.uniform(-0.2, 0.2)), coll=c)
    forme("cube", "plaid", mat("plaid", "#e6d3b3", 0.95), (sx + 0.75, sy - 0.05, 0.47), (0.5, 0.7, 0.04), rot=(0, 0.05, 0.1), coll=c)

    # table basse + objets
    tx, ty = 0.2, 0.45
    forme("cube", "table_plateau", bois_clair, (tx, ty, 0.4), (1.25, 0.62, 0.05), coll=c)
    for dx in (-0.55, 0.55):
        for dy in (-0.25, 0.25):
            forme("cyl", f"table_pied_{dx}_{dy}", bois, (tx + dx, ty + dy, 0.19), coll=c, r=0.025, h=0.38, v=6)
    forme("cyl", "mug_table", mat("mug", "#d9a441", 0.4), (tx - 0.45, ty - 0.1, 0.47), coll=c, r=0.04, h=0.09, v=8)
    forme("cube", "livres_table", mat("livre_t", "#4b3b6b", 0.8), (tx - 0.25, ty + 0.12, 0.445), (0.24, 0.17, 0.04), rot=(0, 0, 0.2), coll=c)
    forme("cyl", "bougie", mat("bougie", "#f3ead7", 0.8), (tx - 0.42, ty + 0.17, 0.46), coll=c, r=0.03, h=0.07, v=8)
    forme("ico", "flamme", mat("flamme", "#ffb040", 1, emission="#ffb040", force=20), (tx - 0.42, ty + 0.17, 0.515), (0.6, 0.6, 1.4), coll=c, r=0.015, sub=1)

    # assiette de cookies + lanterne
    forme("cyl", "assiette", mat("assiette", "#3a2f5a", 0.4), (tx + 0.42, ty - 0.12, 0.43), coll=c, r=0.11, h=0.012, v=10)
    for i, (dx, dy) in enumerate(((-0.03, 0.0), (0.04, 0.02), (0.0, -0.04))):
        cookie = forme("cyl", f"cookie_{i}", mat("cookie", "#c98a4a", 0.8), (tx + 0.42 + dx, ty - 0.12 + dy, 0.445 + i * 0.01), coll=c, r=0.045, h=0.015, v=8)
        for j in range(3):
            forme("ico", f"pepite_{i}_{j}", mat("chocolat", "#3a2014", 0.6), (random.uniform(-0.025, 0.025), random.uniform(-0.025, 0.025), 0.008), parent=cookie, coll=c, r=0.008, sub=1)
    forme("cyl", "lanterne", mat("lanterne", "#1e1a26", 0.5), (tx + 0.1, ty + 0.15, 0.48), coll=c, r=0.06, h=0.13, v=8)
    forme("cyl", "lanterne_lumiere", mat("lanterne_l", "#000000", 1, emission="#ffb040", force=10), (tx + 0.1, ty + 0.15, 0.48), coll=c, r=0.05, h=0.1, v=8)
    # lierre suspendu (haut gauche)
    lierre = mat("lierre", "#7a9a3a", 0.7)
    for b_ in range(3):
        x0 = -1.2 + b_ * 0.3
        for i in range(10):
            forme("ico", f"lierre_{b_}_{i}", lierre, (x0 + 0.05 * math.sin(i * 1.3), 2.3, 3.1 - i * 0.12),
                  (1, 0.4, 1), coll=c, r=0.05, sub=1)

    # lampadaire (coin gauche) + lampe de chevet (droite du canapé)
    forme("cyl", "lampadaire_pied", mat("laiton", "#b08a4a", 0.3, metal=1), (-2.3, 1.2, 0.8), coll=c, r=0.015, h=1.6, v=6)
    forme("cyl", "lampadaire_base", mat("laiton", "#b08a4a", 0.3, metal=1), (-2.3, 1.2, 0.02), coll=c, r=0.15, h=0.03, v=8)
    abat = mat("abat_jour", "#f4d9a6", 0.9, emission="#ffb35a", force=4)
    forme("cone", "lampadaire_abat", abat, (-2.3, 1.2, 1.68), coll=c, r1=0.25, r2=0.15, h=0.28, v=8)
    forme("cube", "chevet", bois, (1.1, 1.95, 0.25), (0.4, 0.4, 0.5), coll=c)
    forme("ico", "chevet_lampe_pied", mat("ceramique", "#c46a3a", 0.4), (1.1, 1.95, 0.6), coll=c, r=0.09, sub=1)
    forme("cone", "chevet_abat", abat, (1.1, 1.95, 0.8), coll=c, r1=0.16, r2=0.1, h=0.18, v=8)
    # plante
    forme("cyl", "pot", mat("pot", "#b8613a", 0.7), (2.1, 1.9, 0.2), coll=c, r=0.18, h=0.4, v=8)
    feuille = mat("feuille", "#3f7a45", 0.7)
    for i in range(9):
        a = i / 9 * math.tau
        forme("cone", f"feuille_{i}", feuille, (2.1 + 0.1 * math.cos(a), 1.9 + 0.1 * math.sin(a), 0.65),
              rot=(0.5 * math.sin(a), -0.5 * math.cos(a), a), coll=c, r1=0.07, r2=0, h=random.uniform(0.5, 0.8), v=4)
    # tableau au mur gauche du fond
    forme("cube", "cadre_tableau", mat("or_cadre", "#d9a93f", 0.3, metal=1), (-1.75, 2.44, 2.62), (0.7, 0.02, 0.32), coll=c)

    # éclairage
    L = collection("Lumieres")
    _lumiere("lampadaire", "POINT", (-2.3, 1.2, 1.6), 140, "#ffad5c", 0.2, coll=L)
    _lumiere("chevet", "POINT", (1.1, 1.95, 0.85), 60, "#ffb066", 0.15, coll=L)
    _lumiere("bougie_l", "POINT", (tx - 0.42, ty + 0.17, 0.56), 4, "#ff9a3a", 0.02, coll=L)
    _lumiere("cle_chaude", "AREA", (-1.6, -3.0, 3.0), 380, "#ffd2a1", 3.0, rot=(math.radians(55), 0, math.radians(-25)), coll=L)
    _lumiere("remplissage", "AREA", (2.2, -2.5, 1.8), 140, "#b9a0ff", 2.5, rot=(math.radians(70), 0, math.radians(40)), coll=L)
    _lumiere("contre_lune", "AREA", (0.8, 2.2, 2.4), 200, "#8a6bff", 2.0, rot=(math.radians(-60), 0, 0), coll=L)
    return c
