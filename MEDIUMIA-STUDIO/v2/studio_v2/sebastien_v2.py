"""Sébastien — V2 (direction artistique : reference/illustration_reference.png).

Personnage construit en volumes organiques puis facetté. Pose assise (canapé), téléphone
dans la main gauche levée, mug </> dans la main droite, grand sourire.
Repère : il regarde vers -Y ; G = côté +X (à droite de l'image).
"""
import math
import random
from mathutils import Vector, Euler
import bpy
from organique import Volume, mat, prim, poly, surface, orienter

C = dict(  # couleurs relevées sur la référence
    peau="#e9b08a", peau_ombre="#c98a6a", barbe="#3d2316", barbe_clair="#8a5a3a", cheveux="#4a2e1d",
    meche="#cdb999", sourcil="#4a2c1c", blanc_oeil="#f7f3ee", iris="#3a78c2", pupille="#0d0d14",
    bouche="#3a0f12", dents="#fbf7f0", langue="#c8505a", pull="#2a24a6", pull_cote="#211c86",
    chemise="#f4f0ea", pantalon="#171329", basket="#ecebef", semelle="#bdb8c8",
    tasse="#f4f1ec", cafe="#3a2115", tel="#17151f",
)

# Squelette de pose (assis). Modifier ces points suffit à changer la pose générale.
P = dict(
    bassin=(0, 0.06, 0.62), ventre=(0, 0.03, 0.8), poitrine=(0, 0.04, 0.99), cou=(0, 0.05, 1.16),
    tete=(0, 0.0, 1.37),
    epaule_G=(0.2, 0.05, 1.09), coude_G=(0.31, -0.05, 0.88), poignet_G=(0.26, -0.21, 1.07),
    epaule_D=(-0.2, 0.05, 1.09), coude_D=(-0.3, -0.03, 0.86), poignet_D=(-0.2, -0.21, 0.76),
    hanche_G=(0.1, 0.03, 0.6), genou_G=(0.19, -0.42, 0.6), cheville_G=(0.23, -0.47, 0.11),
    hanche_D=(-0.1, 0.03, 0.6), genou_D=(-0.17, -0.43, 0.62), cheville_D=(-0.21, -0.5, 0.11),
)


ECHELLE_TETE = 1.32


def V(*a):
    return Vector(a if len(a) == 3 else a[0])


def construire(coll=None, graine=7):
    rnd = random.Random(graine)
    M = {k: mat("seb2_" + k, v, 0.6) for k, v in C.items()}
    M["peau"] = mat("seb2_peau_sss", C["peau"], 0.55, sss=0.08)
    M["pull"] = mat("seb2_pull_tissu", C["pull"], 0.8, sheen=0.25)
    M["pull_cote"] = mat("seb2_pull_cote_t", C["pull_cote"], 0.9, sheen=0.5)
    M["pantalon"] = mat("seb2_pantalon_t", C["pantalon"], 0.85, sheen=0.3)
    M["blanc_oeil"] = mat("seb2_oeil", C["blanc_oeil"], 0.25)
    M["iris"] = mat("seb2_iris", C["iris"], 0.2, emission=C["iris"], force=0.4)
    M["reflet"] = mat("seb2_reflet", "#ffffff", 0.1, emission="#ffffff", force=6)
    M["ecran"] = mat("seb2_ecran", "#0c0a18", 0.2, emission="#8f7dff", force=3)
    O = {}

    # ---------------- tête
    t = V(P["tete"])
    h = Volume("seb2_tete", 0.007)
    h.ellipsoide(t + V(0, 0.012, 0.025), (0.118, 0.125, 0.135))
    for s in (1, -1):
        h.boule(t + V(0.068 * s, -0.072, -0.035), 0.05)            # pommettes
        h.ellipsoide(t + V(0.121 * s, 0.012, -0.005), (0.022, 0.034, 0.046))  # oreilles
    h.ellipsoide(t + V(0, -0.03, -0.085), (0.092, 0.088, 0.07))    # mâchoire
    h.boule(t + V(0, -0.082, -0.125), 0.04)                          # menton
    h.ellipsoide(t + V(0, -0.098, 0.04), (0.088, 0.03, 0.022))      # arcade
    h.capsule(t + V(0, -0.118, 0.01), t + V(0, -0.142, -0.038), 0.017)  # arête du nez
    h.boule(t + V(0, -0.145, -0.042), 0.024)                         # bout du nez
    for s in (1, -1):
        h.boule(t + V(0.017 * s, -0.135, -0.048), 0.013)            # ailes du nez
    h.capsule(V(P["cou"]) + V(0, -0.005, -0.03), t + V(0, 0.01, -0.1), 0.052)  # cou
    O["tete"] = tete = h.construire(M["peau"], 0.06, coll)

    # ---------------- yeux (posés sur la surface par lancer de rayon)
    regard = V(0.18, -1, 0.3).normalized()  # regarde un peu vers le haut et vers son téléphone
    for s, cote in ((1, "G"), (-1, "D")):
        p, n = surface(tete, t + V(0.046 * s, -0.5, 0.005))
        c = p + n * -0.006
        bl = prim("uv", f"seb2_oeil_{cote}", M["blanc_oeil"], c, (0.03, 0.018, 0.022), coll=coll, seg=12, rings=8)
        ir = prim("cyl", f"seb2_iris_{cote}", M["iris"], c + regard * 0.0172, coll=coll, v=10, r=0.0155, h=0.003)
        orienter(ir, regard)
        pu = prim("cyl", f"seb2_pupille_{cote}", M["pupille"], c + regard * 0.019, coll=coll, v=8, r=0.0075, h=0.002)
        orienter(pu, regard)
        prim("ico", f"seb2_reflet_{cote}", M["reflet"], c + regard * 0.0205 + V(0.006, 0, 0.007), coll=coll, r=0.0035, sub=1)
        # paupière supérieure (sourire = yeux légèrement plissés) + trait de cils
        pl = prim("uv", f"seb2_paupiere_{cote}", M["peau"], c + V(0, 0.0, 0.026), (0.033, 0.02, 0.011),
                  rot=(0.25, 0, 0.12 * s), coll=coll, seg=10, rings=6)
        cil = Volume(f"seb2_cils_{cote}", 0.003)
        cil.capsule(c + V(-0.03 * s, -0.01, 0.014), c + V(0.003 * s, -0.018, 0.024), 0.0035)
        cil.capsule(c + V(0.003 * s, -0.018, 0.024), c + V(0.031 * s, -0.01, 0.017), 0.0032)
        cil.construire(M["sourcil"], 0.3, coll)
        # joue qui remonte et plisse le bas de l'œil (vrai sourire)
        prim("uv", f"seb2_plisse_{cote}", M["peau"], c + V(0.003 * s, -0.003, -0.025), (0.034, 0.02, 0.012),
             rot=(-0.35, 0, -0.12 * s), coll=coll, seg=10, rings=6)
        # joue remontée sous l'œil (sourire)
        # sourcils épais, relevés (enthousiasme)
        sv = Volume(f"seb2_sourcil_{cote}", 0.004)
        pts = []
        for x, z, r in ((0.018, 0.064, 0.009), (0.052, 0.074, 0.0105), (0.088, 0.06, 0.0075)):
            q, nn = surface(tete, t + V(x * s, -0.5, z))
            pts.append((q + nn * 0.006, r))
        for (a, ra), (b, rb) in zip(pts, pts[1:]):
            for i in range(6):
                f = i / 5
                sv.boule(a.lerp(b, f), ra + (rb - ra) * f)
        sv.construire(M["sourcil"], 0.25, coll, jitter=0.0015)

    # ---------------- bouche : grand sourire ouvert
    pb, nb = surface(tete, t + V(0, -0.5, -0.082))
    cb = pb + nb * 0.006
    cav = Volume("seb2_bouche", 0.003)
    for i in range(11):  # « D » : bord haut presque droit, bas arrondi, coins relevés
        u = (i - 5) / 5
        cav.boule(cb + V(0.066 * u, 0.016 * u * u, 0.008 + 0.022 * u * u), 0.01)
        cav.boule(cb + V(0.054 * u, 0.01 * u * u, -0.02 * (1 - u * u) + 0.016 * u * u), 0.013)
    cav.construire(mat("seb2_bouche_rouge", "#5a1218", 0.5), 0.3, coll)
    dents = Volume("seb2_dents", 0.003)  # rangée de dents continue, en arc
    for i in range(13):
        u = (i - 6) / 6
        dents.boule(cb + V(0.05 * u, -0.006 + 0.016 * u * u, 0.003 + 0.02 * u * u), 0.007)
    dents.construire(M["dents"], 0.3, coll)
    prim("uv", "seb2_langue", mat("seb2_langue_m", "#d8424e", 0.4), cb + V(0, -0.012, -0.014), (0.032, 0.014, 0.008),
         coll=coll, seg=10, rings=6)

    # ---------------- barbe : couronne de volumes le long de la mâchoire, trou pour la bouche
    b = Volume("seb2_barbe", 0.007)
    for a_deg in range(-84, 85, 12):
        a = math.radians(a_deg)
        dirh = V(math.sin(a), -math.cos(a), 0)
        zmax = -0.065 if abs(a_deg) < 40 else (-0.045 if abs(a_deg) < 70 else 0.0)
        z = 0.03 if abs(a_deg) > 80 else zmax
        while z > -0.15:
            q, nn = surface(tete, t + dirh * 0.5 + V(0, 0, z), -dirh)
            if q is not None:
                b.boule(q + nn * 0.006, 0.021 if abs(a_deg) < 60 else 0.018)
            z -= 0.03
    b.ellipsoide(t + V(0, -0.07, -0.15), (0.065, 0.045, 0.035))     # barbe fournie sous le menton
    for s in (1, -1):                                                 # moustache
        b.capsule(cb + V(0.004 * s, -0.008, 0.04), cb + V(0.07 * s, 0.004, 0.036), 0.011)
    b.ellipsoide(cb + V(0, -0.03, 0.002), (0.082, 0.06, 0.04), negatif=True)  # ouverture de la bouche
    b.ellipsoide(t + V(0, -0.135, -0.035), (0.045, 0.05, 0.035), negatif=True)      # dégage le nez
    O["barbe"] = b.construire(mat("seb2_barbe_m", C["barbe"], 0.95, sheen=0.15), 0.09, coll, jitter=0.0025, graine=3,
                              teintes=[mat("seb2_barbe_c", "#6e4630", 0.95), mat("seb2_barbe_f", "#2e1a10", 0.95)], proba=0.4)

    # ---------------- cheveux : calotte + épis + mèche claire
    cv = Volume("seb2_calotte", 0.008)
    cv.ellipsoide(t + V(0, 0.02, 0.07), (0.128, 0.135, 0.125))
    cv.ellipsoide(t + V(0, 0.06, 0.0), (0.118, 0.1, 0.11))
    cv.ellipsoide(t + V(0, -0.11, 0.0), (0.2, 0.06, 0.07), negatif=True)  # dégage le front
    tons = [mat("seb2_cheveux_c", "#6e4a32", 0.85), mat("seb2_cheveux_f", "#33200f", 0.85)]
    calotte = cv.construire(mat("seb2_cheveux_m", C["cheveux"], 0.85, sheen=0.1), 0.1, coll, jitter=0.007, teintes=tons, proba=0.45)
    m_ch, m_me = mat("seb2_cheveux_m", C["cheveux"]), mat("seb2_meche_m", C["meche"], 0.7, sheen=0.3)
    epis = Volume("seb2_epis_tmp", 0.01)  # (non utilisé : les épis sont des pyramides nettes)
    bpy.data.metaballs.remove(epis.mb)
    n_epis = 0
    for i in range(260):
        az = rnd.uniform(-math.pi, math.pi)
        el = rnd.uniform(0.55, 1.5)
        d = V(math.cos(el) * math.sin(az), -math.cos(el) * math.cos(az), math.sin(el))
        q, nn = surface(calotte, t + V(0, 0.03, 0.05) + d * 0.5, -d)
        if q is None or q.z < t.z + 0.03 or (q.y < t.y - 0.07 and q.z < t.z + 0.1) or n_epis >= 70:
            continue
        devant = q.y < t.y - 0.02
        axe = (nn * 0.45 + (V(0, -0.05, 1) if devant else V(0, 0.7, 0.6)) + V(rnd.uniform(-0.2, 0.2), 0, 0)).normalized()
        long = rnd.uniform(0.045, 0.07) if devant else rnd.uniform(0.03, 0.05)
        meche = False
        o = prim("cone", f"seb2_epi_{i}", m_me if meche else rnd.choice([m_ch] * 2 + tons), q + axe * (long / 2 - 0.014), coll=coll,
                 v=3, r1=rnd.uniform(0.05, 0.07), h=long)
        o.scale = (1, 0.45, 1)  # mèche aplatie
        orienter(o, axe)
        o.rotation_quaternion = o.rotation_quaternion @ Euler((0, 0, rnd.uniform(0, 3.14))).to_quaternion()
        o.rotation_mode = "XYZ"
        n_epis += 1

    # tête plus grande (proportions « série animée » de la référence)
    pivot_tete = bpy.data.objects.new("seb2_pivot_tete", None)
    (coll or bpy.context.scene.collection).objects.link(pivot_tete)
    pivot_tete.location = V(P["cou"]) + V(0, 0, 0.02)
    bpy.context.view_layer.update()
    for o in list((coll or bpy.context.scene.collection).objects):
        if o is not pivot_tete and o.parent is None and o.name.startswith("seb2_") and o.type in ("MESH", "FONT"):
            o.parent = pivot_tete
            o.matrix_parent_inverse = pivot_tete.matrix_world.inverted()
    pivot_tete.scale = (ECHELLE_TETE,) * 3
    pivot_tete.rotation_euler = (-0.08, 0.05, 0.06)  # tête légèrement inclinée, enjouée
    O["pivot_tete"] = pivot_tete

    # la mèche claire : grande vague qui part du front et balaie vers l'arrière
    mv = Volume("seb2_meche_vague", 0.005)
    p0, _ = surface(calotte, t + V(-0.035, -0.5, 0.15))
    if p0 is not None:
        for i in range(16):
            f = i / 15
            mv.ellipsoide(p0 + V(0.09 * f - 0.015, 0.13 * f, 0.05 * math.sin(f * 2.6) + 0.025), (0.034 * (1 - 0.45 * f), 0.026, 0.018), rot=(0.3, 0, -0.5))
        mv.construire(m_me, 0.12, coll, jitter=0.002)

    # ---------------- pull indigo
    pu = Volume("seb2_pull", 0.012)
    pu.ellipsoide(V(P["poitrine"]), (0.17, 0.12, 0.16), rot=(-0.12, 0, 0))
    pu.ellipsoide(V(P["ventre"]), (0.16, 0.125, 0.12))
    pu.ellipsoide(V(P["bassin"]) + V(0, 0, 0.03), (0.16, 0.12, 0.08))
    for s, c in ((1, "G"), (-1, "D")):
        pu.boule(V(P["epaule_" + c]), 0.068)
        pu.chaine([P["epaule_" + c], P["coude_" + c], V(P["poignet_" + c]).lerp(V(P["coude_" + c]), 0.12)],
                  [0.06, 0.054, 0.048], pas=0.025)
    O["pull"] = pu.construire(M["pull"], 0.05, coll, jitter=0.003, graine=5)
    col = prim("torus", "seb2_col_pull", M["pull_cote"], V(P["cou"]) + V(0, -0.005, 0.0), rot=(-0.35, 0, 0),
               coll=coll, R=0.068, rr=0.022, maj=12, min=5)
    # col de chemise blanc (deux pointes)
    for s in (1, -1):
        a = V(P["cou"]) + V(0.012 * s, -0.07, 0.02)
        poly(f"seb2_col_chemise_{s}", [a, a + V(0.06 * s, 0.01, 0.0), a + V(0.025 * s, -0.012, -0.065)],
             [(0, 1, 2)], M["chemise"], coll)
    poly("seb2_col_v", [V(P["cou"]) + V(-0.035, -0.06, 0.012), V(P["cou"]) + V(0.035, -0.06, 0.012),
                        V(P["cou"]) + V(0, -0.075, -0.035)], [(0, 1, 2)], M["chemise"], coll)
    # poignets de chemise blancs
    for c in ("G", "D"):
        w, e = V(P["poignet_" + c]), V(P["coude_" + c])
        d = (w - e).normalized()
        o = prim("cyl", f"seb2_poignet_{c}", M["chemise"], w - d * 0.012, coll=coll, v=9, r=0.044, h=0.035)
        orienter(o, d)

    # ---------------- jambes, baskets
    pa = Volume("seb2_pantalon", 0.013)
    pa.boule(V(P["bassin"]) + V(0, 0, -0.04), 0.12)
    for c in ("G", "D"):
        pa.chaine([P["hanche_" + c], P["genou_" + c], P["cheville_" + c]], [0.08, 0.064, 0.052], pas=0.03)
    O["pantalon"] = pa.construire(M["pantalon"], 0.04, coll, jitter=0.002)
    for c in ("G", "D"):
        k = V(P["cheville_" + c])
        bs = Volume(f"seb2_basket_{c}", 0.008)
        bs.ellipsoide(k + V(0, -0.07, -0.05), (0.055, 0.115, 0.045))
        bs.boule(k + V(0, -0.01, -0.03), 0.055)
        bs.construire(M["basket"], 0.1, coll)
        prim("cube", f"seb2_semelle_{c}", M["semelle"], k + V(0, -0.065, -0.093), (0.115, 0.25, 0.022), coll=coll)

    # ---------------- mains + accessoires
    # main gauche levée : téléphone
    wg = V(P["poignet_G"])
    tel_c = wg + V(-0.005, -0.045, 0.085)
    vers_visage = (t - tel_c).normalized()
    tel = prim("cube", "seb2_telephone", M["tel"], tel_c, (0.074, 0.009, 0.155), coll=coll)
    tel.rotation_euler = Euler((0.25, 0, -0.55))
    ecran = prim("cube", "seb2_ecran", M["ecran"], (0, 0.55, 0), (0.92, 0.2, 0.95), coll=coll, parent=tel)
    O["telephone"] = tel
    mg = Volume("seb2_main_G", 0.004)
    mg.ellipsoide(tel_c + V(0.03, 0.012, -0.045), (0.03, 0.022, 0.04), rot=(0.2, 0.3, -0.55))
    for i in range(4):  # doigts qui enveloppent l'arrière du téléphone
        z = -0.06 + i * 0.022
        mg.capsule(tel_c + V(0.045, 0.005, z), tel_c + V(0.03, -0.022, z + 0.004), 0.0105)
        mg.capsule(tel_c + V(0.03, -0.022, z + 0.004), tel_c + V(0.005, -0.03, z + 0.006), 0.0095)
    mg.capsule(tel_c + V(0.02, 0.02, -0.05), tel_c + V(-0.015, 0.025, -0.02), 0.011)  # pouce devant
    mg.capsule(wg + V(0, 0, -0.01), tel_c + V(0.03, 0.012, -0.06), 0.03)
    mg.construire(M["peau"], 0.15, coll)
    # main droite basse : mug </> avec vapeur
    wd = V(P["poignet_D"])
    mug_c = wd + V(0.04, -0.07, 0.03)
    mug = prim("cyl", "seb2_mug", mat("seb2_mug_m", C["tasse"], 0.3), mug_c, coll=coll, v=14, r=0.047, h=0.1)
    prim("cyl", "seb2_cafe", mat("seb2_cafe_m", C["cafe"], 0.15), mug_c + V(0, 0, 0.045), coll=coll, v=14, r=0.042, h=0.012)
    prim("torus", "seb2_anse", mat("seb2_mug_m", C["tasse"]), mug_c + V(-0.052, 0, 0), rot=(math.pi / 2, 0, 0), coll=coll,
         R=0.026, rr=0.008, maj=10, min=4)
    cu = bpy.data.curves.new("seb2_logo_mug", "FONT")
    cu.body, cu.size, cu.align_x, cu.align_y, cu.extrude = "</>", 0.036, "CENTER", "CENTER", 0.001
    lg = bpy.data.objects.new("seb2_logo_mug", cu)
    lg.data.materials.append(mat("seb2_logo", "#2a2440", 0.5))
    (coll or bpy.context.scene.collection).objects.link(lg)
    lg.location = mug_c + V(0.006, -0.047, 0.004)
    lg.rotation_euler = (math.pi / 2, 0, 0.12)
    vap = mat("seb2_vapeur", "#ffffff", 0.5, emission="#ffe9d6", force=0.6)
    va = Volume("seb2_vapeur", 0.004)  # volute de vapeur
    for i in range(40):
        f = i / 39
        va.boule(mug_c + V(0.022 * math.sin(f * 7), 0.01 * math.cos(f * 5), 0.07 + 0.15 * f), 0.008 * (1 - 0.65 * f))
    va.construire(vap, 0.2, coll)
    md = Volume("seb2_main_D", 0.004)
    md.ellipsoide(mug_c + V(-0.058, 0.0, 0.0), (0.022, 0.034, 0.042))
    for i in range(4):  # doigts autour de l'anse / du mug
        z = 0.025 - i * 0.02
        md.capsule(mug_c + V(-0.06, -0.02, z), mug_c + V(-0.035, -0.048, z), 0.0105)
        md.capsule(mug_c + V(-0.035, -0.048, z), mug_c + V(-0.008, -0.055, z), 0.0095)
    md.capsule(mug_c + V(-0.06, 0.02, 0.02), mug_c + V(-0.03, 0.045, 0.035), 0.011)
    md.capsule(wd + V(0, 0, 0.0), mug_c + V(-0.06, 0.0, -0.005), 0.03)
    md.construire(M["peau"], 0.15, coll)
    # lumière de l'écran sur le visage
    d = bpy.data.lights.new("seb2_lueur_ecran", "POINT")
    d.energy, d.color, d.shadow_soft_size = 1.2, (0.6, 0.55, 1.0), 0.03
    lo = bpy.data.objects.new("seb2_lueur_ecran", d)
    (coll or bpy.context.scene.collection).objects.link(lo)
    lo.location = tel_c + vers_visage * 0.05
    print(f"Sébastien V2 : {n_epis} épis, {sum(len(o.data.polygons) for o in (coll.objects if coll else []) if o.type == 'MESH')} faces")
    return O
