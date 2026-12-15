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

PALETTES = {
    "sebastien": dict(peau="#e0ac8a", cheveux="#2b2420", meche="#b9b9b9", barbe="#3a302a",
                      haut="#3b4a5a", bas="#2a3550", chaussures="#5a3b28", bouche="#5a2a26"),
    "claude": dict(peau="#efc3a0", cheveux="#6b4a33", haut="#8a5a3b", col="#e9dcc6",
                   bas="#4a3426", chaussures="#3a2618", carnet="#cc785c", lunettes="#222222", bouche="#6a2e2a"),
    "codex": dict(peau="#d79c78", cheveux="#1f1d24", haut="#2f6fd6", capuche="#2a5fb8",
                  bas="#2b2b33", chaussures="#e8e8e8", bouche="#5a2a26"),
    "clea": dict(peau="#f1c8ae", cheveux="#3b2140", robe="#7b4fb8", robe2="#5e3a96",
                 bijoux="#e6c36a", chaussures="#3a2448", bouche="#8a3a55"),
    "lumy": dict(corps="#f4f2ee", or_="#d9a93f", visiere="#141826", yeux="#7fe8ff"),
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
    noir = mat("oeil_noir", "#151515", 0.2)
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
    forme("cube", "sebastien.meche", me, (0.05, -0.115, 0.295), (0.1, 0.04, 0.022), rot=(0.45, 0.15, -0.3), parent=t, coll=coll)
    forme("cube", "sebastien.meche2", me, (0.1, -0.085, 0.285), (0.06, 0.04, 0.02), rot=(0.4, 0.3, -0.6), parent=t, coll=coll)
    forme("ico", "sebastien.barbe", ba, (0, -0.06, 0.08), (1.0, 0.75, 0.62), parent=t, coll=coll, r=0.15, sub=2)
    forme("cube", "sebastien.moustache", ba, (0, -0.158, 0.118), (0.08, 0.02, 0.018), parent=t, coll=coll)
    r["bouche"].location.z = 0.096
    r["bouche"].location.y = -0.152
    # café (main G) + smartphone (main D)
    tasse = forme("cyl", "sebastien.tasse", mat("tasse", "#f2ede4", 0.3), (0, -0.05, 0.02), rot=(1.25, 0, 0), parent=r["main_G"], coll=coll, r=0.045, h=0.1, v=8)
    forme("cyl", "sebastien.cafe", mat("cafe", "#3b2214", 0.2), (0, 0, 0.051), (1, 1, 0.02), parent=tasse, coll=coll, r=0.04, h=1, v=8)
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
    forme("cube", "claude.raie", ch, (-0.06, -0.11, 0.3), (0.12, 0.06, 0.035), rot=(0.25, 0, 0.15), parent=t, coll=coll)
    # col de chemise
    forme("cone", "claude.col", mat("claude.col_m", pal["col"], 0.8), (0, 0, 0.56), (1, 0.7, 1), parent=r["colonne"], coll=coll, r1=0.13, r2=0.07, h=0.08, v=8)
    # lunettes
    lu = mat("claude.lunettes_m", pal["lunettes"], 0.3, metal=0.5)
    for sx in (1, -1):
        forme("torus", f"claude.verre_{sx}", lu, (0.056 * sx, -0.16, 0.19), rot=(math.pi / 2, 0, 0), parent=t, coll=coll, R=0.034, rr=0.006, maj=10)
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
    forme("ico", "codex.cheveux", ch, (0, 0.02, 0.24), (1.06, 1.04, 0.66), parent=t, coll=coll, r=0.165, sub=1)
    random.seed(7)
    for i in range(6):
        forme("cone", f"codex.epi_{i}", ch, (random.uniform(-0.1, 0.1), random.uniform(-0.12, 0.05), 0.31),
              rot=(random.uniform(-0.8, 0.3), random.uniform(-0.6, 0.6), 0), parent=t, coll=coll, r1=0.04, h=0.09, v=4)
    # capuche + cordons
    forme("torus", "codex.capuche", mat("codex.capuche_m", pal["capuche"], 0.85), (0, 0.04, 0.56), (1, 0.9, 1.5),
          rot=(0.35, 0, 0), parent=r["colonne"], coll=coll, R=0.13, rr=0.05, maj=10, min=5)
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
    bij = mat("clea.bijoux_m", pal["bijoux"], 0.25, metal=1.0)
    forme("torus", "clea.collier", bij, (0, -0.02, 0.555), (1, 0.75, 1), parent=r["colonne"], coll=coll, R=0.1, rr=0.008, maj=14)
    forme("ico", "clea.pendentif", mat("amethyste", "#b98cff", 0.1, emission="#9b6bff", force=1.5), (0, -0.13, 0.48), parent=r["colonne"], coll=coll, r=0.018, sub=1)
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
    yeux = mat(P("yeux"), "#000000", 0.3, emission=pal["yeux"], force=6)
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
    forme("ico", P("coeur"), mat(P("coeur_m"), "#000000", 0.2, emission="#ffcf5a", force=8), (0, -0.21, 0.3), (1, 0.4, 1), parent=r["colonne"], coll=coll, r=0.045, sub=1)
    r["cou"] = pivot(P("cou"), r["colonne"], (0, 0, 0.52), coll=coll)
    forme("cyl", P("nuque"), or_, (0, 0, 0.03), parent=r["cou"], coll=coll, r=0.05, h=0.08, v=8)
    r["tete"] = pivot(P("tete"), r["cou"], (0, 0, 0.06), coll=coll)
    forme("ico", P("crane"), blanc, (0, 0, 0.19), (1.2, 1.0, 0.95), parent=r["tete"], coll=coll, r=0.2, sub=2)
    forme("ico", P("visiere"), vis, (0, -0.1, 0.19), (1.15, 0.6, 0.72), parent=r["tete"], coll=coll, r=0.18, sub=2)
    for cote, sx in (("G", 1), ("D", -1)):
        r["oeil_" + cote] = forme("ico", P("oeil_" + cote), yeux, (0.075 * sx, -0.205, 0.21), (1, 0.35, 1.3), parent=r["tete"], coll=coll, r=0.032, sub=1)
        r["sourcil_" + cote] = forme("cube", P("sourcil_" + cote), yeux, (0.075 * sx, -0.2, 0.27), (0.05, 0.01, 0.01), parent=r["tete"], coll=coll)
        r["sourcil_" + cote]["rest"] = [0, 0, 0]
        forme("cyl", P("oreille_" + cote), or_, (0.235 * sx, 0, 0.19), rot=(0, math.pi / 2, 0), parent=r["tete"], coll=coll, r=0.06, h=0.05, v=8)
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
