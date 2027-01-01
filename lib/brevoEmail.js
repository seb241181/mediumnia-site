/* global process */
/**
 * Messagerie des envois promotionnels : cadeaux de campagne et nouvelles.
 * Les rendez-vous, paiements et commandes restent sur Resend (lib/transactionalEmail.js).
 *
 * Variables du serveur, jamais préfixées VITE_ et jamais renvoyées au navigateur :
 *   BREVO_API_KEY      clé API Brevo
 *   BREVO_FROM_EMAIL   expéditeur authentifié chez Brevo, ex. « MediumIA <bonjour@…> »
 *   BREVO_SANDBOX      « true » pour un essai : Brevo vérifie la demande et n'envoie rien
 *
 * Même réponse que sendEmail : { status: 'sent' | 'error' | 'not_configured', uncertain? }.
 * Aucun repli automatique sur Resend : sa part est réservée aux rendez-vous.
 */
import { mediumiaReplyTo } from './mediumiaOwnerEmail.js'
import { productionDataBlocked } from './isolationEssais.js'
import { sendEmail } from './transactionalEmail.js'

const API = 'https://api.brevo.com/v3'
const TIMEOUT_MS = 12_000
const ADDRESS = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/

function sender(value) {
  const text = String(value || '').trim()
  const [, name, email] = /^(.*?)<([^<>]+)>$/.exec(text) || [null, '', text]
  return ADDRESS.test(email.trim()) ? { email: email.trim(), name: name.replace(/["\r\n]/g, '').trim() || 'MediumIA' } : null
}

export const brevoConfigured = (env = process.env) => Boolean(String(env.BREVO_API_KEY || '').trim() && sender(env.BREVO_FROM_EMAIL))

const ready = (env) => brevoConfigured(env) && !productionDataBlocked(env)

// uniqueId (UUID) : Brevo refuse un second envoi portant la même clé pendant 30 minutes. Une
// réponse perdue se relance donc aussitôt, sans risque de doublon.
export async function sendBrevoEmail(mail, { env = process.env, fetcher = fetch } = {}) {
  // Copie d'essai reliée à la vraie base : aucun vrai envoi.
  if (!ready(env)) return { status: 'not_configured' }
  const first = await post(mail, env, fetcher)
  return first.uncertain && mail.uniqueId && !first.duplicate ? post(mail, env, fetcher) : first
}

async function post({ to, subject, html, text, replyTo, messageType = 'promotion', trackingTag, uniqueId }, env, fetcher) {
  const answerTo = mediumiaReplyTo(replyTo, to, env)
  const headers = { ...(uniqueId ? { idempotencyKey: uniqueId } : {}), ...(env.BREVO_SANDBOX === 'true' ? { 'X-Sib-Sandbox': 'drop' } : {}) }
  const payload = {
    sender: sender(env.BREVO_FROM_EMAIL), to: [{ email: to }], subject, htmlContent: html, textContent: text, tags: trackingTag ? [trackingTag] : [messageType],
    ...(answerTo ? { replyTo: { email: answerTo } } : {}),
    ...(Object.keys(headers).length ? { headers } : {}),
  }
  try {
    const res = await fetcher(`${API}/smtp/email`, {
      method: 'POST',
      headers: { 'api-key': env.BREVO_API_KEY.trim(), 'Content-Type': 'application/json', Accept: 'application/json' },
      body: JSON.stringify(payload),
      signal: AbortSignal.timeout(TIMEOUT_MS),
    })
    const data = await res.json().catch(() => ({}))
    if (!res.ok) {
      // Jamais l'adresse ni le détail renvoyé : seulement le code.
      console.error(`[brevo] HTTP ${res.status}`)
      const quotaReached = res.status === 402 || data?.code === 'not_enough_credits'
      // Clé déjà vue : une demande identique est arrivée avant. Partie ou non, seul le journal le dira.
      const duplicate = Boolean(uniqueId) && ['duplicate_parameter', 'duplicate_request'].includes(data?.code)
      // 5xx : Brevo a pu accepter l'e-mail avant l'incident.
      return { status: 'error', httpStatus: res.status, ...(quotaReached ? { quotaReached } : {}), ...(duplicate ? { duplicate } : {}), ...(res.status >= 500 || duplicate ? { uncertain: true } : {}) }
    }
    return { status: 'sent', id: data?.messageId }
  } catch (error) {
    console.error(`[brevo] Exception réseau (${error?.name || 'Error'})`)
    return { status: 'error', uncertain: true }
  }
}

const PAGE = 2500
// Cet e-mail a-t-il été accepté par Brevo ? true : on l'a vu au journal. false : le journal a été
// lu en entier, il contient des envois postérieurs, et celui-ci n'y est pas. null : on ne sait pas.
// Essai du 1er janvier : un filtre mal compris renvoie une liste vide, sans erreur. Un vide ne
// prouve donc jamais rien.
export async function brevoAccepted(tag, { sentAt, proofOnly = false, env = process.env, fetcher = fetch, now = Date.now() } = {}) {
  if (!ready(env)) return null
  const read = async (params) => {
    const res = await fetcher(`${API}/smtp/statistics/events?${new URLSearchParams(params)}`, { headers: { 'api-key': env.BREVO_API_KEY.trim(), Accept: 'application/json' }, signal: AbortSignal.timeout(8_000) })
    if (!res.ok) throw new Error('journal')
    const data = await res.json()
    return Array.isArray(data?.events) ? data.events : []
  }
  const seen = (events) => events.some((event) => String(event.tag || '').includes(tag))
  const days = String(Math.min(90, Math.ceil((now - (Date.parse(sentAt) || now)) / 86_400_000) + 2))
  try {
    if (seen(await read({ days, limit: '50', tags: tag }))) return true
    if (proofOnly || !Date.parse(sentAt)) return null
    let later = false
    for (let page = 0; page < 4; page += 1) {
      const events = await read({ days, limit: String(PAGE), offset: String(page * PAGE), event: 'requests' })
      if (seen(events)) return true
      later ||= events.some((event) => Date.parse(event.date) > Date.parse(sentAt) + 60_000)
      if (events.length < PAGE) return later ? false : null
    }
    return null
  } catch {
    return null
  }
}

// La base choisit la messagerie (réglage de l'administration) ; ici, on l'applique.
export const sendPromotion = (mail, provider) => (provider === 'brevo' ? sendBrevoEmail(mail) : sendEmail(mail))
