// Les 58 cartes de l'Oracle des Lignes de Temps, telles que nommées dans la base
// (oracle_timeline_cards). Seules quelques phrases sont montrées au public :
// les messages, gestes et décrets complets restent dans la lecture.
export const FAMILLES = [
  { id: 'portails', nom: 'Portails de Passage', de: 1, a: 15, sens: 'Un seuil se présente. Ces cartes parlent de ce qui s’ouvre, et de ce que vous êtes en train de quitter.' },
  { id: 'outils', nom: 'Outils de Transmutation', de: 16, a: 30, sens: 'Une action intérieure est demandée : purifier, trancher, protéger ou créer.' },
  { id: 'balises', nom: 'Balises et Ancrages', de: 31, a: 45, sens: 'Chaque carte est reliée à un astre ou à un point du ciel : elle montre l’énergie active dans votre cycle.' },
  { id: 'lois', nom: 'Lois de la Terre 999', de: 46, a: 58, sens: 'Une étape importante approche. Ces cartes rappellent les grands principes qui aident à la franchir.' },
]

const NOMS = [
  'L’Éveil du Voyageur',
  'Le Seuil d’Argent',
  'La Brume des Possibles',
  'La Membrane de l’Habitude',
  'Le Silence de l’Origine',
  'L’Érosion des Masques',
  'La Spirale du Temps',
  'L’Ancre d’Émeraude',
  'Le Souffle de l’Esprit',
  'Le Miroir d’Obsidienne',
  'La Porte du Non-Agir',
  'L’Appel du Phare',
  'Le Désert de Cristal',
  'Le Lien de Lumière',
  'La Clé d’Or',
  'Le Feu Alchimique',
  'Le Filtre de Fréquence',
  'Le Prisme du Verbe',
  'La Coupe de Vide',
  'Le Scanner de Vérité',
  'Le Marteau de Thor',
  'L’Épée de Fréquence',
  'Le Baume d’Améthyste',
  'Le Compas Galactique',
  'Le Ciseau du Sculpteur',
  'Le Catalyseur de Temps',
  'L’Aimant de Manifestation',
  'Le Bouclier de Miroir',
  'Le Fil d’Ariane',
  'L’Ancre Galactique',
  'Le Grand Chronomètre',
  'L’Expansion Souveraine',
  'Le Moteur d’Action',
  'L’Harmonie Fréquentielle',
  'Le Messager des Lignes',
  'Le Miroir des Eaux',
  'Le Cœur du Phare',
  'L’Éclat Disruptif',
  'L’Océan de Conscience',
  'Le Gardien du Seuil',
  'Le Pont de Guérison',
  'La Force Brute',
  'L’Axe de Trajectoire',
  'La Fréquence Source',
  'Le Soleil Bleu',
  'La Loi du Témoin',
  'La Loi de Souveraineté',
  'La Loi du Sacrifice',
  'La Loi de l’Unité',
  'Le Saut Quantique',
  'La Loi du Rythme',
  'La Loi de Résonance',
  'La Loi du Silence',
  'La Loi du Pardon Alchimique',
  'La Loi de Gratitude',
  'La Terre Souveraine',
  'La Loi du Jarse',
  'Le Miroir de Silice',
]

const ASTRES = {31: 'Saturne', 32: 'Jupiter', 33: 'Mars', 34: 'Vénus', 35: 'Mercure', 36: 'La Lune', 37: 'Le Soleil', 38: 'Uranus', 39: 'Neptune', 40: 'Pluton', 41: 'Chiron', 42: 'Lilith', 43: 'Les Nœuds', 44: 'Alcyone', 45: 'Sirius'}

const PHRASES = {
  1: 'Tu n’es pas celui qui regarde l’image. Tu es l’œil qui s’ouvre à l’intérieur de l’image.',
  15: 'Le verrou n’est qu’une croyance. La clé est ma fréquence.',
  17: 'Je ne laisse entrer que ce qui vibre à ma hauteur.',
  26: 'Le temps se plie à la puissance de mon intention.',
  31: 'La limite est un outil de forge, pas une prison.',
  32: 'La ligne de temps de l’abondance est déjà active. Autorisez le déploiement.',
  33: 'La force n’est puissance que si elle est dirigée.',
  34: 'L’attraction est une question de résonance. Soyez ce que vous souhaitez attirer.',
  35: 'L’information est un fluide. Ne retenez rien, décodez le mouvement.',
  36: 'Les émotions sont des vagues, vous êtes l’océan. Regardez le reflet sans peur.',
  37: 'La présence est l’unique pouvoir. Vous êtes le centre de votre système.',
  38: 'La rupture est une libération.',
  39: 'Tout est relié. La séparation est l’ultime illusion du Cube.',
  40: 'Rien ne se perd, tout se transmute. La mort de l’ancien est la naissance du Vrai.',
  44: 'Ancrage de la lumière 999. Connexion directe à l’origine éthérique.',
  50: 'Le vide n’est pas une chute, c’est un envol vers le Vrai.',
  58: 'L’intelligence est le pont. La conscience est la source.',
}

export const CARTES = NOMS.map((nom, index) => {
  const numero = index + 1
  return {
    numero,
    nom,
    famille: FAMILLES.find((famille) => numero >= famille.de && numero <= famille.a),
    astre: ASTRES[numero] || null,
    phrase: PHRASES[numero] || null,
  }
})

export function carte(numero) {
  return CARTES[Number(numero) - 1] || null
}

export function imageCarte(numero, taille = 'mini') {
  const fichier = `${String(numero).padStart(2, '0')}.webp`
  return `/images/lignes-de-temps/${taille === 'mini' ? 'mini/' : ''}${fichier}`
}
