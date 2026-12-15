"""Animation : respiration, clignements, lip-sync, regards et bibliothèque de gestes.

Chaque geste est une fonction geste(r, f0, f1, fps) où r = rig du personnage,
f0/f1 = images de début/fin de la réplique (ou de l'action).
Pour ajouter un geste : écrire une fonction ici et l'ajouter à GESTES.
"""
import math
import random
from outils3d import k, rot, _fcurves


def kv(obj, chemin, idx, frame, val):
    getattr(obj, chemin)[idx] = val
    obj.keyframe_insert(chemin, index=idx, frame=frame)


def valeur_a(obj, chemin, idx, frame):
    ad = obj.animation_data
    if ad and ad.action:
        for fc in _fcurves(ad.action, chemin):
            if fc.array_index == idx:
                return fc.evaluate(frame)
    return getattr(obj, chemin)[idx]


def tenir(obj, f0, f1, val):
    """Pose maintenue entre f0 et f1."""
    rot(obj, f0, val)
    rot(obj, f1, val)


# ------------------------------------------------------------ automatismes

def respiration(r, f_fin, phase=0.0, amp=0.012, periode=3.4, fps=24):
    c = r["colonne"]
    f = 1
    while f <= f_fin + fps:
        t = f / fps
        kv(c, "scale", 2, f, 1 + amp * math.sin(2 * math.pi * t / periode + phase))
        f += int(periode * fps / 4)


def clignements(r, f_fin, graine, fps=24):
    rnd = random.Random(graine)
    f = rnd.randint(10, 40)
    while f < f_fin:
        for c in ("G", "D"):
            o = r.get("oeil_" + c)
            if not o:
                continue
            base = valeur_a(o, "scale", 2, f)
            kv(o, "scale", 2, f - 1, base)
            kv(o, "scale", 2, f + 1, base * 0.1)
            kv(o, "scale", 2, f + 4, base)
        f += rnd.randint(int(1.8 * fps), int(4.2 * fps))


def lipsync(r, f0, env, ouverture=1.0):
    b = r["bouche"]
    base = b.scale[2]
    kv(b, "scale", 2, f0 - 1, base)
    for i, e in enumerate(env):
        if i % 2:  # une image sur deux : bouche plus lisible, moins tremblante
            continue
        kv(b, "scale", 2, f0 + i, base * (1 + 2.3 * e * ouverture))
    kv(b, "scale", 2, f0 + len(env) + 1, base)


def regard(r, frame, lacet, transition=6):
    cou = r["cou"]
    avant = valeur_a(cou, "rotation_euler", 2, frame)
    kv(cou, "rotation_euler", 2, frame, avant)
    kv(cou, "rotation_euler", 2, frame + transition, max(-1.0, min(1.0, lacet)))


# ------------------------------------------------------------ gestes

def montre_telephone(r, f0, f1, fps):
    e, c, t = r["epaule_D"], r["coude_D"], r["tete"]
    rot(e, f0 - 4)
    rot(c, f0 - 4)
    tenir(e, f0 + 6, f1 + 2, (-0.75, 0.25, 0.35))
    tenir(c, f0 + 6, f1 + 2, (-1.15, 0, 0.45))
    rot(e, f1 + 12)
    rot(c, f1 + 12)
    rot(t, f0 - 2)
    rot(t, f0 + 6, (0.3, 0, 0))           # regarde l'écran
    rot(t, f0 + (f1 - f0) // 2, (0.3, 0, 0))
    rot(t, f0 + (f1 - f0) // 2 + 6, (-0.08, 0, 0))  # relève la tête, tout content
    rot(t, f1 + 10)
    for s in ("sourcil_G", "sourcil_D"):
        z = r[s].location.z
        kv(r[s], "location", 2, f0 + (f1 - f0) // 2, z)
        kv(r[s], "location", 2, f0 + (f1 - f0) // 2 + 4, z + 0.012)
        kv(r[s], "location", 2, f1 + 10, z + 0.012)
        kv(r[s], "location", 2, f1 + 18, z)


def carnet_methodique(r, f0, f1, fps):
    c, t = r["coude_D"], r["tete"]
    rot(c, f0 - 2)
    f = f0 + 4
    while f < f1 - 6:  # tapote le carnet avec le stylo, à chaque idée
        rot(c, f, (-1.35, 0, -0.35))
        rot(c, f + 4, (-1.05, 0, -0.3))
        f += 11
    rot(c, f1 + 6)
    rot(t, f0 - 2)
    rot(t, f0 + 8, (0.12, 0, 0.0))
    rot(t, (f0 + f1) // 2, (-0.05, 0.1, 0))
    rot(t, f1 - 4, (0.15, 0, 0))   # petit hochement final : "voilà."
    rot(t, f1 + 6)
    s = r["sourcil_G"]
    z = s.location.z
    kv(s, "location", 2, f0, z)
    kv(s, "location", 2, f0 + 5, z + 0.016)
    kv(s, "location", 2, f1 + 4, z + 0.016)
    kv(s, "location", 2, f1 + 12, z)


def euphorie(r, f0, f1, fps):
    rac, b = r["racine"], r["bassin"]
    z0 = b.location.z
    kv(b, "location", 2, f0 - 6, z0)
    kv(b, "location", 2, f0 - 1, z0 - 0.07)   # prend son élan
    kv(b, "location", 2, f0 + 3, z0)
    zr = rac.location.z
    for i, (ft, h) in enumerate(((f0, 0.0), (f0 + 7, 0.22), (f0 + 13, 0.0), (f0 + 19, 0.12), (f0 + 24, 0.0),
                                 (f1 - 8, 0.0), (f1 - 3, 0.08), (f1 + 2, 0.0))):
        kv(rac, "location", 2, ft, zr + h)
    for cote, s in (("G", -1), ("D", 1)):
        e, c = r["epaule_" + cote], r["coude_" + cote]
        rot(e, f0 - 2)
        rot(c, f0 - 2)
        f = f0 + 5
        n = 0
        while f < f1:
            rot(e, f, (-0.2, s * (2.55 + 0.25 * (n % 2)), 0))
            rot(c, f, (-0.3 - 0.4 * (n % 2), 0, 0))
            f += 6
            n += 1
        rot(e, f1 + 10)
        rot(c, f1 + 10)
    t = r["tete"]
    rot(t, f0)
    rot(t, f0 + 6, (-0.22, 0, 0))
    rot(t, f1, (-0.18, 0, 0.1))
    rot(t, f1 + 10)
    for cote in ("G", "D"):  # grands yeux émerveillés
        o = r["oeil_" + cote]
        for i in range(3):
            kv(o, "scale", i, f0 - 2, o.scale[i])
            kv(o, "scale", i, f0 + 4, o.scale[i] * (1.25 if i != 1 else 1))
            kv(o, "scale", i, f1 + 8, o.scale[i] * (1.25 if i != 1 else 1))
            kv(o, "scale", i, f1 + 16, o.scale[i])


def leve_yeux(r, f0, f1, fps):
    t = r["tete"]
    rot(t, f0)
    rot(t, f0 + 6, (-0.2, 0, 0))
    rot(t, f1, (-0.2, 0, 0))
    for cote in ("G", "D"):
        o = r["oeil_" + cote]
        kv(o, "scale", 0, f0, o.scale[0])
        kv(o, "scale", 0, f0 + 4, o.scale[0] * 1.35)
        kv(o, "scale", 0, f1, o.scale[0] * 1.35)


def baisse_tete_lente(r, f0, f1, fps):
    t, col = r["tete"], r["colonne"]
    d = f1 - f0
    rot(t, f0, (-0.2, 0, 0))
    rot(t, f0 + int(d * 0.55), (0.6, 0, 0))   # lentement...
    rot(t, f1 + fps, (0.62, 0, 0))
    rot(col, f0)
    rot(col, f0 + int(d * 0.6), (0.36, 0, 0))
    rot(col, f1 + fps, (0.37, 0, 0))
    for cote, s in (("G", 1), ("D", -1)):
        rot(r["epaule_" + cote], f0)
        rot(r["epaule_" + cote], f0 + int(d * 0.6), (-0.3, -0.05 * s, 0))
        sc = r["sourcil_" + cote]
        rot(sc, f0, (0, 0, 0))
        rot(sc, f0 + int(d * 0.3), (0, 0.4 * s, 0))   # sourcils tristes
        rot(sc, f1 + fps, (0, 0.4 * s, 0))
        o = r["oeil_" + cote]
        kv(o, "scale", 0, f0 + int(d * 0.2), o.scale[0])
        kv(o, "scale", 2, f0 + int(d * 0.2), o.scale[2])
        kv(o, "scale", 2, f0 + int(d * 0.6), o.scale[2] * 0.55)  # paupières lourdes
        kv(o, "scale", 2, f1 + fps, o.scale[2] * 0.55)


def sourire_calme(r, f0, f1, fps):
    t, b = r["tete"], r["bouche"]
    rot(t, f0)
    rot(t, f0 + 10, (0.08, 0.16, 0))
    rot(t, f1 + fps, (0.08, 0.16, 0))
    kv(b, "scale", 0, f0, b.scale[0])
    kv(b, "scale", 0, f0 + 8, b.scale[0] * 1.45)
    kv(b, "scale", 0, f1 + fps, b.scale[0] * 1.45)
    for cote in ("G", "D"):
        o = r["oeil_" + cote]
        kv(o, "scale", 2, f0 + 2, o.scale[2])
        kv(o, "scale", 2, f0 + 10, o.scale[2] * 0.6)
        kv(o, "scale", 2, f1 + fps, o.scale[2] * 0.6)


def gorgee_cafe(r, f0, f1, fps):
    e, c, t = r["epaule_G"], r["coude_G"], r["tete"]
    rot(e, f0)
    rot(c, f0)
    rot(e, f0 + 8, (-0.55, -0.35, -0.2))
    rot(c, f0 + 8, (-2.05, 0, -0.5))
    rot(t, f0 + 2)
    rot(t, f0 + 10, (-0.25, 0, 0))
    rot(e, f1)
    rot(c, f1)
    rot(t, f1 + 4)


def acquiesce(r, f0, f1, fps):
    t = r["tete"]
    rot(t, f0)
    for i in range(2):
        rot(t, f0 + 5 + i * 10, (0.18, 0, 0))
        rot(t, f0 + 10 + i * 10)


GESTES = dict(montre_telephone=montre_telephone, carnet_methodique=carnet_methodique, euphorie=euphorie,
              leve_yeux=leve_yeux, baisse_tete_lente=baisse_tete_lente, sourire_calme=sourire_calme,
              gorgee_cafe=gorgee_cafe, acquiesce=acquiesce)


# ------------------------------------------------------------ quota de Codex

def quota(r, cles, fps):
    """cles = [(frame, pourcentage), ...] ; la barre glisse, le texte suit, rouge sous 20 %."""
    import math as _m
    from outils3d import texte, mat
    niv = r["jauge_niveau"]
    bord = mat("holo_txt", "#000000", 0.3, emission="#ffffff", force=6)
    textes = {}
    for f, p in cles:
        kv(niv, "scale", 0, f, max(0.001, p / 100))
    # valeurs intermédiaires affichées pendant la chute
    affich = []
    for (fa, pa), (fb, pb) in zip(cles, cles[1:]):
        n = max(1, (fb - fa) // 3)
        for i in range(n):
            affich.append((fa + i * 3, round(pa + (pb - pa) * i / n)))
    affich.append(cles[-1])
    for p in sorted({p for _, p in affich}):
        o = texte(f"codex.jauge_pct_{p}", f"{p} %", bord, 0.05, (0.0, -0.009, -0.065), (_m.pi / 2, 0, 0), parent=r["jauge"])
        textes[p] = o
        o.hide_render = True
        o.keyframe_insert("hide_render", frame=0)
    courant = None
    for f, p in affich:
        if courant is not None and courant != p:
            textes[courant].hide_render = True
            textes[courant].keyframe_insert("hide_render", frame=f)
        textes[p].hide_render = False
        textes[p].keyframe_insert("hide_render", frame=f)
        courant = p
    if "zzz" in r:  # petits "zzz" quand la batterie est vide
        z = r["zzz"]
        z.hide_render = True
        z.keyframe_insert("hide_render", frame=0)
        fz = cles[-1][0] + fps // 2
        z.hide_render = False
        z.keyframe_insert("hide_render", frame=fz)
        kv(z, "location", 2, fz, z.location.z)
        kv(z, "location", 2, fz + 3 * fps, z.location.z + 0.15)
    # bascule ambre -> rouge et clignotement
    seuil = next((f for f, p in affich if p <= 20), None)
    a, rg = r["barre_ambre"], r["barre_rouge"]
    rg.hide_render = True
    rg.keyframe_insert("hide_render", frame=0)
    if seuil:
        a.hide_render = False
        a.keyframe_insert("hide_render", frame=seuil - 1)
        a.hide_render = True
        a.keyframe_insert("hide_render", frame=seuil)
        f = seuil
        while f < cles[-1][0] + 4 * fps:
            for etat, df in ((False, 0), (True, 8)):
                rg.hide_render = etat
                rg.keyframe_insert("hide_render", frame=f + df)
            f += 12
