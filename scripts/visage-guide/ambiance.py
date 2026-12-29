"""Nappe douce et petit son de confirmation, fabriqués par calcul (aucun droit à payer)."""
import subprocess, sys
import numpy as np
SORTIE = sys.argv[1]; SR = 44100
def ecrire(nom, y, debit):
    assert subprocess.run(['ffmpeg', '-v', 'error', '-y', '-f', 'f32le', '-ar', str(SR), '-ac', '2', '-i', '-', '-codec:a', 'libmp3lame', '-b:a', debit,
                           f'{SORTIE}/{nom}.mp3'], input=np.stack(y, 1).astype(np.float32).tobytes()).returncode == 0
D = 96; t = np.arange(D * SR) / SR
G = np.zeros((2, len(t)))
accords = [[110, 164.81, 220, 277.18, 329.63], [92.5, 138.59, 220, 277.18, 369.99], [73.42, 146.83, 220, 293.66, 369.99], [82.41, 164.81, 246.94, 329.63, 415.3]]
pas = D / len(accords)
for k, notes in enumerate(accords):
    c = (k + .5) * pas
    env = np.clip(1 - np.abs(t - c) / (pas * .82), 0, 1); env = env * env * (3 - 2 * env)
    for i, f in enumerate(notes):
        for cote in (0, 1):
            d = 1 + (.0012 if cote else -.0012) * (1 + i * .3)
            v = np.sin(2 * np.pi * f * d * t + i) + .22 * np.sin(4 * np.pi * f * d * t + 2 * i) + .06 * np.sin(6 * np.pi * f * t)
            G[cote] += v * env * (.9 / (1 + i * .55)) * (1 + .22 * np.sin(2 * np.pi * t / (7 + 2 * i) + i + cote))
G *= np.clip(np.minimum(t, D - t) / 6, 0, 1) ** 1.5
G *= .055 / np.sqrt((G ** 2).mean())
ecrire('ambiance', G, '96k')
t = np.arange(int(2.2 * SR)) / SR
c = sum(a * np.sin(2 * np.pi * f * t) * np.exp(-t * q) for f, a, q in [(659.26, 1, 2.6), (1318.5, .35, 4), (987.77, .45, 3.2), (1975.5, .1, 7)])
c *= np.clip(t / .008, 0, 1) * np.clip((2.2 - t) / .4, 0, 1); c *= .2 / np.abs(c).max()
ecrire('oui', np.stack([c, c]), '96k')
