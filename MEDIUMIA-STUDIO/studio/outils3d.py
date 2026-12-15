"""Briques de base Blender : matériaux, primitives low poly, pivots, keyframes."""
import math
import bpy
from mathutils import Vector

_MATS = {}


def hex_rgb(h):
    h = h.lstrip("#")
    c = [int(h[i:i + 2], 16) / 255 for i in (0, 2, 4)]
    # sRGB -> linéaire
    return tuple(((x + 0.055) / 1.055) ** 2.4 if x > 0.04045 else x / 12.92 for x in c) + (1.0,)


def mat(nom, couleur, rugosite=0.65, metal=0.0, emission=None, force=0.0):
    cle = (nom, couleur, emission, force)
    if cle in _MATS:
        return _MATS[cle]
    m = bpy.data.materials.new(nom)
    m.use_nodes = True
    b = m.node_tree.nodes.get("Principled BSDF")
    b.inputs["Base Color"].default_value = hex_rgb(couleur)
    b.inputs["Roughness"].default_value = rugosite
    b.inputs["Metallic"].default_value = metal
    if emission:
        b.inputs["Emission Color"].default_value = hex_rgb(emission)
        b.inputs["Emission Strength"].default_value = force
    m.diffuse_color = hex_rgb(couleur)
    _MATS[cle] = m
    return m


def reset_cache():
    _MATS.clear()


def _lier(obj, parent, coll):
    for c in obj.users_collection:
        c.objects.unlink(obj)
    coll.objects.link(obj)
    if parent is not None:
        obj.parent = parent


def pivot(nom, parent=None, loc=(0, 0, 0), rot=(0, 0, 0), coll=None):
    e = bpy.data.objects.new(nom, None)
    e.empty_display_size = 0.05
    (coll or bpy.context.scene.collection).objects.link(e)
    e.parent = parent
    e.location = loc
    e.rotation_euler = rot
    e["rest"] = list(rot)
    return e


def forme(type_, nom, materiau, loc=(0, 0, 0), echelle=(1, 1, 1), rot=(0, 0, 0),
          parent=None, coll=None, **kw):
    """type_ : cube, cyl, cone, ico, uv, torus. Tout est low poly et en facettes."""
    ops = bpy.ops.mesh
    if type_ == "cube":
        ops.primitive_cube_add(size=1)
    elif type_ == "cyl":
        ops.primitive_cylinder_add(vertices=kw.get("v", 8), radius=kw.get("r", 0.5), depth=kw.get("h", 1))
    elif type_ == "cone":
        ops.primitive_cone_add(vertices=kw.get("v", 8), radius1=kw.get("r1", 0.5),
                               radius2=kw.get("r2", 0), depth=kw.get("h", 1))
    elif type_ == "ico":
        ops.primitive_ico_sphere_add(subdivisions=kw.get("sub", 2), radius=kw.get("r", 0.5))
    elif type_ == "uv":
        ops.primitive_uv_sphere_add(segments=kw.get("seg", 10), ring_count=kw.get("rings", 6), radius=kw.get("r", 0.5))
    elif type_ == "torus":
        ops.primitive_torus_add(major_segments=kw.get("maj", 12), minor_segments=kw.get("min", 4),
                                major_radius=kw.get("R", 0.5), minor_radius=kw.get("rr", 0.05))
    o = bpy.context.active_object
    o.name = nom
    o.data.name = nom
    o.data.materials.append(materiau)
    _lier(o, parent, coll or bpy.context.scene.collection)
    o.location = loc
    o.scale = echelle
    o.rotation_euler = rot
    return o


def texte(nom, corps, materiau, taille=0.1, loc=(0, 0, 0), rot=(math.pi / 2, 0, 0), parent=None, coll=None):
    cu = bpy.data.curves.new(nom, "FONT")
    cu.body = corps
    cu.size = taille
    cu.align_x = "CENTER"
    cu.align_y = "CENTER"
    cu.extrude = 0.002
    o = bpy.data.objects.new(nom, cu)
    o.data.materials.append(materiau)
    (coll or bpy.context.scene.collection).objects.link(o)
    o.parent = parent
    o.location = loc
    o.rotation_euler = rot
    return o


def collection(nom, parent=None):
    c = bpy.data.collections.new(nom)
    (parent or bpy.context.scene.collection).children.link(c)
    return c


# ---------- animation ----------

def k(obj, chemin, frame, valeur, interp=None):
    setattr(obj, chemin, valeur)
    obj.keyframe_insert(chemin, frame=frame)
    if interp:
        ad = obj.animation_data
        if ad and ad.action:
            for fc in _fcurves(ad.action, chemin):
                for p in fc.keyframe_points:
                    if abs(p.co[0] - frame) < 0.01:
                        p.interpolation = interp


def _fcurves(action, chemin):
    # Blender 4.4+ : actions "layered" ; on gère les deux cas
    if hasattr(action, "fcurves") and len(getattr(action, "fcurves", [])):
        return [f for f in action.fcurves if f.data_path == chemin]
    out = []
    for layer in getattr(action, "layers", []):
        for strip in layer.strips:
            for bag in strip.channelbags:
                out += [f for f in bag.fcurves if f.data_path == chemin]
    return out


def rot(obj, frame, valeur=None, interp=None):
    """Keyframe de rotation ; valeur None = pose de repos."""
    k(obj, "rotation_euler", frame, tuple(valeur if valeur is not None else obj["rest"]), interp)


def viser(obj, cible):
    d = Vector(cible) - obj.location
    obj.rotation_euler = d.to_track_quat("-Z", "Y").to_euler()


def angle_vers(depuis, rz, vers):
    """Angle (rad) dont un personnage orienté rz doit tourner la tête pour regarder 'vers'."""
    fx, fy = math.sin(rz), -math.cos(rz)
    dx, dy = vers[0] - depuis[0], vers[1] - depuis[1]
    return math.atan2(fx * dy - fy * dx, fx * dx + fy * dy)
