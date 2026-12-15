"""Réglages de rendu, adaptés au matériel (Mac M3 8 Go : EEVEE ; Linux sans GPU : Cycles CPU)."""
import sys
import bpy


def moteur_eevee():
    ids = [i.identifier for i in bpy.types.RenderSettings.bl_rna.properties["engine"].enum_items]
    for e in ("BLENDER_EEVEE", "BLENDER_EEVEE_NEXT"):
        if e in ids:
            return e
    return "CYCLES"


def regler(largeur=1080, hauteur=1920, fps=24, moteur="auto", echantillons=None, pourcentage=100):
    sc = bpy.context.scene
    if moteur == "auto":
        moteur = "EEVEE" if sys.platform == "darwin" else "CYCLES"
    r = sc.render
    r.resolution_x, r.resolution_y, r.resolution_percentage = largeur, hauteur, pourcentage
    r.fps = fps
    r.image_settings.file_format = "PNG"
    r.image_settings.color_mode = "RGB"
    r.film_transparent = False
    if moteur == "EEVEE":
        r.engine = moteur_eevee()
        ee = sc.eevee
        ee.taa_render_samples = echantillons or 32
        for attr, val in (("use_shadows", True), ("use_raytracing", False)):
            if hasattr(ee, attr):
                setattr(ee, attr, val)
    else:
        r.engine = "CYCLES"
        cy = sc.cycles
        cy.device = "CPU"
        if sys.platform == "darwin":  # GPU Metal si dispo
            try:
                prefs = bpy.context.preferences.addons["cycles"].preferences
                prefs.compute_device_type = "METAL"
                prefs.get_devices()
                cy.device = "GPU"
            except Exception:
                pass
        cy.samples = echantillons or 24
        cy.use_adaptive_sampling = True
        cy.use_denoising = True
        cy.max_bounces = 4
        cy.diffuse_bounces = 2
        cy.glossy_bounces = 2
        cy.transmission_bounces = 2
        cy.transparent_max_bounces = 2
        cy.caustics_reflective = cy.caustics_refractive = False
        cy.blur_glossy = 1.0
        r.use_persistent_data = True
    try:
        sc.view_settings.view_transform = "AgX"
        sc.view_settings.look = "AgX - Medium High Contrast"
    except Exception:
        pass
    sc.view_settings.exposure = 0.3
    return r.engine
