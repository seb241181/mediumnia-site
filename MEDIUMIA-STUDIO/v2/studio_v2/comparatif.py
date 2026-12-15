"""Planche comparative : Référence | V1 | V2 (Sébastien). python3 comparatif.py  (Pillow requis)"""
import os
from PIL import Image, ImageDraw, ImageFont

ICI = os.path.dirname(os.path.abspath(__file__))
STUDIO = os.path.dirname(os.path.dirname(ICI))
H = 1280
POLICE = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"
if not os.path.exists(POLICE):
    POLICE = "/System/Library/Fonts/Supplemental/Arial Bold.ttf"


def charger(chemin, boite=None):
    im = Image.open(chemin).convert("RGB")
    if boite:
        im = im.crop(boite)
    w = int(im.width * H / im.height)
    return im.resize((w, H), Image.LANCZOS)


def planche(panneaux, sortie, titre):
    marge, haut = 24, 120
    W = sum(p.width for p, _ in panneaux) + marge * (len(panneaux) + 1)
    toile = Image.new("RGB", (W, H + haut + marge), "#120e24")
    d = ImageDraw.Draw(toile)
    f1, f2 = ImageFont.truetype(POLICE, 46), ImageFont.truetype(POLICE, 34)
    d.text((marge, 22), titre, font=f1, fill="#f0c25a")
    x = marge
    for im, nom in panneaux:
        toile.paste(im, (x, haut))
        d.rounded_rectangle((x + 14, haut + 14, x + 34 + d.textlength(nom, font=f2), haut + 66), 10, fill="#120e24")
        d.text((x + 24, haut + 18), nom, font=f2, fill="#ffffff")
        x += im.width + marge
    toile.save(sortie, quality=92)
    print("OK", sortie)


if __name__ == "__main__":
    ref = os.path.join(STUDIO, "reference", "illustration_reference.png")
    v1 = os.path.join(STUDIO, "v2", "rendus", "sebastien_v1.png")
    v2 = os.path.join(STUDIO, "v2", "rendus", "sebastien_v2_portrait.png")
    v2v = os.path.join(STUDIO, "v2", "rendus", "sebastien_v2_visage.png")
    planche([(charger(ref, (215, 520, 700, 1380)), "Référence"), (charger(v1), "V1"), (charger(v2), "V2")],
            os.path.join(STUDIO, "v2", "rendus", "comparatif_sebastien_v1_v2.jpg"),
            "Sébastien : avant / après")
    if os.path.exists(v2v):
        planche([(charger(ref, (300, 540, 560, 840)), "Référence"), (charger(v2v), "V2 gros plan")],
                os.path.join(STUDIO, "v2", "rendus", "comparatif_visage.jpg"), "Sébastien : le visage")
