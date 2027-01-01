// Démonstration, chargée seulement sur un site d'essai (*.vercel.app) sans base :
// mêmes écrans, données fictives, aucun e-mail, aucun cadeau réel.
// Pour voir les autres états : /enveloppe?etat=upcoming, full, jour, paused ou ended.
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
    // « jour » : la campagne est ouverte mais les enveloppes du jour sont parties.
    const todayFull = asked === 'jour'
    return {
      demo: true, configured: true, start: 'demo',
      campaign: {
        slug: 'enveloppe-des-possibles', name: 'L’Enveloppe des Possibles', state, quota: 300,
        giftTitle: 'Un tirage ChronoSphère complet offert', giftDescription: 'Trois cartes choisies par vos nombres, reliées à votre thème natal et au ciel du moment.',
        message: ['open', 'full'].includes(state) ? MESSAGE : null, startsAt: '2026-12-31T23:00:00Z', endsAt: '2027-01-07T23:00:00Z',
        waitlist: true, todayFull, reopensAt: todayFull ? new Date(Math.floor(Date.now() / 86_400_000) * 86_400_000 + 86_400_000).toISOString() : null,
        appearance: { palette: params.get('palette') || 'nuit', seal: params.get('sceau') || 'chronosphere', particles: 'douces', intro: 'Une enveloppe vous attend.', openLabel: 'Ouvrir l’enveloppe' },
      },
    }
  }
  if (['code', 'wait'].includes(action) && !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(String(body.email).trim())) refuse('invalid_email', 'Vérifiez votre adresse e-mail.')
  if (action === 'claim') return { outcome: 'granted', url: '/chronosphere' }
  return { ok: true }
}
