// Démonstration, chargée seulement sur un site d'essai (*.vercel.app) sans base :
// mêmes écrans, données fictives, aucun e-mail, aucun cadeau réel. Le code est 123456.
// Pour voir les autres états : /enveloppe?etat=upcoming, full, paused ou ended.
const MESSAGE = `Une nouvelle année s’ouvre devant vous. Et si les possibilités étaient plus nombreuses que vous ne l’imaginiez ?

Pour accompagner vos premiers pas en 2027, Sébastien et moi vous invitons à découvrir ChronoSphère.

Un tirage vous est offert. Prenez le temps d’explorer ce qu’il pourrait éclairer dans votre cheminement.

Lumineuse année 2027.

Lumïa 💫`

const wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms))
const refuse = (error, text) => { throw Object.assign(new Error(error), { text }) }

export async function demoCall(action, body = {}) {
  await wait(350)
  if (action === 'current') {
    const params = new URLSearchParams(window.location.search)
    const asked = params.get('etat')
    const state = ['upcoming', 'full', 'paused', 'ended'].includes(asked) ? asked : 'open'
    return {
      demo: true, configured: true, start: 'demo',
      campaign: {
        slug: 'enveloppe-des-possibles', name: 'L’Enveloppe des Possibles', state, quota: 300,
        giftTitle: 'Un tirage ChronoSphère complet offert', giftDescription: 'Trois cartes choisies par vos nombres, reliées à votre thème natal et au ciel du moment.',
        message: ['open', 'full'].includes(state) ? MESSAGE : null, startsAt: '2026-12-31T23:00:00Z', endsAt: '2027-01-07T23:00:00Z',
        appearance: { palette: params.get('palette') || 'nuit', seal: params.get('sceau') || 'chronosphere', particles: 'douces', intro: 'Une enveloppe vous attend.', openLabel: 'Ouvrir l’enveloppe' },
      },
    }
  }
  if (action === 'code' && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(body.email).trim())) refuse('invalid_email', 'Vérifiez votre adresse e-mail.')
  if (action === 'claim') {
    if (String(body.code).replace(/\D/g, '') !== '123456') refuse('code_invalid', 'Ce code n’est pas valable, ou il a expiré. Vérifiez-le ou demandez-en un nouveau.')
    return { outcome: 'granted', url: '/chronosphere' }
  }
  return { ok: true }
}
