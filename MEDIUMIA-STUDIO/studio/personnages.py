"""Les cinq personnages permanents de MEDIUMIA STUDIO.

Chaque personnage est une hiérarchie de pivots (empties) + formes low poly.
Les pivots sont nommés "<perso>.<partie>" pour pouvoir les retrouver dans
n'importe quel fichier .blend (voir rig()).

Parties animables communes :
  racine, bassin, colonne, cou (lacet / regarder), tete (inclinaison),
  epaule_G/D, coude_G/D, jambe_G/D, genou_G/D,
  oeil_G/D, sourcil_G/D, bouche, main_G/D (accroche des accessoires).

Repère : le personnage regarde vers -Y. G = côté +X.
Pour ajuster une apparence : modifier PALETTES ci-dessous.
"""
import math
import random
import bpy
from outils3d import mat, forme, pivot, texte, collection

# Couleurs relevées sur l'illustration de référence (reference/illustration_reference.png)
PALETTES = {
    "sebastien": dict(peau="#e8b48e", cheveux="#5b3a26", meche="#d8cbb4", barbe="#6a432b", oeil="#2d5d93",
                      haut="#3b36b0", col="#f1ece4", bas="#2a2440", chaussures="#efeae2", bouche="#6a2a22"),
    "claude": dict(peau="#e9b48c", cheveux="#3e2618", haut="#4a2a20", col="#f1ece4", logo="#e3b04b",
                   bas="#2e1d18", chaussures="#231512", carnet="#26232e", lunettes="#1a1414", bouche="#6a2e2a"),
    "codex": dict(peau="#4a4268", cheveux="#2a2a6e", haut="#3a38a8", capuche="#33309a", oeil_lum="#f4f0ff",
                  bas="#25223e", chaussures="#d8d4e8", bouche="#1c1830", logo="#c9b8ff"),
    "clea": dict(peau="#f4c6c0", cheveux="#5a2a9e", robe="#5a2e9e", robe2="#3e2272", oeil="#3a1e58",
                 bijoux="#f0c25a", chaussures="#2e1a4a", bouche="#b04a6a", gemme="#c98cff"),
    "lumy": dict(corps="#f6f1ea", or_="#e0a93a", visiere="#120f1c", yeux="#ffc23a"),
}


def rig(nom):
    """Retrouve les pivots d'un personnage par leur nom (marche aussi sur un .blend chargé)."""
    p = nom + "."
    return {o.name[len(p):]: o for o in bpy.data.objects if o.name.startswith(p)}


# ---------------------------------------------------------------- squelette

def _humanoide(nom, pal, coll, tenue_bas=True, jupe=False):
    P = lambda n: f"{nom}.{n}"
    peau = mat(P("peau"), pal["peau"], 0.7)
    haut = mat(P("haut"), pal.get("haut", pal.get("robe")), 0.8)
    bas = mat(P("bas"), pal.get("bas", pal["peau"]), 0.8)
    chauss = mat(P("chaussures"), pal["chaussures"], 0.5)
    if pal.get("oeil_lum"):  # yeux lumineux (Codex sous sa capuche)
        noir = mat(P("oeil"), "#000000", 0.3, emission=pal["oeil_lum"], force=2.5)
    else:
        noir = mat(P("oeil"), pal.get("oeil", "#151515"), 0.2)
    blanc = mat("reflet_blanc", "#ffffff", 0.2, emission="#ffffff", force=2.0)

    r = {}
    r["racine"] = pivot(P("racine"), coll=coll)
    r["bassin"] = pivot(P("bassin"), r["racine"], (0, 0, 0.85), coll=coll)
    # jambes
    for cote, sx in (("G", 1), ("D", -1)):
        j = r["jambe_" + cote] = pivot(P("jambe_" + cote), r["bassin"], (0.09 * sx, 0, 0), coll=coll)
        forme("cyl", P("cuisse_" + cote), bas if tenue_bas else peau, (0, 0, -0.21), parent=j, coll=coll, r=0.075, h=0.44, v=7)
        g = r["genou_" + cote] = pivot(P("genou_" + cote), j, (0, 0, -0.42), coll=coll)
        forme("cyl", P("tibia_" + cote), bas if tenue_bas else peau, (0, 0, -0.19), parent=g, coll=coll, r=0.062, h=0.4, v=7)
        forme("cube", P("chaussure_" + cote), chauss, (0, -0.045, -0.405), (0.11, 0.21, 0.075), parent=g, coll=coll)
    # buste
    r["colonne"] = pivot(P("colonne"), r["bassin"], (0, 0, 0), coll=coll)
    forme("cone", P("torse"), haut, (0, 0, 0.29), (1, 0.68, 1), parent=r["colonne"], coll=coll, r1=0.17, r2=0.215, h=0.58, v=8)
    if jupe:
        forme("cone", P("jupe"), mat(P("robe2"), pal["robe2"], 0.8), (0, 0, -0.18), (1, 0.8, 1),
              parent=r["bassin"], coll=coll, r1=0.31, r2=0.17, h=0.5, v=9)
    # cou + tête
    r["cou"] = pivot(P("cou"), r["colonne"], (0, 0, 0.58), coll=coll)
    forme("cyl", P("nuque"), peau, (0, 0, 0.03), parent=r["cou"], coll=coll, r=0.05, h=0.09, v=6)
    r["tete"] = pivot(P("tete"), r["cou"], (0, 0, 0.06), coll=coll)
    forme("ico", P("crane"), peau, (0, 0, 0.17), (1, 0.94, 1.08), parent=r["tete"], coll=coll, r=0.16, sub=2)
    forme("cone", P("nez"), peau, (0, -0.16, 0.145), rot=(math.radians(-80), 0, 0), parent=r["tete"], coll=coll, r1=0.022, r2=0, h=0.05, v=4)
    for cote, sx in (("G", 1), ("D", -1)):
        forme("ico", P("oreille_" + cote), peau, (0.158 * sx, 0, 0.17), (0.4, 0.8, 1), parent=r["tete"], coll=coll, r=0.035, sub=1)
        o = r["oeil_" + cote] = forme("ico", P("oeil_" + cote), noir, (0.055 * sx, -0.143, 0.19), (1, 0.55, 1.35),
                                       parent=r["tete"], coll=coll, r=0.021, sub=1)
        forme("ico", P("reflet_" + cote), blanc, (0.35, -0.9, 0.35), (0.35, 0.35, 0.3), parent=o, coll=coll, r=0.021, sub=1)
        s = r["sourcil_" + cote] = forme("cube", P("sourcil_" + cote), mat(P("cheveux"), pal.get("cheveux", "#333333")),
                                          (0.058 * sx, -0.148, 0.245), (0.055, 0.014, 0.013), parent=r["tete"], coll=coll)
        s["rest"] = [0, 0, 0]
    r["bouche"] = forme("uv", P("bouche"), mat(P("bouche_m"), pal["bouche"], 0.4), (0, -0.143, 0.098), (0.036, 0.008, 0.013),
                        parent=r["tete"], coll=coll, r=1, seg=8, rings=4)
    # bras
    for cote, sx in (("G", 1), ("D", -1)):
        e = r["epaule_" + cote] = pivot(P("epaule_" + cote), r["colonne"], (0.215 * sx, 0, 0.5),
                                        rot=(0, -0.12 * sx, 0), coll=coll)
        forme("cyl", P("bras_" + cote), haut, (0, 0, -0.14), parent=e, coll=coll, r=0.052, h=0.3, v=7)
        c = r["coude_" + cote] = pivot(P("coude_" + cote), e, (0, 0, -0.28), coll=coll)
        forme("cyl", P("avantbras_" + cote), haut, (0, 0, -0.12), parent=c, coll=coll, r=0.047, h=0.26, v=7)
        forme("ico", P("paume_" + cote), peau, (0, 0, -0.28), (0.9, 0.7, 1.1), parent=c, coll=coll, r=0.048, sub=1)
        r["main_" + cote] = pivot(P("main_" + cote), c, (0, 0, -0.3), coll=coll)
    return r


# ---------------------------------------------------------------- les 5

def sebastien(coll):
    nom, pal = "sebastien", PALETTES["sebastien"]
    r = _humanoide(nom, pal, coll)
    t = r["tete"]
    ch, me, ba = mat("sebastien.chev", pal["cheveux"], 0.8), mat("sebastien.meche", pal["meche"], 0.7), mat("sebastien.barbe", pal["barbe"], 0.9)
    forme("ico", "sebastien.cheveux", ch, (0, 0.02, 0.24), (1.04, 1.0, 0.62), parent=t, coll=coll, r=0.165, sub=2)
    random.seed(3)
    for i in range(9):  # cheveux en épis
        a = i / 9 * math.tau
        forme("cone", f"sebastien.epi_{i}", ch, (0.07 * math.cos(a), 0.06 * math.sin(a) + 0.01, 0.31),
              rot=(-0.5 * math.sin(a) + random.uniform(-0.2, 0.2), 0.5 * math.cos(a), 0), parent=t, coll=coll, r1=0.05, h=0.1, v=4)
    forme("cone", "sebastien.col", mat("sebastien.col_m", pal["col"], 0.8), (0, 0, 0.56), (1, 0.7, 1), parent=r["colonne"], coll=coll, r1=0.13, r2=0.07, h=0.07, v=8)
    forme("cube", "sebastien.meche", me, (0.04, -0.12, 0.3), (0.12, 0.05, 0.05), rot=(0.55, 0.15, -0.3), parent=t, coll=coll)
    forme("cube", "sebastien.meche2", me, (0.1, -0.085, 0.285), (0.06, 0.04, 0.02), rot=(0.4, 0.3, -0.6), parent=t, coll=coll)
    forme("ico", "sebastien.barbe", ba, (0, -0.06, 0.08), (1.0, 0.75, 0.62), parent=t, coll=coll, r=0.15, sub=2)
    forme("cube", "sebastien.moustache", ba, (0, -0.158, 0.118), (0.08, 0.02, 0.018), parent=t, coll=coll)
    r["bouche"].location.z = 0.096
    r["bouche"].location.y = -0.152
    # café (main G) + smartphone (main D)
    tasse = forme("cyl", "sebastien.tasse", mat("tasse", "#f2ede4", 0.3), (0, -0.05, 0.02), rot=(1.25, 0, 0), parent=r["main_G"], coll=coll, r=0.045, h=0.1, v=8)
    forme("cyl", "sebastien.cafe", mat("cafe", "#3b2214", 0.2), (0, 0, 0.051), (1, 1, 0.02), parent=tasse, coll=coll, r=0.04, h=1, v=8)
    texte("sebastien.logo_tasse", "</>", mat("logo_tasse", "#2a2440", 0.5), 0.035, (0, -0.046, 0.0), (math.pi / 2, 0, 0), parent=tasse, coll=coll)
    forme("torus", "sebastien.anse", mat("tasse", "#f2ede4", 0.3), (0.05, 0, 0), rot=(math.pi / 2, 0, 0), parent=tasse, coll=coll, R=0.025, rr=0.008, maj=8)
    tel = forme("cube", "sebastien.telephone", mat("tel", "#1a1a1e", 0.3), (0, -0.04, 0.02), (0.075, 0.012, 0.15), parent=r["main_D"], coll=coll)
    forme("cube", "sebastien.ecran", mat("ecran_tel", "#000000", 0.3, emission="#ff3d7f", force=3), (0, -0.6, 0), (0.85, 0.2, 0.9), parent=tel, coll=coll)
    # pose de repos : tient tasse et téléphone devant lui
    for c, rx in (("G", -0.25), ("D", -0.2)):
        r["coude_" + c].rotation_euler = (-1.25 if c == "G" else -1.1, 0, 0)
        r["coude_" + c]["rest"] = list(r["coude_" + c].rotation_euler)
    return r


def claude(coll):
    nom, pal = "claude", PALETTES["claude"]
    r = _humanoide(nom, pal, coll)
    t = r["tete"]
    ch = mat("claude.chev", pal["cheveux"], 0.8)
    forme("ico", "claude.cheveux", ch, (0, 0.025, 0.235), (1.05, 1.02, 0.6), parent=t, coll=coll, r=0.165, sub=2)
    random.seed(5)
    for i in range(8):
        forme("cone", f"claude.meche_{i}", ch, (random.uniform(-0.1, 0.1), random.uniform(-0.11, 0.06), 0.31),
              rot=(random.uniform(-0.9, 0.2), random.uniform(-0.7, 0.7), 0), parent=t, coll=coll, r1=0.05, h=0.08, v=4)
    or_ = mat("claude.logo_m", pal["logo"], 0.3, metal=1, emission=pal["logo"], force=0.6)
    for i in range(3):  # logo "calques" doré
        forme("cube", f"claude.logo_{i}", or_, (0.075, -0.142, 0.36 + i * 0.022), (0.05, 0.004, 0.05),
              rot=(0, math.pi / 4, 0), parent=r["colonne"], coll=coll)
    # col de chemise
    forme("cone", "claude.col", mat("claude.col_m", pal["col"], 0.8), (0, 0, 0.56), (1, 0.7, 1), parent=r["colonne"], coll=coll, r1=0.13, r2=0.07, h=0.08, v=8)
    # lunettes
    lu = mat("claude.lunettes_m", pal["lunettes"], 0.3, metal=0.5)
    for sx in (1, -1):
        forme("torus", f"claude.verre_{sx}", lu, (0.056 * sx, -0.16, 0.19), rot=(math.pi / 2, math.pi / 4, 0), parent=t, coll=coll, R=0.042, rr=0.006, maj=4)
        forme("cube", f"claude.branche_{sx}", lu, (0.105 * sx, -0.08, 0.195), (0.006, 0.16, 0.006), parent=t, coll=coll)
    forme("cube", "claude.pont", lu, (0, -0.162, 0.195), (0.04, 0.006, 0.006), parent=t, coll=coll)
    # carnet (main G) + stylo (main D)
    carnet = forme("cube", "claude.carnet", mat("claude.carnet_m", pal["carnet"], 0.6), (0, -0.06, 0.03), (0.15, 0.025, 0.2),
                   rot=(0.5, 0, 0), parent=r["main_G"], coll=coll)
    forme("cube", "claude.pages", mat("pages", "#f6f1e6", 0.9), (0, -0.6, 0), (0.92, 0.3, 0.94), parent=carnet, coll=coll)
    forme("cyl", "claude.stylo", mat("stylo", "#202020", 0.3), (0, -0.03, 0.03), rot=(0.9, 0, 0), parent=r["main_D"], coll=coll, r=0.008, h=0.14, v=6)
    r["coude_G"].rotation_euler = (-1.35, 0, -0.3)
    r["coude_G"]["rest"] = list(r["coude_G"].rotation_euler)
    r["coude_D"].rotation_euler = (-0.6, 0, 0)
    r["coude_D"]["rest"] = list(r["coude_D"].rotation_euler)
    return r


def codex(coll):
    nom, pal = "codex", PALETTES["codex"]
    r = _humanoide(nom, pal, coll)
    t = r["tete"]
    ch = mat("codex.chev", pal["cheveux"], 0.9)
    # capuche relevée : le visage reste dans l'ombre, seuls les yeux brillent
    cap = mat("codex.capuche_m", pal["capuche"], 0.85)
    forme("ico", "codex.capuche", cap, (0, 0.07, 0.2), (1.12, 1.0, 1.12), parent=t, coll=coll, r=0.2, sub=2)
    forme("torus", "codex.capuche_bord", cap, (0, -0.125, 0.18), (1, 1, 1.15), rot=(math.pi / 2 - 0.15, 0, 0),
          parent=t, coll=coll, R=0.155, rr=0.035, maj=12, min=5)
    forme("cone", "codex.capuche_pointe", cap, (0, 0.12, 0.37), rot=(-0.6, 0, 0), parent=t, coll=coll, r1=0.1, h=0.12, v=6)
    texte("codex.logo_sweat", "</>", mat("codex.logo_m", "#000000", 0.4, emission=pal["logo"], force=2.5), 0.07,
          (0, -0.14, 0.3), (math.pi / 2, 0, 0), parent=r["colonne"], coll=coll)
    blanc = mat("cordon", "#eeeeee", 0.6)
    for sx in (1, -1):
        forme("cyl", f"codex.cordon_{sx}", blanc, (0.04 * sx, -0.15, 0.42), parent=r["colonne"], coll=coll, r=0.006, h=0.16, v=4)
    forme("cube", "codex.poche", mat("codex.capuche_m", pal["capuche"], 0.85), (0, -0.145, 0.15), (0.22, 0.02, 0.1), parent=r["colonne"], coll=coll)
    # assis : cuisses vers l'avant, tibias vers le bas
    r["bassin"].location.z = 0.5
    for c in ("G", "D"):
        r["jambe_" + c].rotation_euler = (-math.pi / 2, 0, 0)
        r["genou_" + c].rotation_euler = (math.pi / 2, 0, 0)
        r["coude_" + c].rotation_euler = (-1.3, 0, 0)
        r["epaule_" + c].rotation_euler = (-0.45, 0, 0)
        for p in ("jambe_", "genou_", "coude_", "epaule_"):
            r[p + c]["rest"] = list(r[p + c].rotation_euler)
    r["colonne"].rotation_euler = (0.18, 0, 0)  # légèrement penché vers l'écran
    r["colonne"]["rest"] = list(r["colonne"].rotation_euler)
    _ordinateur_et_jauge(r, coll)
    return r


def _ordinateur_et_jauge(r, coll):
    """Ordinateur sur les genoux + jauge de quota holographique (face caméra)."""
    gris = mat("codex.alu", "#9aa3ad", 0.3, metal=0.8)
    base = forme("cube", "codex.ordi_base", gris, (0, -0.27, 0.6), (0.36, 0.25, 0.02), parent=r["racine"], coll=coll)
    forme("cube", "codex.clavier", mat("clavier", "#22252b", 0.6), (0, 0.05, 0.6), (0.85, 0.6, 0.5), parent=base, coll=coll)
    ch = r["charniere"] = pivot("codex.charniere", r["racine"], (0, -0.39, 0.61), rot=(0.3, 0, 0), coll=coll)
    ecran = forme("cube", "codex.ordi_ecran", gris, (0, 0, 0.12), (0.36, 0.012, 0.24), parent=ch, coll=coll)
    forme("cube", "codex.ecran_code", mat("code_ecran", "#0d1117", 0.4, emission="#3d7bff", force=2.5),
          (0, 0.55, 0), (0.9, 0.1, 0.85), parent=ecran, coll=coll)
    texte("codex.logo", "</>", mat("logo", "#000000", 0.4, emission="#8fb8ff", force=4), 0.06,
          (0, -0.007, 0.12), (math.pi / 2, 0, 0), parent=ch, coll=coll)
    # jauge holographique
    holo = mat("holo", "#0a1a2a", 0.3, emission="#1d6fa3", force=0.6)
    bord = mat("holo_bord", "#000000", 0.3, emission="#7fe8ff", force=5)
    j = r["jauge"] = pivot("codex.jauge", r["racine"], (0.36, -0.25, 1.42), coll=coll)
    forme("cube", "codex.jauge_panneau", holo, (0, 0, 0), (0.42, 0.01, 0.22), parent=j, coll=coll)
    for z in (-0.11, 0.11):
        forme("cube", f"codex.jauge_bord_{z}", bord, (0, -0.006, z), (0.42, 0.006, 0.006), parent=j, coll=coll)
    for x in (-0.21, 0.21):
        forme("cube", f"codex.jauge_bordv_{x}", bord, (x, -0.006, 0), (0.006, 0.006, 0.22), parent=j, coll=coll)
    texte("codex.jauge_titre", "QUOTA CODEX", bord, 0.045, (0, -0.008, 0.07), parent=j, coll=coll)
    forme("cube", "codex.jauge_borne", bord, (0.205, -0.006, 0.0), (0.02, 0.006, 0.05), parent=j, coll=coll)  # borne de batterie
    r["zzz"] = texte("codex.zzz", "z Z Z", mat("zzz", "#000000", 0.3, emission="#ffffff", force=4), 0.07,
                     (0.25, -0.2, 1.15), (math.pi / 2, 0, 0.2), parent=r["racine"], coll=coll)
    forme("cube", "codex.jauge_fond", mat("holo_fond", "#000000", 0.3, emission="#123047", force=1), (0, -0.007, 0.0), (0.36, 0.004, 0.045), parent=j, coll=coll)
    rem = r["jauge_niveau"] = pivot("codex.jauge_niveau", j, (-0.18, -0.009, 0.0), coll=coll)
    for nom, coul in (("ambre", "#ffb020"), ("rouge", "#ff2a2a")):
        r["barre_" + nom] = forme("cube", "codex.jauge_barre_" + nom, mat("barre_" + nom, "#000000", 0.3, emission=coul, force=7),
                                  (0.18, 0, 0), (0.36, 0.004, 0.04), parent=rem, coll=coll)


def clea(coll):
    nom, pal = "clea", PALETTES["clea"]
    r = _humanoide(nom, pal, coll, tenue_bas=False, jupe=True)
    t = r["tete"]
    ch = mat("clea.chev", pal["cheveux"], 0.6)
    forme("ico", "clea.cheveux", ch, (0, 0.03, 0.23), (1.08, 1.05, 0.7), parent=t, coll=coll, r=0.168, sub=2)
    forme("cube", "clea.cheveux_dos", ch, (0, 0.09, 0.07), (0.3, 0.1, 0.34), rot=(-0.15, 0, 0), parent=t, coll=coll)
    for sx in (1, -1):
        forme("cube", f"clea.meche_{sx}", ch, (0.13 * sx, -0.04, 0.1), (0.06, 0.08, 0.26), rot=(0, 0.12 * sx, 0), parent=t, coll=coll)
    forme("ico", "clea.chignon", ch, (0, 0.06, 0.37), parent=t, coll=coll, r=0.085, sub=2)
    bij = mat("clea.bijoux_m", pal["bijoux"], 0.25, metal=1.0)
    forme("cone", "clea.triangle", mat("clea.tri", pal["bijoux"], 0.3, metal=1, emission=pal["bijoux"], force=1.5),
          (0.07, -0.02, 0.4), (1, 0.3, 1), rot=(0, 0, 0.3), parent=t, coll=coll, r1=0.035, h=0.05, v=3)
    forme("torus", "clea.collier", bij, (0, -0.02, 0.555), (1, 0.75, 1), parent=r["colonne"], coll=coll, R=0.1, rr=0.008, maj=14)
    gem = mat("clea.gemme_m", pal["gemme"], 0.1, emission=pal["gemme"], force=6)
    for sz, rx in ((1, 0), (-1, math.pi)):  # gemme en losange sur la poitrine
        forme("cone", f"clea.gemme_{sz}", gem, (0, -0.14, 0.36 + 0.022 * sz), (1, 0.4, 1), rot=(rx, 0, 0),
              parent=r["colonne"], coll=coll, r1=0.035, h=0.045, v=4)
    for sx in (1, -1):
        forme("ico", f"clea.boucle_{sx}", bij, (0.16 * sx, -0.01, 0.12), parent=t, coll=coll, r=0.012, sub=1)
    forme("cyl", "clea.ceinture", bij, (0, 0, 0.02), (1, 0.7, 1), parent=r["colonne"], coll=coll, r=0.175, h=0.025, v=8)
    # mains jointes devant elle : posture calme
    for c, sz in (("G", -0.55), ("D", 0.55)):
        r["epaule_" + c].rotation_euler = (-0.25, 0, 0)
        r["coude_" + c].rotation_euler = (-1.1, 0, sz)
        r["epaule_" + c]["rest"] = list(r["epaule_" + c].rotation_euler)
        r["coude_" + c]["rest"] = list(r["coude_" + c].rotation_euler)
    return r


def lumy(coll):
    """Robot blanc et or. Même nomenclature de pivots que les humains."""
    nom, pal = "lumy", PALETTES["lumy"]
    P = lambda n: f"{nom}.{n}"
    blanc = mat(P("blanc"), pal["corps"], 0.35)
    or_ = mat(P("or"), pal["or_"], 0.25, metal=1.0)
    vis = mat(P("visiere"), pal["visiere"], 0.15)
    yeux = mat(P("yeux"), "#000000", 0.3, emission=pal["yeux"], force=3.5)
    r = {}
    r["racine"] = pivot(P("racine"), coll=coll)
    r["bassin"] = pivot(P("bassin"), r["racine"], (0, 0, 0.55), coll=coll)
    for cote, sx in (("G", 1), ("D", -1)):
        j = r["jambe_" + cote] = pivot(P("jambe_" + cote), r["bassin"], (0.1 * sx, 0, 0), coll=coll)
        forme("cyl", P("cuisse_" + cote), blanc, (0, 0, -0.14), parent=j, coll=coll, r=0.06, h=0.28, v=8)
        g = r["genou_" + cote] = pivot(P("genou_" + cote), j, (0, 0, -0.28), coll=coll)
        forme("ico", P("rotule_" + cote), or_, (0, 0, 0), parent=g, coll=coll, r=0.055, sub=1)
        forme("cyl", P("tibia_" + cote), blanc, (0, 0, -0.1), parent=g, coll=coll, r=0.05, h=0.18, v=8)
        forme("cone", P("pied_" + cote), blanc, (0, -0.03, -0.2), (1, 1.4, 1), parent=g, coll=coll, r1=0.1, r2=0.06, h=0.12, v=8)
    r["colonne"] = pivot(P("colonne"), r["bassin"], (0, 0, 0), coll=coll)
    forme("ico", P("corps"), blanc, (0, 0, 0.25), (1, 0.85, 1.15), parent=r["colonne"], coll=coll, r=0.25, sub=2)
    forme("torus", P("ceinture"), or_, (0, 0, 0.14), (1, 0.85, 1), parent=r["colonne"], coll=coll, R=0.235, rr=0.022, maj=16)
    coeur = mat(P("coeur_m"), "#000000", 0.2, emission="#ffc23a", force=8)
    for sx in (1, -1):  # coeur doré lumineux
        forme("ico", P(f"coeur_{sx}"), coeur, (0.022 * sx, -0.205, 0.31), (1, 0.4, 1), parent=r["colonne"], coll=coll, r=0.03, sub=1)
    forme("cone", P("coeur_pointe"), coeur, (0, -0.205, 0.285), (1, 0.4, 1), rot=(math.pi, 0, 0), parent=r["colonne"], coll=coll, r1=0.05, h=0.05, v=4)
    r["cou"] = pivot(P("cou"), r["colonne"], (0, 0, 0.52), coll=coll)
    forme("cyl", P("nuque"), or_, (0, 0, 0.03), parent=r["cou"], coll=coll, r=0.05, h=0.08, v=8)
    r["tete"] = pivot(P("tete"), r["cou"], (0, 0, 0.06), coll=coll)
    forme("ico", P("crane"), blanc, (0, 0, 0.19), (1.2, 1.0, 0.95), parent=r["tete"], coll=coll, r=0.2, sub=2)
    forme("ico", P("visiere"), vis, (0, -0.1, 0.19), (1.15, 0.6, 0.72), parent=r["tete"], coll=coll, r=0.18, sub=2)
    for cote, sx in (("G", 1), ("D", -1)):
        r["oeil_" + cote] = forme("ico", P("oeil_" + cote), yeux, (0.075 * sx, -0.205, 0.21), (1, 0.35, 1.3), parent=r["tete"], coll=coll, r=0.032, sub=1)
        r["sourcil_" + cote] = forme("cube", P("sourcil_" + cote), yeux, (0.075 * sx, -0.2, 0.27), (0.05, 0.01, 0.01), parent=r["tete"], coll=coll)
        r["sourcil_" + cote]["rest"] = [0, 0, 0]
        forme("cyl", P("oreille_" + cote), or_, (0.235 * sx, 0, 0.19), rot=(0, math.pi / 2, 0), parent=r["tete"], coll=coll, r=0.085, h=0.06, v=10)
        forme("torus", P("anneau_" + cote), yeux, (0.268 * sx, 0, 0.19), rot=(0, math.pi / 2, 0), parent=r["tete"], coll=coll, R=0.06, rr=0.012, maj=12)
    r["bouche"] = forme("cube", P("bouche"), yeux, (0, -0.205, 0.13), (0.07, 0.01, 0.012), parent=r["tete"], coll=coll)
    forme("cyl", P("antenne"), or_, (0, 0, 0.42), parent=r["tete"], coll=coll, r=0.008, h=0.12, v=6)
    forme("ico", P("antenne_boule"), mat(P("antenne_m"), pal["or_"], 0.2, metal=1, emission="#ffcf5a", force=3), (0, 0, 0.49), parent=r["tete"], coll=coll, r=0.03, sub=1)
    for cote, sx in (("G", 1), ("D", -1)):
        e = r["epaule_" + cote] = pivot(P("epaule_" + cote), r["colonne"], (0.25 * sx, 0, 0.38), rot=(0, -0.25 * sx, 0), coll=coll)
        forme("ico", P("epaulette_" + cote), or_, (0, 0, 0), parent=e, coll=coll, r=0.06, sub=1)
        forme("cyl", P("bras_" + cote), blanc, (0, 0, -0.12), parent=e, coll=coll, r=0.045, h=0.22, v=8)
        c = r["coude_" + cote] = pivot(P("coude_" + cote), e, (0, 0, -0.24), coll=coll)
        forme("cyl", P("avantbras_" + cote), blanc, (0, 0, -0.1), parent=c, coll=coll, r=0.042, h=0.2, v=8)
        forme("ico", P("main_m_" + cote), or_, (0, 0, -0.22), parent=c, coll=coll, r=0.05, sub=1)
        r["main_" + cote] = pivot(P("main_" + cote), c, (0, 0, -0.24), coll=coll)
    return r


CONSTRUCTEURS = dict(sebastien=sebastien, claude=claude, codex=codex, clea=clea, lumy=lumy)
NOMS = dict(sebastien="Sébastien", claude="Claude", codex="Codex", clea="Cléa", lumy="Lumy")


def construire(nom, position=(0, 0, 0), orientation=0.0, parent_coll=None):
    coll = collection("Perso_" + nom, parent_coll)
    r = CONSTRUCTEURS[nom](coll)
    r["racine"].location = position
    r["racine"].rotation_euler = (0, 0, orientation)
    r["racine"]["rest"] = [0, 0, orientation]
    return r
