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
// Journal des envois de Brevo depuis une date, lu UNE fois pour tout le monde : Brevo n'accepte que
// 5 lectures par minute. Rend une fonction (étiquette, heure d'envoi) qui répond :
//   true  : l'e-mail est au journal, il est parti ;
//   false : journal lu en entier, il contient des envois postérieurs, et celui-ci n'y est pas ;
//   null  : on ne sait pas (panne, limite atteinte, journal vide, tronqué ou en retard).
// Un vide ne prouve jamais rien : un filtre mal compris rend une liste vide, sans erreur.
export async function readBrevoLog({ since, pages = 2, env = process.env, fetcher = fetch, now = Date.now() } = {}) {
  const unknown = () => null
  if (!ready(env) || !Date.parse(since)) return unknown
  const days = String(Math.min(90, Math.ceil((now - Date.parse(since)) / 86_400_000) + 2))
  const tags = new Set()
  let latest = 0
  let complete = false
  try {
    for (let page = 0; page < pages && !complete; page += 1) {
      const query = new URLSearchParams({ days, event: 'requests', limit: String(PAGE), offset: String(page * PAGE) })
      const res = await fetcher(`${API}/smtp/statistics/events?${query}`, { headers: { 'api-key': env.BREVO_API_KEY.trim(), Accept: 'application/json' }, signal: AbortSignal.timeout(10_000) })
      if (!res.ok) { console.error(`[brevo] journal HTTP ${res.status}`); break }
      const events = (await res.json())?.events
      if (!Array.isArray(events)) break
      for (const event of events) {
        tags.add(String(event.tag || ''))
        latest = Math.max(latest, Date.parse(event.date) || 0)
      }
      complete = events.length < PAGE
    }
  } catch { complete = false }
  return (tag, sentAt) => {
    if ([...tags].some((value) => value.includes(tag))) return true
    return complete && latest > Date.parse(sentAt) + 60_000 ? false : null
  }
}

// La base choisit la messagerie (réglage de l'administration) ; ici, on l'applique.
export const sendPromotion = (mail, provider) => (provider === 'brevo' ? sendBrevoEmail(mail) : sendEmail(mail))
