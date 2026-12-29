// « Le Visage de votre Guide » : déroulé de la séance et règles, sans interface
// (testable). La personne garde les yeux fermés : la voix propose, un toucher
// n'importe où sur l'écran veut dire « oui ». Rien ne part pendant la séance.

// Une phrase = [texte lu, silence en secondes après la phrase].
// « plusieurs » : nombre de réponses possibles ; la voix continue après la première.
// Le fichier scripts/visage-guide/voix.py lit ce déroulé pour fabriquer les voix.
export const ETAPES = [
  {
    id: 'accueil', nom: 'L’accueil', type: 'recit', phrases: [
      ['Bienvenue.', 2],
      ['Installez-vous confortablement. Gardez le téléphone dans votre main, un doigt posé près de l’écran.', 3],
      ['Et laissez vos yeux se fermer, doucement.', 4],
      ['Vous n’avez plus rien à regarder. Plus rien à réussir. Juste cette voix, et votre souffle.', 4],
      ['Inspirez lentement par le nez.', 4],
      ['Et relâchez, longuement.', 5.5],
      ['Encore. Inspirez.', 4],
      ['Et en relâchant, laissez vos épaules descendre.', 5],
      ['Dans un instant, je vous poserai quelques questions. Laissez d’abord venir votre ressenti, sans chercher.', 2],
      ['Puis je vous proposerai des réponses, une par une. Quand l’une d’elles résonne en vous, touchez l’écran, n’importe où.', 2.5],
      ['Si quelque chose vous dérange, ouvrez les yeux. Ou laissez votre doigt appuyé sur l’écran : je vous ramène aussitôt.', 3],
      ['Vous percevrez peut-être des détails dont je ne parle pas. Gardez-les. À la fin, vous pourrez tous les ajouter.', 2],
    ],
  },
  {
    id: 'essai', nom: 'L’essai', type: 'question', intro: [['Essayez maintenant. Touchez l’écran.', 0]],
    options: [{ valeur: 'ok', dire: null, silence: 7 }],
  },
  {
    id: 'descente', nom: 'La descente', type: 'recit', phrases: [
      ['Très bien. Et si rien ne vient à une question, laissez-la passer. C’est juste aussi.', 4],
      ['Maintenant, laissez le calme descendre en vous, comme une chaleur douce.', 4],
      ['Il glisse sur votre front. Vos paupières deviennent lourdes, agréablement lourdes.', 4.5],
      ['Votre mâchoire se desserre. Votre nuque se relâche. Vos épaules aussi.', 4.5],
      ['Le calme coule le long de vos bras, jusqu’au bout de vos doigts.', 4.5],
      ['Et plus vous écoutez cette voix, plus vous vous sentez calme. Et plus vous êtes calme, plus vos ressentis deviennent clairs.', 5],
      ['Devant vous, un escalier de lumière. Cinq marches, qui descendent vers un lieu à vous.', 4],
      ['Cinq. Votre souffle ralentit.', 4],
      ['Quatre. Les bruits autour de vous s’éloignent.', 4],
      ['Trois. Plus rien ne presse.', 4],
      ['Deux. Tout devient doux. Tout devient lent.', 4],
      ['Un. Vous y êtes. Un lieu doux, ouvert, où rien ne vous retient.', 5],
    ],
  },
  {
    id: 'lieu', type: 'question', titre: 'Le lieu', plusieurs: 2,
    intro: [['Autour de vous, un paysage se dessine, peu à peu. Où êtes-vous ?', 5], ['Si deux lieux se rejoignent, touchez les deux.', 1.5]],
    options: [
      { valeur: 'foret', dire: 'Dans une forêt.', nom: 'La forêt' },
      { valeur: 'mer', dire: 'Au bord de la mer.', nom: 'La mer' },
      { valeur: 'montagne', dire: 'En montagne.', nom: 'La montagne' },
      { valeur: 'etoiles', dire: 'Sous un ciel étoilé.', nom: 'Un ciel étoilé' },
    ],
  },
  {
    id: 'presence', nom: 'La présence', type: 'recit', phrases: [
      ['Sentez l’air de ce lieu sur votre peau. Respirez-le.', 5.5],
      ['Au loin, une lumière dorée apparaît. Elle s’approche, à votre rythme. Elle respire avec vous.', 5.5],
      ['Et dans cette lumière, une présence bienveillante. Peut-être avez-vous l’impression de la connaître depuis toujours.', 7],
    ],
  },
  {
    id: 'cote', type: 'question', titre: 'Sa place', intro: [['La voilà, tout près maintenant. Où la ressentez-vous ?', 4.5]],
    options: [
      { valeur: 'gauche', dire: 'À gauche.', nom: 'À votre gauche' },
      { valeur: 'droite', dire: 'À droite.', nom: 'À votre droite' },
      { valeur: 'face', dire: 'Face à vous.', nom: 'Face à vous' },
      { valeur: 'derriere', dire: 'Derrière vous.', nom: 'Derrière vous' },
    ],
  },
  {
    id: 'forme', type: 'question', titre: 'Sa présence', intro: [['Laissez-la prendre forme, sans rien forcer. Qui est là ?', 5.5]],
    options: [
      { valeur: 'femme', dire: 'Une femme.', nom: 'Une femme' },
      { valeur: 'homme', dire: 'Un homme.', nom: 'Un homme' },
      { valeur: 'lumiere', dire: 'Une lumière, sans visage.', nom: 'Une lumière' },
    ],
  },
  {
    id: 'age', type: 'question', titre: 'Son âge', saufLumiere: true, intro: [['Et tandis que vous respirez, son âge se laisse deviner.', 5]],
    options: [
      { valeur: 'jeune', dire: 'Plutôt jeune.', nom: 'Plutôt jeune' },
      { valeur: 'mur', dire: 'D’âge mûr.', nom: 'D’âge mûr' },
      { valeur: 'age', dire: 'D’un grand âge.', nom: 'D’un grand âge' },
    ],
  },
  {
    id: 'vetement', type: 'question', titre: 'Son vêtement', saufLumiere: true, intro: [['Regardez sa silhouette. Que porte cette présence ?', 5]],
    options: [
      { valeur: 'tunique', dire: 'Une tunique simple.', nom: 'Une tunique' },
      { valeur: 'robe', dire: 'Une longue robe.', nom: 'Une longue robe' },
      { valeur: 'cape', dire: 'Une cape, avec une capuche.', nom: 'Une cape à capuche' },
      { valeur: 'plumes', dire: 'Des plumes, ou des parures.', nom: 'Des plumes, des parures' },
    ],
  },
  {
    id: 'cheveux', type: 'question', titre: 'Ses cheveux', saufLumiere: true, intro: [['Elle s’approche encore. Vous percevez ses cheveux.', 5]],
    options: [
      { valeur: 'longs-bruns', dire: 'Longs, et bruns.', nom: 'Longs et bruns' },
      { valeur: 'longs-clairs', dire: 'Longs, et clairs.', nom: 'Longs et clairs' },
      { valeur: 'courts-bruns', dire: 'Courts, et bruns.', nom: 'Courts et bruns' },
      { valeur: 'courts-clairs', dire: 'Courts, et clairs.', nom: 'Courts et clairs' },
      { valeur: 'blancs', dire: 'Blancs, ou argentés.', nom: 'Blancs ou argentés' },
      { valeur: 'voile', dire: 'Cachés, sous un voile.', nom: 'Cachés sous un voile' },
    ],
  },
  {
    id: 'barbe', type: 'question', titre: 'Sa barbe', seulementHomme: true, intro: [['Son visage devient plus net. Porte-t-il une barbe ?', 4.5]],
    options: [
      { valeur: 'longue', dire: 'Une longue barbe.', nom: 'Une longue barbe' },
      { valeur: 'courte', dire: 'Une barbe courte.', nom: 'Une barbe courte' },
      { valeur: 'sans', dire: 'Pas de barbe.', nom: 'Pas de barbe' },
    ],
  },
  {
    id: 'yeux', type: 'question', titre: 'Ses yeux', saufLumiere: true, intro: [['Maintenant, ses yeux. Ils se posent sur vous, avec bonté.', 5]],
    options: [
      { valeur: 'marron', dire: 'Marron.', nom: 'Marron' },
      { valeur: 'bleus', dire: 'Bleus.', nom: 'Bleus' },
      { valeur: 'verts', dire: 'Verts.', nom: 'Verts' },
      { valeur: 'clairs', dire: 'Très clairs, presque lumineux.', nom: 'Très clairs' },
    ],
  },
  {
    id: 'regard', type: 'question', titre: 'Votre ressenti', plusieurs: 2,
    intro: [['Quelque chose passe, de son cœur au vôtre. Que ressentez-vous ?', 5.5], ['Si deux ressentis viennent, touchez les deux.', 1.5]],
    options: [
      { valeur: 'tendresse', dire: 'De la tendresse.', nom: 'De la tendresse' },
      { valeur: 'force', dire: 'De la force.', nom: 'De la force' },
      { valeur: 'joie', dire: 'De la joie.', nom: 'De la joie' },
      { valeur: 'paix', dire: 'De la paix.', nom: 'De la paix' },
    ],
  },
  {
    id: 'couleur', type: 'question', titre: 'Sa couleur', intro: [['Une couleur vous enveloppe, ensemble. Laissez-la venir.', 5]],
    options: [
      { valeur: 'dore', dire: 'Du doré.', nom: 'Doré' },
      { valeur: 'blanc', dire: 'Du blanc.', nom: 'Blanc' },
      { valeur: 'bleu', dire: 'Du bleu.', nom: 'Bleu' },
      { valeur: 'vert', dire: 'Du vert.', nom: 'Vert' },
      { valeur: 'violet', dire: 'Du violet.', nom: 'Violet' },
      { valeur: 'rose', dire: 'Du rose.', nom: 'Rose' },
    ],
  },
  {
    id: 'retour', nom: 'Le retour', type: 'recit', phrases: [
      ['Restez un instant avec cette présence. Rien à demander. Juste être là, ensemble.', 9],
      ['Si un détail vous vient, un objet, un parfum, un mot, gardez-le. Vous l’ajouterez dans un instant.', 14],
      ['Remerciez-la, à votre manière.', 6],
      ['Maintenant, vous remontez l’escalier de lumière, en gardant ce calme avec vous.', 3.5],
      ['Un. Votre souffle devient plus ample.', 3.5],
      ['Deux. Vous sentez le sol, le siège, sous vous.', 3.5],
      ['Trois. Vos mains et vos pieds se réveillent.', 3.5],
      ['Quatre. Vous retrouvez les bruits autour de vous.', 3.5],
      ['Cinq. Vous êtes là, pleinement. Quand vous le souhaitez, ouvrez les yeux.', 2],
    ],
  },
]

// Un doigt laissé appuyé, n'importe où : la séance s'arrête et cette voix ramène
// la personne au moment présent. Elle n'interprète rien de ce qui a été vu.
export const APAISER = {
  id: 'apaiser', nom: 'L’arrêt en douceur (seulement si le doigt reste appuyé)', type: 'recit', phrases: [
    ['D’accord. On s’arrête ici, tout simplement.', 2.5],
    ['Vous pouvez ouvrir les yeux dès maintenant.', 3.5],
    ['Ce que vous avez vu est une image. Vous pouvez la laisser s’éloigner.', 4],
    ['Sentez vos pieds, bien posés. Sentez ce qui vous porte.', 5],
    ['Serrez doucement vos mains. Et relâchez.', 5],
    ['Regardez autour de vous. Trouvez trois objets, et nommez-les dans votre tête.', 9],
    ['Inspirez. Et soufflez, longuement.', 6],
    ['Vous êtes ici, maintenant. Vous avez bien fait de vous arrêter.', 1.5],
  ],
}

// Silence laissé après chaque proposition pour ressentir, puis toucher.
export const SILENCE_CHOIX = 4.5
// Un toucher juste après l'annonce suivante appartient encore à la précédente.
export const TOLERANCE = 0.7

export const QUESTIONS = ETAPES.filter((e) => e.type === 'question' && e.titre)

export function etapesPour(reponses, etapes = ETAPES) {
  return etapes.filter((e) => !(e.si && !e.si(reponses)) && !(e.saufLumiere && reponses.forme === 'lumiere') && !(e.seulementHomme && reponses.forme !== 'homme'))
}

// Étape qui suit, selon ce qui a déjà été ressenti (null à la fin).
export function etapeSuivante(id, reponses, etapes = ETAPES) {
  const liste = etapesPour(reponses, etapes)
  return liste[liste.findIndex((e) => e.id === id) + 1] || null
}

// À quelle proposition correspond un toucher à la seconde « t » du fichier ?
// reperes : [{ valeur, debut }] dans l'ordre d'écoute. Avant la première
// proposition, le toucher ne compte pas : la voix n'a encore rien proposé.
// dejaChoisis : quand deux réponses sont possibles, un second toucher rapide
// vise la proposition en cours, pas celle déjà retenue.
export function choixAuToucher(reperes, t, dejaChoisis = []) {
  let choisi = null; let enCours = null
  reperes.forEach((r, i) => { if (t >= r.debut) enCours = r.valeur; if (t >= r.debut + (i ? TOLERANCE : 0)) choisi = r.valeur })
  if (dejaChoisis.includes(choisi)) choisi = enCours
  return dejaChoisis.includes(choisi) ? null : choisi
}

const liste = (v) => (Array.isArray(v) ? v : v ? [v] : [])
const enumerer = (mots) => (mots.length < 2 ? mots.join('') : `${mots.slice(0, -1).join(', ')} et ${mots.at(-1)}`)
export const lieuxDe = (r) => liste(r.lieu)

export function nomChoix(id, valeur) {
  return QUESTIONS.find((q) => q.id === id)?.options.find((o) => o.valeur === valeur)?.nom || 'Je ne sais pas'
}

function phraseLieu(lieux) {
  const terre = ['foret', 'mer', 'montagne'].filter((l) => lieux.includes(l))
  const ciel = lieux.includes('etoiles') ? 'sous un ciel étoilé' : ''
  if (terre.length > 1) return `entre ${terre.map((l) => ({ foret: 'la forêt', mer: 'la mer', montagne: 'la montagne' }[l])).join(' et ')}`
  return [{ foret: 'dans une forêt', mer: 'au bord de la mer', montagne: 'en montagne' }[terre[0]], ciel].filter(Boolean).join(', ')
}

// Le texte sous le portrait reprend seulement ce que la personne a ressenti.
// Aucun message inventé, aucune prédiction, aucun nom de défunt.
export function recitPortrait(r) {
  const lumiere = r.forme === 'lumiere'
  const homme = r.forme === 'homme'
  const age = lumiere ? '' : { jeune: ' plutôt jeune', mur: ' d’âge mûr', age: homme ? ' très âgé' : ' très âgée' }[r.age] || ''
  const qui = lumiere ? 'une lumière, sans visage' : r.forme === 'femme' ? 'une femme' : homme ? 'un homme' : 'une présence'
  const phrases = [`Vous avez ressenti ${qui}${age}${{ gauche: ', à votre gauche', droite: ', à votre droite', face: ', face à vous', derriere: ', derrière vous' }[r.cote] || ''}.`]
  const vu = lumiere ? [] : [
    { tunique: 'une tunique', robe: 'une longue robe', cape: 'une cape à capuche', plumes: 'des plumes ou des parures' }[r.vetement],
    { 'longs-bruns': 'des cheveux longs et bruns', 'longs-clairs': 'des cheveux longs et clairs', 'courts-bruns': 'des cheveux courts et bruns', 'courts-clairs': 'des cheveux courts et clairs', blancs: 'des cheveux blancs ou argentés', voile: 'un voile sur ses cheveux' }[r.cheveux],
    homme && { longue: 'une longue barbe', courte: 'une barbe courte' }[r.barbe],
    { marron: 'des yeux marron', bleus: 'des yeux bleus', verts: 'des yeux verts', clairs: 'des yeux très clairs' }[r.yeux],
  ].filter(Boolean)
  if (vu.length) phrases.push(`Vous avez perçu ${enumerer(vu)}.`)
  const ressentis = liste(r.regard).map((x) => ({ tendresse: 'de la tendresse', force: 'de la force', joie: 'de la joie', paix: 'de la paix' }[x])).filter(Boolean)
  if (ressentis.length) phrases.push(`Ce qui s’en dégageait pour vous : ${enumerer(ressentis)}.`)
  const couleur = { dore: 'dorée', blanc: 'blanche', bleu: 'bleue', vert: 'verte', violet: 'violette', rose: 'rose' }[r.couleur]
  const lieu = phraseLieu(lieuxDe(r))
  if (couleur && lieu) phrases.push(`Une lumière ${couleur} l’entourait, ${lieu}.`)
  else if (couleur) phrases.push(`Une lumière ${couleur} l’entourait.`)
  else if (lieu) phrases.push(`La rencontre s’est faite ${lieu}.`)
  return phrases
}

// Démonstration : portrait d'exemple le plus proche des réponses.
export function portraitExemple(r) {
  // Pas de visage ressenti : on montre une lumière, on n'invente pas de visage.
  if (r.forme !== 'femme' && r.forme !== 'homme') return 'lumiere'
  const age = ['jeune', 'mur', 'age'].includes(r.age) ? r.age : { 'longs-bruns': 'jeune', 'courts-bruns': 'jeune', blancs: 'age' }[r.cheveux] || 'mur'
  return `${r.forme}-${age}`
}

// Couleurs des décors, de la plus claire à la plus profonde.
const TEINTES = {
  blanc: ['#ffffff', '#eceae2', '#cfcabb', '#8b8573'],
  dore: ['#fdf6e3', '#ecd59a', '#c9a84c', '#8f7327'],
  bleu: ['#eef5fb', '#b9d3ea', '#7ba6cf', '#3f6b98'],
  vert: ['#f0f7ef', '#bcd9bd', '#83b08a', '#44755a'],
  violet: ['#f5f1fb', '#d3c3ea', '#a58bcf', '#69509a'],
  rose: ['#fdf2f3', '#f1c9cf', '#dc9aa6', '#a65f70'],
}
export const teinte = (c) => TEINTES[c] || TEINTES.dore
