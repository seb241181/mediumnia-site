"""Voix françaises 100 % locales et gratuites, une voix distincte par personnage.

Moteurs essayés dans l'ordre (le premier disponible gagne, ou forcé par --voix) :
  1. piper   : voix neuronales libres (meilleure qualité). Modèles .onnx à placer dans voix/piper/
  2. say     : voix macOS intégrées (Thomas, Amélie, Jacques, Marie...)
  3. espeak  : espeak-ng + MBROLA (Linux / brew), voix plus synthétiques

Chaque réplique produit un .wav (44,1 kHz mono) + une enveloppe d'amplitude
par image, utilisée pour le mouvement de bouche (lip-sync simple).
"""
import array
import json
import math
import os
import shutil
import subprocess
import wave

ICI = os.path.dirname(os.path.abspath(__file__))
RACINE = os.path.dirname(ICI)

# Distribution des voix. "effet" = filtre ffmpeg appliqué après synthèse.
CASTING = {
    "sebastien": dict(piper="fr_FR-tom-medium", say=("Thomas", 185), espeak=("mb-fr1", 160, 42),
                      effet="atempo=1.0"),
    "claude": dict(piper="fr_FR-gilles-low", say=("Jacques", 165), espeak=("mb-fr6", 145, 38),
                   effet="atempo=1.0"),
    "lumy": dict(piper="fr_FR-siwis-medium", say=("Amélie", 205), espeak=("mb-fr4", 172, 70),
                 effet="asetrate=44100*1.12,aresample=44100,atempo=0.98,aecho=0.8:0.55:9|17:0.35|0.2,chorus=0.6:0.9:25:0.4:0.25:2"),
    "codex": dict(piper="fr_FR-upmc-medium", say=("Nicolas", 170), espeak=("mb-fr3", 150, 35),
                  effet="atempo=0.95"),
    "clea": dict(piper="fr_FR-mls-medium", say=("Marie", 170), espeak=("mb-fr2", 150, 55),
                 effet="atempo=1.0"),
}


def _ffmpeg(*args):
    subprocess.run(["ffmpeg", "-y", "-loglevel", "error", *args], check=True)


def moteur_dispo(force=None):
    if force:
        return force
    if shutil.which("piper") and os.path.isdir(os.path.join(RACINE, "voix", "piper")):
        return "piper"
    if shutil.which("say"):
        return "say"
    if shutil.which("espeak-ng"):
        return "espeak"
    raise SystemExit("Aucun moteur de voix local trouvé (piper, say ou espeak-ng).")


def _synth(moteur, perso, texte, brut):
    c = CASTING[perso]
    if moteur == "piper":
        modele = os.path.join(RACINE, "voix", "piper", c["piper"] + ".onnx")
        subprocess.run(["piper", "--model", modele, "--output_file", brut], input=texte.encode(), check=True)
    elif moteur == "say":
        voix, debit = c["say"]
        aiff = brut.replace(".wav", ".aiff")
        subprocess.run(["say", "-v", voix, "-r", str(debit), "-o", aiff, texte], check=True)
        _ffmpeg("-i", aiff, brut)
        os.remove(aiff)
    else:
        voix, vitesse, hauteur = c["espeak"]
        subprocess.run(["espeak-ng", "-v", voix, "-s", str(vitesse), "-p", str(hauteur), "-w", brut, texte],
                       check=True, stderr=subprocess.DEVNULL)


def enveloppe(wav, fps):
    with wave.open(wav) as w:
        sr, n = w.getframerate(), w.getnframes()
        data = array.array("h", w.readframes(n))
    pas = sr / fps
    env = []
    i = 0.0
    while i < len(data):
        bloc = data[int(i):int(i + pas)]
        env.append(math.sqrt(sum(x * x for x in bloc) / max(1, len(bloc))))
        i += pas
    pic = max(env) or 1
    env = [min(1.0, (e / pic) ** 0.7 * 1.15) for e in env]
    return [round(e, 3) for e in env], len(data) / sr


def generer(episode_dir, repliques, fps, force=None):
    """repliques : liste de dict(id, perso, texte[, dit]). Retourne {id: {wav, duree, env}}."""
    moteur = moteur_dispo(force)
    out = os.path.join(episode_dir, "audio")
    os.makedirs(out, exist_ok=True)
    res = {}
    for rp in repliques:
        texte = rp.get("dit") or rp["texte"]
        brut = os.path.join(out, f"{rp['id']}_brut.wav")
        final = os.path.join(out, f"{rp['id']}.wav")
        _synth(moteur, rp["perso"], texte, brut)
        effet = CASTING[rp["perso"]]["effet"]
        _ffmpeg("-i", brut, "-af", f"aresample=44100,{effet},loudnorm=I=-16:TP=-1.5,aresample=44100", "-ac", "1", "-ar", "44100",
                "-sample_fmt", "s16", final)
        os.remove(brut)
        env, duree = enveloppe(final, fps)
        res[rp["id"]] = dict(wav=final, duree=duree, env=env)
        print(f"  voix [{moteur}] {rp['perso']:10s} {duree:5.2f}s  {texte}")
    return res, moteur


if __name__ == "__main__":
    # Démo : chaque personnage se présente (utile pour comparer les voix)
    import sys
    demo = [dict(id=f"demo_{p}", perso=p, texte=f"Bonjour, je suis {n}.") for p, n in
            dict(sebastien="Sébastien", claude="Claude", lumy="Lumy", codex="Codex", clea="Cléa").items()]
    r, m = generer(os.path.join(RACINE, "voix", "demo"), demo, 24, sys.argv[1] if len(sys.argv) > 1 else None)
    print(json.dumps({k: v["duree"] for k, v in r.items()}, indent=1))
