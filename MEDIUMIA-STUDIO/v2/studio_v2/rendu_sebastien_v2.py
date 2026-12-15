"""Rend le portrait V2 de Sébastien dans le salon (vertical 9:16) + post-traitement ciné.

  python rendu_sebastien_v2.py [--apercu] [--echantillons N]
  (ou : Blender -b --factory-startup -P v2/studio_v2/rendu_sebastien_v2.py -- --apercu)
"""
import os
import sys

ICI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, ICI)
V2 = os.path.dirname(ICI)

import bpy  # noqa: E402
from mathutils import Vector  # noqa: E402
import salon_v2  # noqa: E402
import sebastien_v2  # noqa: E402

a = sys.argv[sys.argv.index("--") + 1:] if "--" in sys.argv else sys.argv[1:]
apercu = "--apercu" in a
ech = int(a[a.index("--echantillons") + 1]) if "--echantillons" in a else (24 if apercu else 160)
plan = a[a.index("--plan") + 1] if "--plan" in a else "portrait"

bpy.ops.wm.read_factory_settings(use_empty=True)
sc = bpy.context.scene
salon_v2.construire()
coll = bpy.data.collections.new("Sebastien_V2")
sc.collection.children.link(coll)
sebastien_v2.construire(coll)

CAM = dict(  # position, cible, focale
    portrait=((0.12, -2.05, 1.12), (0.0, 0.0, 1.06), 42),
    visage=((0.1, -1.55, 1.42), (0.0, 0.0, 1.36), 55),
)
pos, cible, focale = CAM[plan]
cd = bpy.data.cameras.new("cam_v2")
cd.lens = focale
cd.dof.use_dof = True
cd.dof.aperture_fstop = 2.8 if plan == "portrait" else 4.0
cam = bpy.data.objects.new("cam_v2", cd)
sc.collection.objects.link(cam)
cam.location = pos
cam.rotation_euler = (Vector(cible) - Vector(pos)).to_track_quat("-Z", "Y").to_euler()
cd.dof.focus_distance = (Vector(sebastien_v2.P["tete"]) + Vector((0, 0, 0.06)) - Vector(pos)).length - 0.12
sc.camera = cam

r = sc.render
r.engine = "CYCLES"
r.resolution_x, r.resolution_y = 1080, 1920
r.resolution_percentage = 50 if apercu else 100
cy = sc.cycles
cy.samples = ech
cy.use_denoising = True
cy.max_bounces = 6
cy.diffuse_bounces = 3  # éclairage indirect
cy.glossy_bounces = 2
cy.caustics_reflective = cy.caustics_refractive = False
cy.blur_glossy = 1.0
sc.view_settings.view_transform = "AgX"
try:
    sc.view_settings.look = "AgX - Medium High Contrast"
except Exception:
    pass
sc.view_settings.exposure = 0.0
os.makedirs(os.path.join(V2, "rendus"), exist_ok=True)
brut = os.path.join(V2, "rendus", f"sebastien_v2_{plan}{'_apercu' if apercu else ''}_brut.png")
r.filepath = brut
bpy.ops.wm.save_as_mainfile(filepath=os.path.join(V2, "sebastien_v2.blend"), compress=True)
bpy.ops.render.render(write_still=True)

# post-traitement : halo (bloom) sur les lumières, vignettage, léger grain d'ambiance
from PIL import Image, ImageFilter, ImageChops, ImageDraw, ImageEnhance  # noqa: E402
im = Image.open(brut).convert("RGB")
lum = im.convert("L").point(lambda v: max(0, v - 185) * 3)
halo = Image.composite(im, Image.new("RGB", im.size), lum).filter(ImageFilter.GaussianBlur(im.width / 45))
im = ImageChops.add(im, halo.point(lambda v: int(v * 0.7)))
vig = Image.new("L", im.size, 0)
d = ImageDraw.Draw(vig)
w, h = im.size
d.ellipse((-w * 0.25, -h * 0.12, w * 1.25, h * 1.12), fill=255)
vig = vig.filter(ImageFilter.GaussianBlur(w / 6))
im = Image.composite(im, ImageEnhance.Brightness(im).enhance(0.55), vig)
im = ImageEnhance.Color(im).enhance(1.08)
final = brut.replace("_brut", "")
im.save(final)
print("OK", final)
