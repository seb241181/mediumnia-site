// « Mon paradis intérieur » : déroulé de la séance, texte relu par Sébastien.
// Même écriture que « Le Visage de votre Guide » : [phrase, silence en secondes].
// Le refuge vient toujours en premier. La voix propose, elle n'ordonne pas.
// Jamais de souvenir à revivre, jamais d'enfermement, jamais de guérison promise.
export const PARADIS = [
  {
    id: 'accueil', nom: 'L’accueil', type: 'recit', phrases: [
      ['Bienvenue.', 2],
      ['Installez-vous à votre façon. Posez le téléphone sur vous, une main juste à côté.', 4],
      ['Vous pouvez laisser vos yeux se fermer, maintenant ou dans un instant.', 4],
      ['Il n’y a rien à réussir ici. Ce qui vient est juste. Ce qui ne vient pas est juste aussi.', 4],
      ['Quand une phrase résonne en vous, touchez l’écran, n’importe où.', 3],
      ['Et si quelque chose vous dérange, laissez votre doigt appuyé. Je vous ramène aussitôt.', 3],
    ],
  },
  // L'immersion : souffle, corps, racines, sentier. D'après les méditations de
  // Sébastien. Aucune retenue du souffle : la personne est seule.
  {
    id: 'souffle', nom: 'Le souffle', type: 'recit', phrases: [
      ['Remarquez votre souffle, sans le changer.', 6],
      ['L’air entre, un peu plus frais. L’air ressort, un peu plus tiède.', 7],
      ['Vous entendez cette voix. Vous sentez votre corps, là où il est posé. Et quelque chose en vous commence à se reposer.', 7],
      ['Maintenant, inspirez doucement, par le nez.', 4.5],
      ['Et soufflez, longuement, par la bouche.', 7.5],
      ['Encore. Inspirez, sans forcer.', 4.5],
      ['Et soufflez, plus lentement. Laissez partir un peu de votre journée.', 8],
      ['Une dernière fois. Inspirez.', 4.5],
      ['Et soufflez, jusqu’au bout.', 9],
      ['Voilà. Maintenant, votre souffle fait tout seul. Vous pouvez le laisser faire.', 7],
    ],
  },
  {
    id: 'corps', nom: 'Le corps se pose', type: 'recit', phrases: [
      ['Votre visage a le droit de se reposer. Votre front devient lisse.', 6.5],
      ['Vos paupières peuvent devenir lourdes, ou légères. Comme elles le veulent.', 6.5],
      ['Votre mâchoire se desserre, un tout petit peu.', 6],
      ['Votre nuque se relâche. Vos épaules descendent, à peine. Et c’est déjà beaucoup.', 7],
      ['Cette détente coule le long de vos bras, jusqu’au bout de vos doigts.', 7],
      ['Votre poitrine s’ouvre. Votre ventre se relâche, à son rythme.', 7],
      ['Et cela continue, dans vos hanches, dans vos jambes, jusque dans vos pieds.', 8],
      ['Peut-être qu’une partie de vous est plus détendue que les autres. Laissez-la leur montrer le chemin.', 9],
    ],
  },
  {
    id: 'racines', nom: 'Les racines', type: 'recit', phrases: [
      ['Sentez tout ce qui vous porte. Le siège, le lit, le sol. Vous n’avez plus rien à tenir.', 7],
      ['Sous vos pieds, imaginez de fines racines de lumière.', 6],
      ['Elles descendent dans la terre, doucement, sans effort. Plus bas. Et encore un peu plus bas.', 8],
      ['Ce qui est trop lourd peut descendre avec elles. La terre sait quoi en faire.', 8],
      ['Et une chaleur tranquille remonte vers vous. Par vos pieds. Vos jambes. Votre ventre. Jusqu’à votre cœur.', 10],
    ],
  },
  {
    id: 'sentier', nom: 'Le sentier', type: 'recit', phrases: [
      ['Devant vous, un sentier apparaît. Il descend en pente douce, dans une lumière de fin de journée.', 6],
      ['Je vais compter de cinq à un. À chaque nombre, vous pouvez faire un pas, et descendre un peu plus loin en vous.', 5],
      ['Cinq. Les bruits autour de vous sont encore là, et ils n’ont plus d’importance.', 7],
      ['Quatre. Vos pensées passent, comme des nuages. Vous n’avez pas à les suivre.', 7],
      ['Trois. Vos pas ralentissent. Le temps aussi.', 7.5],
      ['Deux. Plus vous avancez, plus c’est calme. Et plus c’est calme, plus vous vous sentez bien.', 8],
      ['Un. Tout est lent. Tout est doux. Vous y êtes.', 10],
    ],
  },
  {
    id: 'refuge', type: 'question', titre: 'Votre refuge', plusieurs: 2,
    intro: [['Au bout du sentier, il y a un endroit où vous vous sentez bien. Vous le connaissez peut-être. Ou vous l’inventez, maintenant.', 6], ['Laissez-le venir. À quoi ressemble-t-il ?', 6], ['Quand l’un de ces lieux est le vôtre, touchez l’écran, doucement.', 3.5]],
    options: [
      { valeur: 'jardin', dire: 'Un jardin.', nom: 'Un jardin' },
      { valeur: 'plage', dire: 'Une plage.', nom: 'Une plage' },
      { valeur: 'foret', dire: 'Une forêt claire.', nom: 'Une forêt claire' },
      { valeur: 'prairie', dire: 'Une prairie, en montagne.', nom: 'Une prairie en montagne' },
      { valeur: 'maison', dire: 'Une maison, pleine de lumière.', nom: 'Une maison lumineuse' },
    ],
  },
  {
    id: 'presence', nom: 'Vous y êtes', type: 'recit', phrases: [
      ['Regardez autour de vous. Ici, tout est ouvert. Vous pouvez entrer, sortir, rester.', 6],
      ['Voyez la lumière. Sentez l’air sur votre peau.', 7],
      ['Écoutez. Peut-être un bruit d’eau, un oiseau. Ou un grand silence, très doux.', 7],
      ['Cet endroit est à vous. Rien ne presse.', 6],
      ['Si vous le souhaitez, posez une main sur votre cœur. Laissez-la sentir ce calme.', 8],
    ],
  },
  {
    id: 'guide', nom: 'Votre guide', type: 'recit', phrases: [
      ['Une présence bienveillante vous rejoint. Elle s’arrête à la distance qui vous convient.', 7],
      ['Elle ne vous demande rien. Elle est simplement là, avec vous.', 8],
    ],
  },
  {
    id: 'frein', type: 'question', titre: 'Ce qui vous freine',
    intro: [['Il y a peut-être quelque chose que vous portez depuis longtemps. Pas besoin de savoir quoi, ni pourquoi.', 5], ['Laissez-le devenir une petite image, posée devant vous. Qu’est-ce que c’est ?', 5]],
    options: [
      { valeur: 'pierre', dire: 'Une pierre.', nom: 'Une pierre' },
      { valeur: 'sac', dire: 'Un sac, trop lourd.', nom: 'Un sac trop lourd' },
      { valeur: 'voile', dire: 'Un voile léger.', nom: 'Un voile' },
      { valeur: 'porte', dire: 'Une petite porte.', nom: 'Une petite porte' },
      { valeur: 'rien', dire: 'Ou rien, aujourd’hui. Et c’est très bien.', nom: 'Rien aujourd’hui' },
    ],
  },
  {
    id: 'droits', type: 'question', titre: 'J’ai le droit', plusieurs: 8, silence: 6.5,
    intro: [['Voici quelques phrases. Répétez-les dans votre tête, si vous en avez envie.', 2.5], ['Et touchez l’écran, chaque fois que l’une d’elles est pour vous.', 4]],
    options: [
      { valeur: 'reposer', dire: 'J’ai le droit de me reposer.' },
      { valeur: 'redresser', dire: 'J’ai le droit de me redresser.' },
      { valeur: 'poser', dire: 'J’ai le droit de poser ce qui est trop lourd.' },
      { valeur: 'non', dire: 'J’ai le droit de dire non.' },
      { valeur: 'aide', dire: 'J’ai le droit de demander de l’aide.' },
      { valeur: 'moi', dire: 'J’ai le droit d’être moi.' },
      { valeur: 'rythme', dire: 'J’ai le droit d’aller à mon rythme.' },
      { valeur: 'attendre', dire: 'Et j’ai aussi le droit d’attendre.', nom: 'J’ai le droit d’attendre.' },
    ],
  },
  {
    id: 'pas', type: 'question', titre: 'Un tout petit pas', si: (r) => r.frein !== 'rien',
    intro: [['Regardez à nouveau ce qui vous freine. Vous n’avez pas à le faire disparaître.', 5], ['Un tout petit changement suffit. Lequel vous ferait du bien ?', 5]],
    options: [
      { valeur: 'poser', dire: 'Le poser, à côté de vous.', nom: 'Le poser à côté de moi' },
      { valeur: 'confier', dire: 'Le confier à votre guide.', nom: 'Le confier à mon guide' },
      { valeur: 'lumiere', dire: 'Laisser entrer un peu de lumière.', nom: 'Laisser entrer la lumière' },
      { valeur: 'attendre', dire: 'Le laisser là, pour aujourd’hui.', nom: 'Le laisser là aujourd’hui' },
    ],
  },
  {
    id: 'paradis', nom: 'Votre paradis', type: 'recit', phrases: [
      ['Et maintenant, laissez votre regard revenir vers ce lieu.', 5],
      ['Quelque chose a peut-être changé. Une couleur, un peu plus vive. Un chemin que vous n’aviez pas vu.', 8],
      ['Vous vous redressez, à votre façon. Et votre guide est à vos côtés.', 9],
      ['Regardez bien. C’est votre paradis intérieur. Vous en connaissez maintenant le chemin.', 9],
      ['Gardez une image. Une seule. Celle que vous aimeriez revoir.', 12],
    ],
  },
  {
    id: 'cadeau', type: 'question', titre: 'Ce que vous rapportez',
    intro: [['Que ramenez-vous avec vous ?', 5]],
    options: [
      { valeur: 'calme', dire: 'Du calme.', nom: 'Du calme' },
      { valeur: 'courage', dire: 'Du courage.', nom: 'Du courage' },
      { valeur: 'douceur', dire: 'De la douceur.', nom: 'De la douceur' },
      { valeur: 'joie', dire: 'De la joie.', nom: 'De la joie' },
    ],
  },
  {
    id: 'retour', nom: 'Le retour', type: 'recit', phrases: [
      ['Remerciez votre guide, à votre manière. Et remerciez-vous, aussi.', 7],
      ['Quand vous en aurez envie, posez une main sur votre cœur, respirez, et revenez ici.', 6],
      ['Aujourd’hui, vous avez fait un pas. Il est à vous.', 7],
      ['Le sentier vous ramène, tranquillement. Je vais compter de un à cinq.', 4],
      ['Un. Votre souffle devient plus ample.', 4],
      ['Deux. Vous sentez le sol, le siège, sous vous.', 4],
      ['Trois. Vos mains et vos pieds se réveillent. Étirez-vous, si vous en avez envie.', 5],
      ['Quatre. Vous retrouvez les bruits autour de vous. La pièce. Le moment présent.', 4],
      ['Cinq. Vous êtes là, pleinement. Ouvrez les yeux, quand vous le souhaitez.', 4],
      ['Et prenez votre temps avant de vous lever.', 1.5],
    ],
  },
]

// Ce que la personne retrouve en ouvrant les yeux : seulement ce qu'elle a touché.
export function bilanParadis(r) {
  const refuge = (r.refuge || []).map((v) => ({ jardin: 'un jardin', plage: 'une plage', foret: 'une forêt claire', prairie: 'une prairie en montagne', maison: 'une maison pleine de lumière' }[v])).filter(Boolean)
  const poids = { pierre: 'cette pierre', sac: 'ce sac trop lourd', voile: 'ce voile', porte: 'cette petite porte' }[r.frein] || 'ce qui vous freinait'
  const pas = { poser: `Vous avez posé ${poids} à côté de vous.`, confier: `Vous avez confié ${poids} à votre guide.`, lumiere: 'Vous avez laissé entrer un peu de lumière.', attendre: `Vous avez laissé ${poids} là, pour aujourd’hui. C’est juste aussi.` }[r.pas]
  const cadeau = { calme: 'du calme', courage: 'du courage', douceur: 'de la douceur', joie: 'de la joie' }[r.cadeau]
  const droits = PARADIS.find((e) => e.id === 'droits').options.filter((o) => r.droits?.includes(o.valeur)).map((o) => o.nom || o.dire)
  return {
    recit: [refuge.length && `Votre refuge : ${refuge.join(' et ')}.`, pas, cadeau && `Vous rapportez ${cadeau}.`].filter(Boolean),
    droits,
  }
}
