"""V2 : modélisation organique low poly.

Méthode : volumes « mous » (metaballs : boules, ellipsoïdes, capsules) fusionnés en douceur,
convertis en maillage, puis simplifiés (Decimate) pour obtenir de grandes facettes.
On obtient ainsi des silhouettes organiques mais un rendu polygonal, comme dans l'illustration de référence.
"""
import math
import random
import bmesh
import bpy
from mathutils import Vector, Quaternion

K = 1 / 0.575  # rayon metaball -> rayon de surface (seuil 0,6, raideur 2)
_MATS = {}


def srgb(h):
    h = h.lstrip("#")
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    return tuple(((x + 0.055) / 1.055) ** 2.4 if x > 0.04045 else x / 12.92 for x in c) + (1.0,)


def mat(nom, couleur, rugosite=0.6, metal=0.0, emission=None, force=0.0, sheen=0.0, sss=0.0, specular=0.5):
    if nom in _MATS:
        return _MATS[nom]
    m = bpy.data.materials.new(nom)
    m.use_nodes = True
    b = m.node_tree.nodes["Principled BSDF"]
    b.inputs["Base Color"].default_value = srgb(couleur)
    b.inputs["Roughness"].default_value = rugosite
    b.inputs["Metallic"].default_value = metal
    if "Specular IOR Level" in b.inputs:
        b.inputs["Specular IOR Level"].default_value = specular
    if sheen and "Sheen Weight" in b.inputs:  # tissus : léger velours
        b.inputs["Sheen Weight"].default_value = sheen
    if sss and "Subsurface Weight" in b.inputs:  # peau : légère diffusion
        b.inputs["Subsurface Weight"].default_value = sss
        b.inputs["Subsurface Radius"].default_value = (0.02, 0.008, 0.005)
    if emission:
        b.inputs["Emission Color"].default_value = srgb(emission)
        b.inputs["Emission Strength"].default_value = force
    m.diffuse_color = srgb(couleur)
    _MATS[nom] = m
    return m


class Volume:
    """Accumulateur de formes molles ; construire() -> objet maillage low poly."""

    def __init__(self, nom, resolution=0.012):
        self.nom = nom
        self.mb = bpy.data.metaballs.new(nom + "_mb")
        self.mb.resolution = self.mb.render_resolution = resolution
        self.mb.threshold = 0.6

    def boule(self, c, r, negatif=False, raideur=2.0):
        e = self.mb.elements.new(type="BALL")
        e.co, e.radius, e.use_negative, e.stiffness = c, r * K, negatif, raideur
        return e

    def ellipsoide(self, c, demi_axes, rot=(0, 0, 0), negatif=False, raideur=2.0):
        e = self.mb.elements.new(type="ELLIPSOID")
        e.co = c
        e.radius = K
        e.size_x, e.size_y, e.size_z = demi_axes
        from mathutils import Euler
        e.rotation = Euler(rot).to_quaternion()
        e.use_negative, e.stiffness = negatif, raideur
        return e

    def capsule(self, a, b, r, raideur=2.0, negatif=False):
        a, b = Vector(a), Vector(b)
        d = b - a
        e = self.mb.elements.new(type="CAPSULE")
        e.co = (a + b) / 2
        e.radius = r * K
        e.size_x = d.length / 2
        e.rotation = Vector((1, 0, 0)).rotation_difference(d.normalized()) if d.length > 1e-6 else Quaternion()
        e.stiffness, e.use_negative = raideur, negatif
        return e

    def chaine(self, points, rayons, pas=0.035):
        """Membre effilé : suite de boules le long d'une polyligne, rayon interpolé."""
        for (a, ra), (b, rb) in zip(zip(points, rayons), zip(points[1:], rayons[1:])):
            a, b = Vector(a), Vector(b)
            n = max(1, int((b - a).length / pas))
            for i in range(n + 1):
                t = i / n
                self.boule(a.lerp(b, t), ra + (rb - ra) * t)

    def construire(self, materiau, ratio=0.12, coll=None, jitter=0.0, graine=1, lisse=False, teintes=None, proba=0.35):
        o = bpy.data.objects.new(self.nom + "_tmp", self.mb)
        bpy.context.scene.collection.objects.link(o)
        dg = bpy.context.evaluated_depsgraph_get()
        me = bpy.data.meshes.new_from_object(o.evaluated_get(dg))
        bpy.data.objects.remove(o)
        bpy.data.metaballs.remove(self.mb)
        me.name = self.nom
        res = bpy.data.objects.new(self.nom, me)
        (coll or bpy.context.scene.collection).objects.link(res)
        if ratio < 1:
            d = res.modifiers.new("decimate", "DECIMATE")
            d.ratio = ratio
            d.use_collapse_triangulate = False
            dg = bpy.context.evaluated_depsgraph_get()
            me2 = bpy.data.meshes.new_from_object(res.evaluated_get(dg))
            res.modifiers.clear()
            old = res.data
            res.data = me2
            bpy.data.meshes.remove(old)
            me2.name = self.nom
        if jitter:
            rnd = random.Random(graine)
            bm = bmesh.new()
            bm.from_mesh(res.data)
            bm.normal_update()
            for v in bm.verts:
                v.co += v.normal * rnd.uniform(-jitter, jitter)
            bm.to_mesh(res.data)
            bm.free()
        for p in res.data.polygons:
            p.use_smooth = lisse
        res.data.materials.append(materiau)
        if teintes:  # facettes de plusieurs tons (cheveux, barbe) : look « taillé »
            for m in teintes:
                res.data.materials.append(m)
            rnd = random.Random(graine + 99)
            for p in res.data.polygons:
                r = rnd.random()
                p.material_index = 0 if r > proba else 1 + int(r / proba * len(teintes)) % len(teintes)
        return res


def poly(nom, verts, faces, materiau, coll=None, loc=(0, 0, 0)):
    me = bpy.data.meshes.new(nom)
    me.from_pydata([tuple(v) for v in verts], [], faces)
    me.update()
    o = bpy.data.objects.new(nom, me)
    (coll or bpy.context.scene.collection).objects.link(o)
    o.location = loc
    me.materials.append(materiau)
    return o


def prim(type_, nom, materiau, loc=(0, 0, 0), echelle=(1, 1, 1), rot=(0, 0, 0), coll=None, parent=None, lisse=False, **kw):
    ops = bpy.ops.mesh
    if type_ == "ico":
        ops.primitive_ico_sphere_add(subdivisions=kw.get("sub", 2), radius=kw.get("r", 1))
    elif type_ == "uv":
        ops.primitive_uv_sphere_add(segments=kw.get("seg", 12), ring_count=kw.get("rings", 8), radius=kw.get("r", 1))
    elif type_ == "cyl":
        ops.primitive_cylinder_add(vertices=kw.get("v", 8), radius=kw.get("r", 1), depth=kw.get("h", 1))
    elif type_ == "cone":
        ops.primitive_cone_add(vertices=kw.get("v", 5), radius1=kw.get("r1", 1), radius2=kw.get("r2", 0), depth=kw.get("h", 1))
    elif type_ == "cube":
        ops.primitive_cube_add(size=1)
    elif type_ == "torus":
        ops.primitive_torus_add(major_segments=kw.get("maj", 12), minor_segments=kw.get("min", 5),
                                major_radius=kw.get("R", 1), minor_radius=kw.get("rr", 0.1))
    o = bpy.context.active_object
    o.name = o.data.name = nom
    for c in o.users_collection:
        c.objects.unlink(o)
    (coll or bpy.context.scene.collection).objects.link(o)
    o.location, o.scale, o.rotation_euler = loc, echelle, rot
    o.parent = parent
    o.data.materials.append(materiau)
    for p in o.data.polygons:
        p.use_smooth = lisse
    return o


def orienter(o, direction, haut=(0, 0, 1)):
    """Oriente l'axe local +Z de l'objet selon 'direction'."""
    o.rotation_mode = "QUATERNION"
    o.rotation_quaternion = Vector((0, 0, 1)).rotation_difference(Vector(direction).normalized())


def surface(obj, origine, direction=(0, 1, 0)):
    """Point de la surface d'un objet touché par un rayon (repère monde). Sert à poser les traits du visage."""
    mw = obj.matrix_world
    inv = mw.inverted()
    o = inv @ Vector(origine)
    d = (inv.to_3x3() @ Vector(direction)).normalized()
    ok, p, n, _ = obj.ray_cast(o, d)
    if not ok:
        return None, None
    return mw @ p, (mw.to_3x3() @ n).normalized()
