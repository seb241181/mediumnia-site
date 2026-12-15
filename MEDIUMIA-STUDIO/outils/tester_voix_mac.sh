#!/bin/bash
# Banc d'essai des voix françaises macOS : chaque personnage dit sa réplique type
# avec chaque voix française installée. Résultat : voix/essais_mac/<perso>_<voix>.aiff
#   bash outils/tester_voix_mac.sh            # toutes les voix
#   bash outils/tester_voix_mac.sh lumy       # un seul personnage
# Astuce : Réglages Système › Accessibilité › Contenu énoncé › Voix du système › Gérer les voix…
#          ajouter les voix françaises « Améliorée » / « Premium » (gratuites) puis relancer.
cd "$(dirname "$0")/.." || exit 1
OUT=voix/essais_mac; mkdir -p "$OUT"
ligne() {  # compatible avec le bash 3.2 de macOS
  case "$1" in
    sebastien) echo "Les gars, j'ai vu une vidéo sur TikTok... et j'ai eu une idée." ;;
    claude)    echo "Avant toute chose, définissons le périmètre du projet. Point un." ;;
    lumy)      echo "Frérot ! On pourrait créer un univers entier ! Avec des planètes !" ;;
    codex)     echo "Il me reste douze pour cent. Je vais m'allonger un peu." ;;
    clea)      echo "Respirons. On commence petit, et on rêve grand ensuite." ;;
  esac
}
VOIX=$(say -v '?' | grep -E "fr_(FR|CA|BE|CH)" | sed -E 's/ +(fr_[A-Z]{2}).*$//' | sed 's/ *$//')
echo "Voix françaises trouvées :"; echo "$VOIX" | sed 's/^/  • /'
for P in ${1:-sebastien claude lumy codex clea}; do
  while IFS= read -r V; do
    [ -z "$V" ] && continue
    F="$OUT/${P}_$(echo "$V" | tr ' ()' '___').aiff"
    say -v "$V" -o "$F" "$(ligne "$P")" 2>/dev/null && echo "  ✅ $P — $V"
  done <<< "$VOIX"
done
echo; echo "Écouter : open $OUT   (ou : afplay \"$OUT/lumy_Amélie.aiff\")"
echo "Puis reporter les voix choisies dans studio/voix.py (CASTING, champ say=(voix, débit))."
