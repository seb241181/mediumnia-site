#!/bin/bash
# MEDIUMIA STUDIO — vérifie les outils disponibles sur le Mac (lecture seule, n'installe rien).
#   bash outils/verifier_mac.sh
ok() { printf "  ✅ %s\n" "$1"; }
ko() { printf "  ❌ %s  →  %s\n" "$1" "$2"; }

echo "🖥  Machine"
echo "  $(sysctl -n machdep.cpu.brand_string 2>/dev/null) — $(( $(sysctl -n hw.memsize 2>/dev/null) / 1073741824 )) Go RAM — macOS $(sw_vers -productVersion 2>/dev/null)"

echo "🎬 3D"
B=/Applications/Blender.app/Contents/MacOS/Blender
if [ -x "$B" ]; then ok "Blender $("$B" --version 2>/dev/null | head -1)"; else ko "Blender" "télécharger gratuitement sur blender.org (version 5.x Apple Silicon)"; fi
if ls -d /Applications/Godot*.app >/dev/null 2>&1; then ok "Godot (optionnel)"; else echo "  ➖ Godot absent (non nécessaire)"; fi

echo "🎞  Vidéo"
if command -v ffmpeg >/dev/null; then ok "ffmpeg $(ffmpeg -version | head -1 | cut -d' ' -f3)"; else ko "ffmpeg" "brew install ffmpeg"; fi
command -v python3 >/dev/null && ok "python3 $(python3 --version | cut -d' ' -f2)" || ko "python3" "xcode-select --install"

echo "🎙  Voix françaises"
if command -v say >/dev/null; then
  ok "say (voix macOS) :"
  say -v '?' | grep -E "fr_(FR|CA|BE|CH)" | sed 's/^/       /'
  echo "     (Réglages Système › Accessibilité › Contenu énoncé › Voix : ajouter les voix « Premium/Améliorée » gratuites)"
fi
command -v piper >/dev/null && ok "piper (voix neuronales)" || echo "  ➖ piper absent (optionnel, meilleure qualité : pipx install piper-tts)"
command -v espeak-ng >/dev/null && ok "espeak-ng" || echo "  ➖ espeak-ng absent (optionnel : brew install espeak-ng)"
echo
echo "Ensuite :  python3 produire.py episodes/ep01 --apercu"
