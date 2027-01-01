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

export async function sendBrevoEmail({ to, subject, html, text, replyTo, messageType = 'promotion', trackingTag }, { env = process.env, fetcher = fetch } = {}) {
  // Copie d'essai reliée à la vraie base : aucun vrai envoi.
  if (!brevoConfigured(env) || productionDataBlocked(env)) return { status: 'not_configured' }
  const answerTo = mediumiaReplyTo(replyTo, to, env)
  const payload = {
    sender: sender(env.BREVO_FROM_EMAIL), to: [{ email: to }], subject, htmlContent: html, textContent: text, tags: trackingTag ? [trackingTag] : [messageType],
    ...(answerTo ? { replyTo: { email: answerTo } } : {}),
    ...(env.BREVO_SANDBOX === 'true' ? { headers: { 'X-Sib-Sandbox': 'drop' } } : {}),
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
      // 5xx : Brevo a pu accepter l'e-mail avant l'incident.
      return { status: 'error', httpStatus: res.status, ...(quotaReached ? { quotaReached } : {}), ...(res.status >= 500 ? { uncertain: true } : {}) }
    }
    return { status: 'sent', id: data?.messageId }
  } catch (error) {
    console.error(`[brevo] Exception réseau (${error?.name || 'Error'})`)
    return { status: 'error', uncertain: true }
  }
}

// Cet e-mail a-t-il été accepté par Brevo ? true, false, ou null si l'on ne peut pas savoir.
// Recherche par étiquette unique : l'adresse ne circule pas.
export async function brevoAccepted(tag, { env = process.env, fetcher = fetch } = {}) {
  if (!brevoConfigured(env) || productionDataBlocked(env)) return null
  try {
    const query = new URLSearchParams({ days: '8', limit: '50', tags: JSON.stringify([tag]) })
    const res = await fetcher(`${API}/smtp/statistics/events?${query}`, { headers: { 'api-key': env.BREVO_API_KEY.trim(), Accept: 'application/json' }, signal: AbortSignal.timeout(8_000) })
    if (!res.ok) return null
    const data = await res.json()
    if (!data || typeof data !== 'object') return null
    // Filtre vérifié ici aussi : un autre e-mail ne doit jamais valoir preuve.
    return (data.events || []).some((event) => String(event.tag || '').includes(tag))
  } catch {
    return null
  }
}

// La base choisit la messagerie (réglage de l'administration) ; ici, on l'applique.
export const sendPromotion = (mail, provider) => (provider === 'brevo' ? sendBrevoEmail(mail) : sendEmail(mail))
