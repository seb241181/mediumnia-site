// « Le Visage de votre Guide » : déroulé de la séance et règles, sans interface
// (testable). La personne garde les yeux fermés : la voix propose, un toucher
// n'importe où sur l'écran veut dire « oui ». Rien n'est envoyé ni enregistré.

// Une phrase = [texte lu, silence en secondes après la phrase].
// Le fichier scripts/visage-guide/voix.py lit ce déroulé pour fabriquer les voix.
export const ETAPES = [
  {
    id: 'accueil', type: 'recit', phrases: [
      ['Bienvenue.', 1],
      ['Installez-vous confortablement. Gardez le téléphone dans votre main, le pouce posé près de l’écran.', 2.5],
      ['Fermez doucement les yeux. Vous n’avez plus besoin de regarder.', 3],
      ['Inspirez lentement par le nez.', 3.5],
      ['Et relâchez.', 4.5],
      ['Encore une fois. Inspirez.', 3.5],
      ['Et relâchez. Vos épaules descendent. Votre visage se détend.', 4],
      ['Je vais vous poser quelques questions. Laissez d’abord venir votre ressenti.', 1.5],
      ['Puis je vous proposerai des réponses, une par une. Quand l’une d’elles résonne en vous, touchez l’écran, n’importe où.', 1.5],
    ],
  },
  {
    id: 'essai', type: 'question', intro: ['Essayez maintenant. Touchez l’écran.', 0],
    options: [{ valeur: 'ok', dire: null, silence: 7 }],
  },
  {
    id: 'voyage', type: 'recit', phrases: [
      ['Très bien. Si rien ne vient à une question, ne touchez pas. C’est juste aussi.', 3],
      ['Imaginez maintenant une lumière dorée, devant vous. Elle est douce. Elle s’approche à votre rythme.', 5],
      ['Rien ne presse. Vous respirez calmement.', 4.5],
      ['Dans cette lumière, laissez venir une présence bienveillante.', 7],
    ],
  },
  {
    id: 'cote', type: 'question', titre: 'Sa place', intro: ['De quel côté la ressentez-vous ?', 4],
    options: [
      { valeur: 'gauche', dire: 'À gauche.', nom: 'À votre gauche' },
      { valeur: 'droite', dire: 'À droite.', nom: 'À votre droite' },
      { valeur: 'face', dire: 'Face à vous.', nom: 'Face à vous' },
    ],
  },
  {
    id: 'forme', type: 'question', titre: 'Sa présence', intro: ['Laissez cette présence prendre forme. Qui est là ?', 5],
    options: [
      { valeur: 'femme', dire: 'Une femme.', nom: 'Une femme' },
      { valeur: 'homme', dire: 'Un homme.', nom: 'Un homme' },
      { valeur: 'lumiere', dire: 'Une lumière, sans visage.', nom: 'Une lumière' },
    ],
  },
  {
    id: 'age', type: 'question', titre: 'Son âge', saufLumiere: true, intro: ['Quel âge ressentez-vous ?', 4],
    options: [
      { valeur: 'jeune', dire: 'Plutôt jeune.', nom: 'Plutôt jeune' },
      { valeur: 'mur', dire: 'D’âge mûr.', nom: 'D’âge mûr' },
      { valeur: 'age', dire: 'Très âgé.', nom: 'D’un grand âge' },
    ],
  },
  {
    id: 'regard', type: 'question', titre: 'Ce qui se dégage', intro: ['Approchez-vous encore un peu. Que ressentez-vous en sa présence ?', 5],
    options: [
      { valeur: 'tendresse', dire: 'De la tendresse.', nom: 'De la tendresse' },
      { valeur: 'force', dire: 'De la force.', nom: 'De la force' },
      { valeur: 'joie', dire: 'De la joie.', nom: 'De la joie' },
      { valeur: 'paix', dire: 'De la paix.', nom: 'De la paix' },
    ],
  },
  {
    id: 'couleur', type: 'question', titre: 'Sa couleur', intro: ['Une couleur l’entoure. Laissez-la venir à vous.', 5],
    options: [
      { valeur: 'dore', dire: 'Du doré.', nom: 'Doré' },
      { valeur: 'bleu', dire: 'Du bleu.', nom: 'Bleu' },
      { valeur: 'vert', dire: 'Du vert.', nom: 'Vert' },
      { valeur: 'violet', dire: 'Du violet.', nom: 'Violet' },
      { valeur: 'rose', dire: 'Du rose.', nom: 'Rose' },
    ],
  },
  {
    id: 'lieu', type: 'question', titre: 'Le lieu', intro: ['Laissez apparaître le lieu qui vous entoure. Où êtes-vous ?', 5],
    options: [
      { valeur: 'foret', dire: 'Dans une forêt.', nom: 'Une forêt' },
      { valeur: 'mer', dire: 'Au bord de la mer.', nom: 'Le bord de mer' },
      { valeur: 'montagne', dire: 'En montagne.', nom: 'La montagne' },
      { valeur: 'etoiles', dire: 'Sous un ciel étoilé.', nom: 'Un ciel étoilé' },
    ],
  },
  {
    id: 'retour', type: 'recit', phrases: [
      ['Restez un instant avec cette présence.', 6],
      ['Si un mot, un prénom ou un détail vous vient, gardez-le précieusement.', 14],
      ['Remerciez-la, à votre manière.', 5],
      ['Revenez doucement. Sentez vos mains, vos pieds, le téléphone contre vos doigts.', 4],
      ['Inspirez profondément.', 4],
      ['Quand vous le souhaitez, ouvrez les yeux.', 1.5],
    ],
  },
]

// Silence laissé après chaque proposition pour ressentir, puis toucher.
export const SILENCE_CHOIX = 4.5
// Un toucher juste après l'annonce suivante appartient encore à la précédente.
export const TOLERANCE = 0.7

export const QUESTIONS = ETAPES.filter((e) => e.type === 'question' && e.titre)

export function etapesPour(reponses) {
  return ETAPES.filter((e) => !(e.saufLumiere && reponses.forme === 'lumiere'))
}

// Étape qui suit, selon ce qui a déjà été ressenti (null à la fin).
export function etapeSuivante(id, reponses) {
  const liste = etapesPour(reponses)
  return liste[liste.findIndex((e) => e.id === id) + 1] || null
}

// À quelle proposition correspond un toucher à la seconde « t » du fichier ?
// reperes : [{ valeur, debut }] dans l'ordre d'écoute. Avant la première
// proposition, le toucher ne compte pas : la voix n'a encore rien proposé.
export function choixAuToucher(reperes, t) {
  let choisi = null
  reperes.forEach((r, i) => { if (t >= r.debut + (i ? TOLERANCE : 0)) choisi = r.valeur })
  return choisi
}

export function nomChoix(id, valeur) {
  return QUESTIONS.find((q) => q.id === id)?.options.find((o) => o.valeur === valeur)?.nom || 'Je ne sais pas'
}

// Le texte sous le portrait reprend seulement ce que la personne a ressenti.
// Aucun message inventé, aucune prédiction, aucun nom de défunt.
export function recitPortrait(r) {
  const lumiere = r.forme === 'lumiere'
  const homme = r.forme === 'homme'
  const age = lumiere ? '' : { jeune: ' plutôt jeune', mur: ' d’âge mûr', age: homme ? ' très âgé' : ' très âgée' }[r.age] || ''
  const qui = lumiere ? 'une lumière, sans visage' : r.forme === 'femme' ? 'une femme' : homme ? 'un homme' : 'une présence'
  const phrases = [`Vous avez ressenti ${qui}${age}${{ gauche: ', à votre gauche', droite: ', à votre droite', face: ', face à vous' }[r.cote] || ''}.`]
  const regard = { tendresse: 'de la tendresse', force: 'de la force', joie: 'de la joie', paix: 'de la paix' }[r.regard]
  if (regard) phrases.push(`Ce qui s’en dégageait pour vous : ${regard}.`)
  const couleur = { dore: 'dorée', bleu: 'bleue', vert: 'verte', violet: 'violette', rose: 'rose' }[r.couleur]
  const lieu = { foret: 'dans une forêt', mer: 'au bord de la mer', montagne: 'en montagne', etoiles: 'sous un ciel étoilé' }[r.lieu]
  if (couleur && lieu) phrases.push(`Une lumière ${couleur} l’entourait, ${lieu}.`)
  else if (couleur) phrases.push(`Une lumière ${couleur} l’entourait.`)
  else if (lieu) phrases.push(`La rencontre s’est faite ${lieu}.`)
  return phrases
}

// Démonstration : portrait d'exemple le plus proche des réponses.
export function portraitExemple(r) {
  // Pas de visage ressenti : on montre une lumière, on n'invente pas de visage.
  if (r.forme !== 'femme' && r.forme !== 'homme') return 'lumiere'
  const age = ['jeune', 'mur', 'age'].includes(r.age) ? r.age : 'mur'
  return `${r.forme}-${age}`
}

// Couleurs des décors, de la plus claire à la plus profonde.
const TEINTES = {
  dore: ['#fdf6e3', '#ecd59a', '#c9a84c', '#8f7327'],
  bleu: ['#eef5fb', '#b9d3ea', '#7ba6cf', '#3f6b98'],
  vert: ['#f0f7ef', '#bcd9bd', '#83b08a', '#44755a'],
  violet: ['#f5f1fb', '#d3c3ea', '#a58bcf', '#69509a'],
  rose: ['#fdf2f3', '#f1c9cf', '#dc9aa6', '#a65f70'],
}
export const teinte = (c) => TEINTES[c] || TEINTES.dore
