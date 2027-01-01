import { sourceFrom, withoutTracking } from '../../lib/campaignOptions.js'

// Appels au serveur et mémoire de l'onglet. Rien n'est envoyé à Facebook, Instagram,
// TikTok ou Google : aucun pixel, aucun script tiers. L'origine de la visite est lue
// dans l'adresse, réduite à un nom de réseau, puis retirée de l'adresse.
const KEY = 'mediumia_enveloppe'
const URL_API = '/api/rdv-config?campaignAction='

export function memory() {
  try { return JSON.parse(sessionStorage.getItem(KEY)) || {} } catch { return {} }
}
export function remember(patch) {
  try { sessionStorage.setItem(KEY, JSON.stringify({ ...memory(), ...patch })) } catch { /* navigation privée stricte */ }
}

// À l'arrivée : origine, lien personnel éventuel, adresse nettoyée.
export function readArrival(location = window.location, history = window.history) {
  const params = new URLSearchParams(location.search)
  const known = memory()
  const source = params.has('utm_source') || !known.source ? sourceFrom(params.get('utm_source'), params.get('utm_medium')) : known.source
  const link = location.hash.startsWith('#cadeau=') ? location.hash.slice('#cadeau='.length) : ''
  remember({ source })
  const clean = `${location.pathname}${withoutTracking(location.search)}`
  if (link || clean !== `${location.pathname}${location.search}`) history.replaceState(null, '', clean)
  return { source, link }
}

let demo = null
async function call(action, { body, query = '', token = '' } = {}) {
  if (demo) return demo(action, body)
  const response = await fetch(`${URL_API}${action}${query}`, body
    ? { method: 'POST', headers: { 'Content-Type': 'application/json', ...(token ? { Authorization: `Bearer ${token}` } : {}) }, body: JSON.stringify(body) }
    : { cache: 'no-store' })
  const data = response.status === 204 ? {} : await response.json().catch(() => ({}))
  if (!response.ok) throw Object.assign(new Error(data.error || 'unavailable'), { text: data.message })
  // Site d'essai sans base : démonstration, jamais sur mediumia.fr.
  if (action === 'current' && data.configured === false && window.location.hostname.endsWith('.vercel.app')) {
    demo = (await import('./demo.js')).demoCall
    return demo(action, body)
  }
  return data
}

export const loadCampaign = (slug) => call('current', { query: slug ? `&slug=${encodeURIComponent(slug)}` : '' })
export const requestLink = (body) => call('code', { body })
export const joinWaitlist = (body) => call('wait', { body })

// Un bouton touché très vite après l'arrivée : on patiente un instant, une seule fois.
async function patiently(attempt) {
  try { return await attempt() } catch (error) {
    if (error.message !== 'too_fast') throw error
    await new Promise((resolve) => setTimeout(resolve, 1200))
    return attempt()
  }
}
export const claimGift = (body) => patiently(() => call('claim', { body }))
export const claimWithAccount = (body, token) => patiently(() => call('account', { body, token }))


// Une fois par visite et par campagne. Jamais bloquant.
export function countOnce(slug, type, source) {
  const key = `${type}:${slug}`
  const known = memory()
  if (known[key]) return
  remember({ [key]: 1 })
  call('event', { body: { slug, type, source } }).catch(() => {})
}
