// Réglages d'une campagne, partagés entre la page publique, l'administration et le
// serveur. Sans dépendance. Le serveur revalide tout : rien ne vient du navigateur sans contrôle.

export const CAMPAIGN_PATH = '/enveloppe'

export const PALETTES = {
  nuit: { label: 'Forêt bleu nuit', sky: '#070b22', halo: '#1b2a63', gold: '#d9b65c', light: '#f8e9bd' },
  aurore: { label: 'Forêt violette', sky: '#140a24', halo: '#4a2560', gold: '#e2b08a', light: '#fbe6d6' },
  emeraude: { label: 'Forêt émeraude', sky: '#04140f', halo: '#14493a', gold: '#d6b968', light: '#f4ecc6' },
}
export const SEALS = { chronosphere: 'ChronoSphère', mediumia: 'MediumIA', etoile: 'Étoile', lune: 'Lune' }
export const PARTICLES = { aucune: 'Aucune', douces: 'Douces', intenses: 'Intenses' }
export const DEFAULT_APPEARANCE = { palette: 'nuit', seal: 'chronosphere', particles: 'douces', intro: 'Une enveloppe vous attend.', openLabel: 'Ouvrir l’enveloppe', quotaMessage: '' }

// Messageries proposées dans l'administration. « free » : e-mails par jour de l'offre gratuite.
export const EMAIL_PROVIDERS = { resend: { label: 'Resend', free: 100 }, brevo: { label: 'Brevo', free: 300 } }

const LIMITS = {
  name: [3, 80], giftTitle: [3, 80], giftDescription: [3, 400], message: [10, 2000], intro: [3, 120], openLabel: [3, 40], quotaMessage: [10, 300],
}
const line = (value) => String(value ?? '').replace(/\s+/g, ' ').trim()
const within = (value, [min, max]) => value.length >= min && value.length <= max

export function cleanAppearance(input) {
  const source = input && typeof input === 'object' ? input : {}
  const pick = (options, value, fallback) => (Object.hasOwn(options, String(value)) ? value : fallback)
  const intro = line(source.intro); const openLabel = line(source.openLabel); const quotaMessage = line(source.quotaMessage)
  return {
    palette: pick(PALETTES, source.palette, DEFAULT_APPEARANCE.palette),
    seal: pick(SEALS, source.seal, DEFAULT_APPEARANCE.seal),
    particles: pick(PARTICLES, source.particles, DEFAULT_APPEARANCE.particles),
    intro: within(intro, LIMITS.intro) ? intro : DEFAULT_APPEARANCE.intro,
    openLabel: within(openLabel, LIMITS.openLabel) ? openLabel : DEFAULT_APPEARANCE.openLabel,
    quotaMessage: within(quotaMessage, LIMITS.quotaMessage) ? quotaMessage : '',
  }
}

// Places du jour toutes prises : texte de Sébastien, sinon celui-ci. Il ne promet rien et ne
// donne aucun chiffre ; l'heure de reprise vient de la base.
export const quotaMessage = (campaign) => campaign?.appearance?.quotaMessage
  || `${campaign?.name || 'Cette campagne'} rencontre un très beau succès, et votre visite nous touche beaucoup. Toutes les enveloppes du jour ont déjà été demandées.`

const paris = (ms, options) => new Date(ms).toLocaleString('fr-FR', { timeZone: 'Europe/Paris', ...options })
export function reopenMessage({ reopensAt, endsAt } = {}, now = Date.now()) {
  const at = Date.parse(reopensAt)
  if (Number.isNaN(at)) return Date.parse(endsAt) - now < 86_400_000 ? 'C’était la dernière journée de cette campagne. Merci d’être venu jusqu’ici.' : ''
  const date = (ms) => paris(ms, { day: 'numeric', month: 'numeric', year: 'numeric' })
  const when = date(at) === date(now) ? 'aujourd’hui' : 'demain'
  const hour = paris(at, { hour: 'numeric', minute: '2-digit' }).replace(/^0?(\d+):(\d+)$/, (_, h, m) => (m === '00' ? `${h} h` : `${h} h ${m}`))
  return `De nouvelles enveloppes s’ouvriront ${when} à partir de ${hour}, dans la limite des cadeaux disponibles.`
}

const DAY = /^\d{4}-\d{2}-\d{2}$/
const realDay = (value) => DAY.test(value) && new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value
const whole = (value) => (/^\d{1,7}$/.test(String(value ?? '').trim()) ? Number(value) : NaN)

// { campaign } ou { error: code }. Les dates sont des jours de Paris, fin comprise.
export function cleanCampaign(input = {}) {
  const campaign = {
    name: line(input.name),
    giftTitle: line(input.giftTitle),
    giftDescription: line(input.giftDescription),
    message: String(input.message ?? '').replace(/\r\n?/g, '\n').replace(/[ \t]+\n/g, '\n').replace(/\n{3,}/g, '\n\n').trim(),
    appearance: cleanAppearance(input.appearance),
    startDay: String(input.startDay ?? '').trim(),
    endDay: String(input.endDay ?? '').trim(),
    quota: whole(input.quota),
    dailyEmailLimit: whole(input.dailyEmailLimit),
    aiBudgetUsd: whole(input.aiBudgetUsd),
    // Absent (page d'administration ouverte avant la mise à jour) : le réglage en place est gardé.
    emailProvider: input.emailProvider ?? null,
  }
  for (const key of ['name', 'giftTitle', 'giftDescription', 'message']) {
    if (!within(campaign[key], LIMITS[key])) return { error: `${key}_invalid` }
  }
  for (const key of ['intro', 'openLabel']) {
    if (!within(line(input.appearance?.[key]), LIMITS[key])) return { error: `${key}_invalid` }
  }
  const quota = line(input.appearance?.quotaMessage)
  if (quota && !within(quota, LIMITS.quotaMessage)) return { error: 'quotaMessage_invalid' }
  if (campaign.emailProvider !== null && !Object.hasOwn(EMAIL_PROVIDERS, String(campaign.emailProvider))) return { error: 'provider_invalid' }
  let days = false
  try { days = realDay(campaign.startDay) && realDay(campaign.endDay) } catch { /* date impossible */ }
  if (!days || campaign.endDay < campaign.startDay) return { error: 'dates_invalid' }
  if (!(campaign.quota >= 1 && campaign.quota <= 100_000)) return { error: 'quota_invalid' }
  if (!(campaign.dailyEmailLimit >= 0 && campaign.dailyEmailLimit <= 5000)) return { error: 'daily_email_invalid' }
  if (!(campaign.aiBudgetUsd >= 0 && campaign.aiBudgetUsd <= 1000)) return { error: 'ai_budget_invalid' }
  return { campaign }
}

export function slugFor(name) {
  return String(name).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 50).replace(/-+$/, '') || 'campagne'
}

// Origine des visites. Liste fermée : on ne garde jamais un texte libre venu d'une adresse.
export const SOURCES = {
  facebook: 'Facebook', instagram: 'Instagram', tiktok: 'TikTok', youtube: 'YouTube', google: 'Google', email: 'E-mail', whatsapp: 'WhatsApp', site: 'Site MediumIA', autre: 'Autre source', direct: 'Accès direct',
}
const ALIASES = { fb: 'facebook', ig: 'instagram', tt: 'tiktok', yt: 'youtube', newsletter: 'email', mail: 'email' }
const PAID = /^(cpc|cpm|ppc|paid|paid[-_ ]?social|ads?|publicite|pub)$/
const PAYABLE = ['facebook', 'instagram', 'tiktok', 'youtube', 'google']

export function sourceFrom(utmSource, utmMedium) {
  const raw = line(utmSource).toLowerCase()
  if (!raw) return 'direct'
  const key = ALIASES[raw] || raw
  if (!Object.hasOwn(SOURCES, key)) return 'autre'
  return PAYABLE.includes(key) && PAID.test(line(utmMedium).toLowerCase()) ? `${key}-pub` : key
}

// Valeur reçue du navigateur : connue, ou « autre ».
export function cleanSource(value) {
  const source = String(value ?? 'direct')
  const base = source.replace(/-pub$/, '')
  return Object.hasOwn(SOURCES, base) && (base === source || PAYABLE.includes(base)) ? source : 'autre'
}

export function sourceLabel(source) {
  const base = String(source).replace(/-pub$/, '')
  return `${SOURCES[base] || 'Autre source'}${base === source ? '' : ' (publicité)'}`
}

export const LINK_SOURCES = ['facebook', 'facebook-pub', 'instagram', 'instagram-pub', 'tiktok', 'tiktok-pub', 'youtube', 'google-pub', 'whatsapp', 'email']

// Lien à publier : le nom du réseau et celui de la campagne, rien sur la personne.
export function campaignLink(slug, source, base = 'https://mediumia.fr') {
  const paid = source.endsWith('-pub')
  const key = source.replace(/-pub$/, '')
  const medium = paid ? 'paid_social' : key === 'email' ? 'email' : 'social'
  return `${base}${CAMPAIGN_PATH}?${new URLSearchParams({ utm_source: key, utm_medium: key === 'google' && paid ? 'cpc' : medium, utm_campaign: slug })}`
}

// Adresse sans les identifiants publicitaires (fbclid, ttclid, gclid…) ni les UTM.
export function withoutTracking(search) {
  const params = new URLSearchParams(search)
  for (const key of [...params.keys()]) if (/^(utm_.*|fbclid|ttclid|gclid|gbraid|wbraid|igshid|igsh|msclkid|yclid|twclid|li_fat_id|mc_eid|mc_cid)$/i.test(key)) params.delete(key)
  const rest = params.toString()
  return rest ? `?${rest}` : ''
}
