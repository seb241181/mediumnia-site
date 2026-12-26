// Invitation aux 3 exercices, choisie sur l'appareil du visiteur à partir de son
// résultat. Rien de ce résultat n'est envoyé : la page promet que les réponses
// ne quittent pas l'appareil.
export const QUIZ_CONSENT_VERSION = 'quiz-3-exercises-v2-2026-12-26'

export const EXERCISES = [
  { id: 'intention', name: 'L’Intention quotidienne', time: 'Quelques minutes par jour, 7 jours', when: 'Dans quelques minutes' },
  { id: 'souffle', name: 'Le Souffle de vérité', time: '15 à 20 minutes', when: 'Dans 2 jours' },
  { id: 'feu', name: 'Feu Rouge / Feu Vert', time: 'Environ 15 minutes', when: 'Dans 4 jours' },
]

const FORMS = {
  V: 'des images intérieures',
  A: 'des mots ou des sons intérieurs',
  S: 'des sensations dans le corps',
  C: 'des idées ou des impressions d’ensemble',
}

const ONE = {
  V: { exercise: 'souffle', title: 'Que faire de ces images qui vous viennent ?', text: 'Vous remarquez surtout des images intérieures. Le Souffle de vérité vous apprend à noter une image telle qu’elle vient, avant de chercher à l’expliquer.' },
  A: { exercise: 'souffle', title: 'Que faire de ces mots qui vous viennent ?', text: 'Vous remarquez surtout des mots ou des sons intérieurs. Le Souffle de vérité vous apprend à noter un mot tel qu’il vient, avant de chercher à l’expliquer.' },
  S: { exercise: 'feu', title: 'Que faire de ces sensations dans votre corps ?', text: 'Vous remarquez surtout des sensations corporelles. Feu Rouge / Feu Vert vous apprend à observer ce que fait votre corps face à un choix, sans en faire un ordre à suivre.' },
  C: { exercise: 'souffle', title: 'Que faire de ces idées qui arrivent d’un coup ?', text: 'Vous remarquez surtout des idées ou des impressions d’ensemble. Le Souffle de vérité vous apprend à séparer ce qui arrive d’un coup de ce que le mental ajoute ensuite.' },
}

export function quizInvitation(result) {
  const { kind, tendencies = [] } = result || {}
  if (kind === 'one' && ONE[tendencies[0]]) return ONE[tendencies[0]]
  if (kind === 'two' && tendencies.length === 2) {
    return { exercise: 'souffle', title: 'Deux portes proches : laquelle s’ouvre en premier ?', text: `Vous remarquez à peu près autant ${FORMS[tendencies[0]]} que ${FORMS[tendencies[1]]}. Le Souffle de vérité se fait en trois essais : vous verrez ce qui se présente d’abord.` }
  }
  if (kind === 'several' || kind === 'undifferentiated') {
    return { exercise: 'souffle', title: 'Plusieurs portes à la fois : par où commencer ?', text: 'Plusieurs formes se présentent à des fréquences proches. Le Souffle de vérité se fait en trois essais : vous pourrez comparer ce qui vient à chaque fois.' }
  }
  if (kind === 'discreet') {
    return { exercise: 'intention', title: 'Et si vous preniez le temps d’observer ?', text: 'Vous remarquez rarement ces expériences, et ce n’est pas un manque. L’Intention quotidienne prend quelques minutes par jour, sans rien chercher d’extraordinaire.' }
  }
  return { exercise: 'intention', title: 'Vous ne savez pas encore ? Commencez par observer', text: 'Certaines réponses restent ouvertes. L’Intention quotidienne vous aide à noter, jour après jour, ce que vous remarquez vraiment.' }
}
