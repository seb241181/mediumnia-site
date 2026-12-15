#!/usr/bin/env python3
"""MEDIUMIA STUDIO — produit un épisode de A à Z, en local.

  python3 produire.py episodes/ep01              # voix + rendu + montage
  python3 produire.py episodes/ep01 --apercu     # rendu rapide basse qualité
  python3 produire.py episodes/ep01 --montage    # refait seulement voix/sous-titres/MP4
  python3 produire.py episodes/ep01 --voix espeak|say|piper

Étapes : 1) voix (voix.py)  2) timing  3) Blender (construire_episode.py)
         4) mixage audio + sous-titres incrustés + MP4 vertical (ffmpeg)
"""
import glob
import json
import os
import shutil
import subprocess
import sys

ICI = os.path.dirname(os.path.abspath(__file__))
sys.path.insert(0, os.path.join(ICI, "studio"))
import voix  # noqa: E402

COULEURS_SOUS_TITRES = dict(sebastien="&H00F0C060&", claude="&H005C78CC&", lumy="&H0040D0FF&",
                            codex="&H00FFA040&", clea="&H00FF8AC0&")  # format ASS : &HBBGGRR&
NOMS = dict(sebastien="Sébastien", claude="Claude", codex="Codex", clea="Cléa", lumy="Lumy")


def trouver_blender():
    """Renvoie la commande pour exécuter un script Blender, ou None."""
    for b in ("/Applications/Blender.app/Contents/MacOS/Blender", shutil.which("blender") or ""):
        if b and os.path.exists(b):
            return [b, "-b", "--factory-startup", "-P"]
    try:  # module pip 'bpy' dans l'interpréteur courant ou BPY_PYTHON
        py = os.environ.get("BPY_PYTHON", sys.executable)
        subprocess.run([py, "-c", "import bpy"], check=True, capture_output=True)
        return [py]
    except Exception:
        return None


def calculer_timing(scen, voix_res):
    fps = scen["fps"]
    t = 0.0
    beats, coupes = [], []
    for b in scen["sequence"]:
        debut_plan = t
        t += b.get("pause_avant", 0.3)
        if "texte" in b:
            v = voix_res[b["id"]]
            duree = v["duree"] + 0.3
        else:
            v, duree = None, b["duree"]
        f0 = int(round(t * fps)) + 1
        f1 = f0 + int(round(duree * fps))
        f_coupe = int(round(debut_plan * fps)) + 1
        for nom, frac in b["cameras"]:
            coupes.append([f_coupe if frac == 0 else f0 + int(frac * (f1 - f0)), nom])
        beats.append(dict(id=b["id"], perso=b["perso"], f0=f0, f1=f1, f_coupe=f_coupe, debut=t, duree=duree,
                          geste=b.get("geste"), reactions=b.get("reactions", []), quota=b.get("quota"),
                          texte=b.get("texte"), son=b.get("son"), env=v["env"] if v else None,
                          wav=v["wav"] if v else None))
        t += duree
    t += 0.6
    return dict(fps=fps, frames=int(round(t * fps)), duree=t, beats=beats, coupes=coupes)


def ass_temps(s):
    h, m = int(s // 3600), int(s % 3600 // 60)
    return f"{h}:{m:02d}:{s % 60:05.2f}"


def ecrire_sous_titres(tim, w, h, chemin_ass, chemin_srt):
    ass = [
        "[Script Info]", "ScriptType: v4.00+", f"PlayResX: {w}", f"PlayResY: {h}", "WrapStyle: 0", "",
        "[V4+ Styles]",
        "Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, "
        "Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding",
        "Style: Dial,DejaVu Sans,62,&H00FFFFFF,&H00FFFFFF,&H00141414,&H96000000,1,0,0,0,100,100,0,0,1,5,2,2,90,90,560,1",
        "Style: Nom,DejaVu Sans,44,&H00FFFFFF,&H00FFFFFF,&H00141414,&H96000000,1,0,0,0,100,100,1,0,1,4,2,2,90,90,560,1",
        "", "[Events]", "Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text",
    ]
    srt = []
    n = 0
    for b in tim["beats"]:
        if not b["texte"]:
            continue
        n += 1
        d, f = b["debut"] - 0.05, b["debut"] + b["duree"] + 0.15
        coul = COULEURS_SOUS_TITRES[b["perso"]]
        txt = f"{{\\fs40\\c{coul}}}{NOMS[b['perso']].upper()}\\N{{\\fs62\\c&H00FFFFFF&}}{b['texte']}"
        ass.append(f"Dialogue: 0,{ass_temps(d)},{ass_temps(f)},Dial,,0,0,0,,{{\\fad(80,80)}}{txt}")
        hms = lambda s: f"{int(s // 3600):02d}:{int(s % 3600 // 60):02d}:{s % 60:06.3f}".replace(".", ",")
        srt += [str(n), f"{hms(d)} --> {hms(f)}", f"{NOMS[b['perso']]} : {b['texte']}", ""]
    open(chemin_ass, "w", encoding="utf-8").write("\n".join(ass) + "\n")
    open(chemin_srt, "w", encoding="utf-8").write("\n".join(srt))


def mixer_audio(tim, dossier):
    entrees, filtres, labels = [], [], []
    i = 0
    for b in tim["beats"]:
        if b["wav"]:
            entrees += ["-i", b["wav"]]
            ms = int(b["debut"] * 1000)
            filtres.append(f"[{i}:a]adelay={ms}|{ms}[a{i}]")
            labels.append(f"[a{i}]")
            i += 1
        if b["son"] == "panne":  # petit son "batterie vide" quand la jauge tombe
            q = b["quota"][-1][0] if b["quota"] else 0.6
            ms = int((b["debut"] + q * b["duree"] - 0.2) * 1000)
            entrees += ["-f", "lavfi", "-i", "aevalsrc='0.22*sin(2*PI*(660*t-260*t*t))*exp(-1.5*t)':s=44100:d=0.9"]
            filtres.append(f"[{i}:a]adelay={ms}|{ms}[a{i}]")
            labels.append(f"[a{i}]")
            i += 1
    # fond d'ambiance très doux (bruit rose filtré = "room tone" de salon)
    entrees += ["-f", "lavfi", "-i", f"anoisesrc=c=pink:a=0.012:d={tim['duree']:.2f}:r=44100"]
    filtres.append(f"[{i}:a]lowpass=f=900[a{i}]")
    labels.append(f"[a{i}]")
    filtres.append("".join(labels) + f"amix=inputs={len(labels)}:normalize=0,apad,atrim=0:{tim['duree']:.2f}[mix]")
    sortie = os.path.join(dossier, "mix.wav")
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", *entrees, "-filter_complex", ";".join(filtres),
                    "-map", "[mix]", "-ac", "2", "-ar", "44100", sortie], check=True)
    return sortie


def monter(scen, tim, dossier, nom_sortie):
    w, h = scen["format"]
    ass, srt = os.path.join(dossier, "sous_titres.ass"), os.path.join(dossier, "sous_titres.srt")
    ecrire_sous_titres(tim, w, h, ass, srt)
    mix = mixer_audio(tim, dossier)
    sorties = os.path.join(ICI, "sorties")
    os.makedirs(sorties, exist_ok=True)
    base = os.path.join(sorties, nom_sortie)
    vf = f"scale={w}:{h}:flags=lanczos,ass={ass}"
    commun = ["ffmpeg", "-y", "-loglevel", "error", "-framerate", str(tim["fps"]), "-i", os.path.join(dossier, "images", "%04d.png"),
              "-i", mix, "-c:v", "libx264", "-preset", "slow", "-crf", "18", "-pix_fmt", "yuv420p",
              "-c:a", "aac", "-b:a", "192k", "-movflags", "+faststart", "-shortest"]
    subprocess.run(commun[:-1] + ["-vf", vf, "-shortest", base + "_sous-titres.mp4"], check=True)
    subprocess.run(commun[:-1] + ["-vf", f"scale={w}:{h}:flags=lanczos", "-shortest", base + "_sans-sous-titres.mp4"], check=True)
    shutil.copy(srt, base + ".srt")
    print("\n✅ Vidéos :", base + "_sous-titres.mp4", "et", base + "_sans-sous-titres.mp4")


def main():
    a = sys.argv[1:]
    if not a:
        print(__doc__)
        return
    dossier = os.path.abspath(a[0])
    scen = json.load(open(os.path.join(dossier, "scenario.json"), encoding="utf-8"))
    force = a[a.index("--voix") + 1] if "--voix" in a else None
    print("🎙  Voix…")
    rep = [dict(id=b["id"], perso=b["perso"], texte=b["texte"], dit=b.get("dit")) for b in scen["sequence"] if "texte" in b]
    res, moteur = voix.generer(dossier, rep, scen["fps"], force)
    tim = calculer_timing(scen, res)
    tim["moteur_voix"] = moteur
    json.dump(tim, open(os.path.join(dossier, "timing.json"), "w", encoding="utf-8"), ensure_ascii=False)
    print(f"⏱  Durée : {tim['duree']:.1f} s ({tim['frames']} images)")
    if "--montage" not in a:
        cmd = trouver_blender()
        if not cmd:
            raise SystemExit("Blender introuvable : installer Blender (blender.org) ou 'pip install bpy'.")
        extra = [x for x in a[1:] if x in ("--apercu", "--sans-rendu")]
        for cle in ("--echelle", "--echantillons", "--image"):
            if cle in a:
                extra += [cle, a[a.index(cle) + 1]]
        if "--image" not in a and "--sans-rendu" not in a and "--reprendre" not in a:
            for f in glob.glob(os.path.join(dossier, "images", "*.png")):
                os.remove(f)
        print("🎬 Blender…")
        subprocess.run(cmd + [os.path.join(ICI, "studio", "construire_episode.py"), "--", dossier] + extra, check=True)
        if "--image" in a or "--sans-rendu" in a:
            return
    print("🎞  Montage…")
    monter(scen, tim, dossier, os.path.basename(dossier.rstrip("/")) + ("_apercu" if "--apercu" in a else ""))


if __name__ == "__main__":
    main()
