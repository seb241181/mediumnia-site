"""Fabrique les voix provisoires du « Visage de votre Guide » (synthèse locale, sans service payant).
Usage : voix.py <dossier du modèle Supertonic 3> <etapes.json> <dossier de sortie> <reperes.json>
Le jour où Sébastien enregistre sa voix, seuls les fichiers et les repères changent."""
import json, os, subprocess, sys
import numpy as np, sherpa_onnx
M, ETAPES, SORTIE, REPERES = sys.argv[1:5]
SR = 44100
VOIX, VITESSE = 9, 0.84
f = lambda n: os.path.join(M, n)
tts = sherpa_onnx.OfflineTts(sherpa_onnx.OfflineTtsConfig(model=sherpa_onnx.OfflineTtsModelConfig(
    supertonic=sherpa_onnx.OfflineTtsSupertonicModelConfig(f('duration_predictor.onnx'), f('text_encoder.onnx'),
        f('vector_estimator.onnx'), f('vocoder.onnx'), f('tts.json'), f('unicode_indexer.bin'), f('voice.bin')), num_threads=2)))
rng = np.random.default_rng(7)
n = int(SR * 1.3)
ECHO = rng.standard_normal(n) * np.exp(-np.arange(n) / (SR * .28)); ECHO[:int(.018 * SR)] = 0
ECHO = np.convolve(ECHO, np.ones(9) / 9, 'same'); ECHO /= np.sqrt((ECHO ** 2).sum())

def parler(texte):
    g = sherpa_onnx.GenerationConfig(); g.sid = VOIX; g.speed = VITESSE; g.num_steps = 16; g.extra = {'lang': 'fr'}
    x = np.array(tts.generate(texte, g).samples, dtype=np.float64)
    fort = np.where(np.abs(x) > .012)[0]
    x = x[max(0, fort[0] - 1300):fort[-1] + 4400]
    x[:400] *= np.linspace(0, 1, 400); x[-2200:] *= np.linspace(1, 0, 2200)
    actif = x[np.abs(x) > .01]
    return x * (.085 / np.sqrt((actif ** 2).mean()))

def ecrire(nom, x, debit):
    k = len(x) + n
    e = np.fft.irfft(np.fft.rfft(x, k) * np.fft.rfft(ECHO, k), k)[:len(x)]
    y = np.tanh((x + .10 * e) * 1.15)
    p = subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '1', '-i', '-',
                        '-codec:a', 'libmp3lame', '-b:a', debit, os.path.join(SORTIE, nom + '.mp3')], input=y.astype(np.float32).tobytes())
    assert p.returncode == 0

vide = lambda s: np.zeros(int(s * SR))
reperes = {}
for e in json.load(open(ETAPES)):
    bouts, t = [vide(.35)], .35
    def ajoute(x):
        global t
        bouts.append(x); t += len(x) / SR
    if e['type'] == 'recit':
        for texte, silence in e['phrases']: ajoute(parler(texte)); ajoute(vide(silence))
        reperes[e['id']] = {'duree': round(t, 2)}
    else:
        options = []
        for texte, silence in e['intro']: ajoute(parler(texte)); ajoute(vide(silence))
        for o in e['options']:
            options.append({'valeur': o['valeur'], 'debut': round(t, 2) if o['dire'] else 1.0})
            if o['dire']: ajoute(parler(o['dire']))
            ajoute(vide(o.get('silence') or e['silence']))
        reperes[e['id']] = {'duree': round(t, 2), 'options': options}
    ecrire(e['id'], np.concatenate(bouts), '64k'); print(e['id'], reperes[e['id']])
json.dump(reperes, open(REPERES, 'w'), ensure_ascii=False, indent=1)
