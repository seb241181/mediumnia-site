// Fin du troisième e-mail pour les personnes inscrites depuis le quiz avec le
// consentement v2, qui annonce la Formation, ChronoSphère et l'Oracle.
import { QUIZ_CONSENT_VERSION } from '../src/lib/quizInvitation.js'

export const QUIZ_EMAIL_CONSENT_VERSION_V2 = QUIZ_CONSENT_VERSION
export const QUIZ_EMAIL_SEQUENCE_VERSION_V2 = 'mediumia-3-exercises-v2'

const SITE = 'https://mediumia.fr'
const STEPS = [
  {
    title: 'Apprendre pas à pas',
    text: 'Le Module 1 de la Formation, avec ses exercices et son carnet. Ses 29 € sont déduits si vous choisissez ensuite la formation complète.',
    label: 'Découvrir le Module 1 à 29 €',
    href: `${SITE}/formation?src=story-email#formation-decouverte`,
  },
  {
    title: 'Éclairer un moment de votre vie',
    text: 'ChronoSphère relie trois cartes de mon Oracle à votre thème natal et au ciel du moment. Un éclairage sur vos choix, pas une promesse sur l’avenir.',
    label: 'Découvrir ChronoSphère, 5 € le tirage',
    href: `${SITE}/chronosphere?src=story-email`,
  },
  {
    title: 'Tirer trois cartes, gratuitement',
    text: 'Choisissez trois nombres et recevez une première lecture avec l’Oracle Au-de-l’Âme.',
    label: 'Faire mon tirage offert',
    href: `${SITE}/oracle?src=story-email#tirage-gratuit`,
  },
]
const INTRO = 'Gardez ces trois exercices et refaites-les quand vous voulez. Si vous avez envie de continuer, voici trois chemins.'
const END = 'C’était le dernier e-mail de cette série : vous n’en recevrez pas d’autre.'

export function buildQuizLastStep() {
  const cards = STEPS.map(({ title, text, label, href }, index) => {
    const button = index === 0 ? 'background:#C9A84C;color:#1A1535;' : 'background:#ffffff;color:#1A1535;'
    return `
      <div style="margin:0 0 14px;padding:20px;background:#ffffff;border:1px solid #C9A84C;border-radius:14px;">
        <h3 style="margin:0 0 8px;font-size:18px;line-height:1.35;color:#1a1535;">${title}</h3>
        <p style="margin:0 0 16px;line-height:1.65;color:#4f4962;">${text}</p>
        <a href="${href}" style="display:inline-block;${button}border:1px solid #C9A84C;text-decoration:none;font-weight:700;padding:12px 16px;border-radius:9px;">${label}</a>
      </div>`
  }).join('')
  return {
    html: `
      <h2 style="font-size:21px;margin:34px 0 10px;color:#1a1535;">Et maintenant ?</h2>
      <p style="line-height:1.75;margin:0 0 18px;">${INTRO}</p>${cards}
      <p style="line-height:1.75;margin:20px 0 0;">${END}</p>`,
    text: `ET MAINTENANT ?\n${INTRO}\n\n${STEPS.map((s) => `${s.title.toUpperCase()}\n${s.text}\n${s.label} :\n${s.href}`).join('\n\n')}\n\n${END}`,
  }
}
