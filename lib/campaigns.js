/* global process, Buffer */
/**
 * Campagnes événementielles, côté public. api/rdv-config.js?campaignAction=<action>
 *
 *   GET  current   la campagne à afficher, son état, un jeton de départ
 *   GET  banner    invitation discrète de l'accueil (seulement si la campagne est ouverte)
 *   POST event     compte une visite ou une ouverture (aucune donnée personnelle)
 *   POST code      envoie à l'adresse donnée un e-mail avec son lien personnel (un seul e-mail)
 *   POST wait      journée complète : inscription volontaire pour recevoir son lien demain
 *   POST claim     vérifie le lien reçu (ou un code envoyé avant ce changement) et attribue
 *   POST account   personne connectée à un compte vérifié : cadeau sans e-mail
 *
 * Dates, quota, doublons et plafonds sont décidés par la base, sous verrou
 * (mediumia_campaign_request_code / _claim) : ce fichier ne fait que les appeler.
 * L'adresse n'est jamais journalisée, ni écrite en clair hors liste d'attente volontaire ; l'IP non plus (empreinte HMAC).
 */
import { createHash, createHmac, randomBytes, randomUUID, timingSafeEqual } from 'node:crypto'
import { getSupabaseAdmin, isSupabaseConfigured } from './supabaseAdmin.js'
import { escapeHtml } from './transactionalEmail.js'
import { brevoConfigured, readBrevoLog, sendPromotion } from './brevoEmail.js'
import { requireVerifiedAccount } from './accountApiHandler.js'
import { isLikelyBot } from './mediumiaAnalytics.js'
import { MARKETING_CONSENT_SHA256, unsubscribeTokenFor } from './marketingConsent.js'
import { MARKETING_CONSENT_VERSION } from './marketingConsentText.js'
import { CAMPAIGN_PATH, cleanAppearance, cleanSource, quotaMessage, reopenMessage } from './campaignOptions.js'

const GIFT_CONSENT_VERSION = 'courtesy-2026-v1'
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/
// Entre l'arrivée sur la page et la demande : ni instantané (robot), ni la veille.
export const START_MIN_MS = 2_500
export const START_MAX_MS = 3 * 3_600_000
// Un simple bouton à toucher : le délai minimal est plus court que pour un formulaire.
export const CLICK_MIN_MS = 1_000

// Boîtes jetables les plus courantes : elles servent à prendre plusieurs cadeaux.
const DISPOSABLE = new Set(['mailinator.com', 'yopmail.com', 'yopmail.fr', 'yopmail.net', 'guerrillamail.com', 'guerrillamail.info', 'sharklasers.com', 'grr.la', '10minutemail.com', 'temp-mail.org', 'tempmail.com', 'tempmail.net', 'trashmail.com', 'trash-mail.com', 'jetable.org', 'jetable.net', 'getnada.com', 'nada.email', 'dispostable.com', 'maildrop.cc', 'mailnesia.com', 'mintemail.com', 'mohmal.com', 'throwawaymail.com', 'fakeinbox.com', 'emailondeck.com', 'moakt.com', 'tmpmail.org', 'tmpmail.net', '1secmail.com', 'mail.tm', 'discard.email', 'spamgourmet.com', 'mytemp.email', 'burnermail.io', 'minuteinbox.com', 'cool.fr.nf', 'jetable.fr.nf', 'courriel.fr.nf', 'moncourrier.fr.nf', 'monemail.fr.nf', 'monmail.fr.nf', 'nospam.ze.tc', 'nomail.xl.cx', 'mega.zik.dj', 'speed.1s.fr'])

const sha256 = (value) => createHash('sha256').update(String(value), 'utf8').digest('hex')

// Clé propre aux campagnes, tirée du secret déjà présent sur le serveur.
function campaignKey() {
  const secret = String(process.env.RDV_RATE_LIMIT_SECRET || '').trim()
  return /^[0-9a-fA-F]{64}$/.test(secret) ? createHmac('sha256', secret).update('mediumia-campaigns:v1').digest() : null
}
const sign = (key, value) => createHmac('sha256', key).update(value).digest()

// Une personne = une boîte. « lea+2@… » et « l.e.a@gmail.com » arrivent au même endroit.
export function canonicalEmail(value) {
  const email = String(value ?? '').trim().toLowerCase()
  if (email.length > 254 || !EMAIL_RE.test(email)) return null
  const at = email.lastIndexOf('@')
  let local = email.slice(0, at).split('+')[0]
  let domain = email.slice(at + 1)
  if (domain === 'googlemail.com') domain = 'gmail.com'
  if (domain === 'gmail.com') local = local.replace(/\./g, '')
  return local ? `${local}@${domain}` : null
}

export const isDisposable = (email) => {
  const domain = String(email).split('@').pop()
  return DISPOSABLE.has(domain) || [...DISPOSABLE].some((entry) => domain.endsWith(`.${entry}`))
}

// Toujours le même jeton pour la même personne et la même campagne : un double clic
// ou un retour rend le même cadeau. Il n'est stocké nulle part, seulement son empreinte.
export const giftToken = (key, campaignId, emailHash) => sign(key, `campaign-gift:v1:${campaignId}:${emailHash}`).toString('base64url')

export function startToken(key, now) {
  const stamp = String(now)
  return `${stamp}.${sign(key, `campaign-start:v1:${stamp}`).toString('base64url')}`
}
function startAge(key, token, now) {
  const [stamp, signature] = String(token || '').split('.')
  if (!/^\d{13}$/.test(stamp || '') || !signature) return NaN
  const expected = Buffer.from(startToken(key, stamp).split('.')[1])
  const given = Buffer.from(signature)
  return expected.length === given.length && timingSafeEqual(expected, given) ? now - Number(stamp) : NaN
}

const linkToken = (slug, emailHash, nonce = randomBytes(24)) => `${slug}.${Buffer.from(emailHash, 'hex').toString('base64url')}.${nonce.toString('base64url')}`
function readLink(value) {
  const [slug, mail, nonce, extra] = String(value ?? '').split('.')
  if (extra !== undefined || !SLUG_RE.test(slug || '') || !/^[A-Za-z0-9_-]{43}$/.test(mail || '') || !/^[A-Za-z0-9_-]{32}$/.test(nonce || '')) return null
  return { slug, emailHash: Buffer.from(mail, 'base64url').toString('hex'), linkHash: sha256(value) }
}

function publicBase() {
  const preview = process.env.VERCEL_ENV === 'preview' ? (process.env.VERCEL_BRANCH_URL || process.env.VERCEL_URL) : null
  return preview ? `https://${preview}` : 'https://mediumia.fr'
}

// Échéance écrite en toutes lettres. Fin de campagne à minuit : on dit la veille, 23 h 59.
export function reservedUntilText(value) {
  const at = new Date(Date.parse(value))
  const paris = (date, options) => date.toLocaleString('fr-FR', { timeZone: 'Europe/Paris', ...options })
  const shown = paris(at, { hour: '2-digit', minute: '2-digit' }) === '00:00' ? new Date(at.getTime() - 60_000) : at
  const day = paris(shown, { weekday: 'long', day: 'numeric', month: 'long' }).replace(/ 1 /, ' 1er ')
  const [hour, minute] = paris(shown, { hour: '2-digit', minute: '2-digit' }).split(':')
  return `${day} à ${Number(hour)} h${minute === '00' ? '' : ` ${minute}`} (heure de Paris)`
}
const sendTag = (id) => `lien-${id}`

// Brevo fait passer chaque <a> par son propre serveur pour compter les clics, sans réglage
// gratuit pour l'éviter : il garderait le lien secret. Une adresse écrite en clair n'est pas
// réécrite (vérifié par un envoi réel), et les messageries la rendent cliquable.
export function buildGiftLinkEmail({ campaign, link, plainLink = false, reservedUntil = null }) {
  const safe = escapeHtml(link)
  const open = plainLink
    ? `<p style="margin:26px 0 6px;font-weight:bold">Touchez ce lien pour ouvrir votre cadeau :</p><p style="margin:0 0 26px;padding:14px 16px;background:#f5f0e6;border-radius:8px;font-size:14px;word-break:break-all">${safe}</p>`
    : `<p style="text-align:center;margin:26px 0"><a href="${safe}" style="display:inline-block;background:#0b1130;color:#e4c77a;text-decoration:none;padding:15px 28px;border-radius:8px;font-weight:bold">Ouvrir mon cadeau</a></p>`
  const held = reservedUntil ? reservedUntilText(reservedUntil) : null
  const thanks = 'Merci pour votre patience. Vous aviez demandé à être prévenu : une enveloppe vous est réservée.'
  const promise = `Elle vous attend jusqu’au ${held}. D’ici là, personne d’autre ne peut la prendre.`
  const after = 'Passé ce délai, elle sera proposée à une autre personne. Une fois ouverte, le même lien vous ramènera à votre tirage, puis à votre lecture, pendant six mois.'
  const until = new Date(Date.parse(campaign.endsAt) - 1).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', timeZone: 'Europe/Paris' }).replace(/^1 /, '1er ')
  return {
    subject: `${held ? 'Une enveloppe vous est réservée' : 'Votre cadeau vous attend'} : ${campaign.name}`,
    html: `<!doctype html><html lang="fr"><body style="margin:0;background:#f5f0e6;font-family:Georgia,serif"><table width="100%" cellspacing="0" cellpadding="0" border="0"><tr><td align="center" style="padding:32px 16px"><table width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:560px;background:#fffdf8">
<tr><td style="background:#0b1130;padding:28px 32px;color:#fffaf0"><p style="margin:0;color:#e4c77a;font-size:12px;letter-spacing:2px">MEDIUMIA</p><h1 style="margin:12px 0 0;font-size:24px;font-weight:normal">${escapeHtml(campaign.name)}</h1></td></tr>
<tr><td style="padding:28px 32px;color:#3d3650;font-size:16px;line-height:1.65"><p style="margin-top:0">Bonjour,</p>${held ? `<p>${thanks}</p><p style="padding:12px 16px;border-left:3px solid #e4c77a;background:#faf5e9"><strong>${promise}</strong></p>` : ''}<p>Votre cadeau est prêt : <strong>${escapeHtml(campaign.giftTitle)}</strong>.</p>
${open}
<p>${held ? after : `Ouvrez-le avant le ${until} inclus. Ensuite, le même ${plainLink ? 'lien' : 'bouton'} vous ramènera à votre tirage, puis à votre lecture, pendant six mois.`}</p>
<p style="font-size:13px;color:#6f687e">Ce lien est personnel : ne le transférez pas. Aucun paiement ni aucune carte bancaire ne vous seront demandés. Si vous n’êtes pas à l’origine de cette demande, ignorez simplement cet e-mail.</p>
<p style="margin-bottom:0">Lumïa et Sébastien · MediumIA</p></td></tr></table></td></tr></table></body></html>`,
    text: `Bonjour,\n\n${held ? `${thanks}\n\n${promise}\n\n` : ''}Votre cadeau est prêt : ${campaign.giftTitle}.\n\nOuvrez-le avec ce lien :\n${link}\n\n${held ? after : `Ouvrez-le avant le ${until} inclus. Ensuite, le même lien vous ramènera à votre tirage, puis à votre lecture, pendant six mois.`}\n\nCe lien est personnel : ne le transférez pas. Aucun paiement ni aucune carte bancaire ne vous seront demandés. Si vous n’êtes pas à l’origine de cette demande, ignorez simplement cet e-mail.\n\nLumïa et Sébastien · MediumIA`,
  }
}

const MESSAGES = {
  invalid_email: 'Vérifiez votre adresse e-mail.',
  disposable_email: 'Utilisez votre adresse habituelle : votre lecture y sera envoyée.',
  session_expired: 'La page est ouverte depuis longtemps. Rechargez-la, puis recommencez.',
  too_fast: 'Un instant, puis réessayez.',
  rate_limited: 'Trop de demandes depuis cette connexion. Réessayez un peu plus tard.',
  too_soon: 'Un e-mail vient de partir. Regardez votre boîte de réception, ou réessayez dans une minute.',
  too_many: 'Plusieurs e-mails ont déjà été envoyés à cette adresse aujourd’hui. Réessayez demain.',
  daily_limit: 'Toutes les enveloppes du jour ont déjà été demandées. Revenez demain, dans la limite des cadeaux disponibles.',
  mail_quota: 'Beaucoup d’enveloppes partent aujourd’hui : l’envoi de nouveaux liens reprendra demain. Les liens déjà reçus fonctionnent toujours.',
  available: 'Bonne nouvelle : des enveloppes sont à nouveau disponibles. Demandez la vôtre dès maintenant.',
  last_day: 'C’était la dernière journée de cette campagne. Merci d’être venu jusqu’ici.',
  wait_full: 'La liste d’attente est déjà complète. Revenez demain : de nouvelles enveloppes s’ouvriront, dans la limite des cadeaux disponibles.',
  open_in_browser: 'Ouvrez ce lien dans votre navigateur habituel (Safari, Chrome ou Firefox) pour recevoir votre cadeau.',
  account_required: 'Votre session a expiré. Recevez votre cadeau avec votre adresse e-mail.',
  link_stale: 'La page est ouverte depuis longtemps. Rouvrez le lien de votre e-mail.',
  email_failed: 'L’e-mail n’est pas parti. Réessayez dans un instant.',
  code_invalid: 'Ce code n’est pas valable, ou il a expiré. Vérifiez-le ou demandez-en un nouveau.',
  code_locked: 'Trop d’essais avec ce code. Demandez-en un nouveau.',
  link_expired: 'Ce lien n’est plus valable. Demandez-en un nouveau.',
  upcoming: 'Cette enveloppe n’est pas encore ouverte.',
  ended: 'Cette campagne est terminée. Merci à toutes les personnes qui y ont participé.',
  paused: 'Cette campagne fait une pause. Revenez un peu plus tard.',
  full: 'Tous les cadeaux ont trouvé leur destinataire. Merci de votre intérêt.',
  not_found: 'Cette campagne n’est pas disponible.',
  unavailable: 'Le service est momentanément indisponible. Réessayez dans quelques instants.',
}
const STATUS = { invalid_email: 400, disposable_email: 400, session_expired: 400, code_invalid: 400, code_locked: 400, link_expired: 400, too_fast: 429, rate_limited: 429, too_soon: 429, too_many: 429, daily_limit: 429, mail_quota: 429, open_in_browser: 403, account_required: 401, link_stale: 400, email_failed: 502, not_found: 404, unavailable: 503 }
const refuse = (res, reason) => {
  const error = MESSAGES[reason] ? reason : 'not_found'
  return res.status(STATUS[error] || 409).json({ error, message: MESSAGES[error] })
}

// Journée complète : le message choisi par Sébastien, puis le moment de reprise calculé.
function refuseDay(res, campaign, now) {
  const next = Math.floor(now / 86_400_000) * 86_400_000 + 86_400_000
  const reopensAt = next < Date.parse(campaign.endsAt) ? new Date(next).toISOString() : null
  const message = [quotaMessage({ ...campaign, appearance: cleanAppearance(campaign.appearance) }), reopenMessage({ reopensAt, endsAt: campaign.endsAt }, now), 'Les liens déjà reçus fonctionnent toujours.'].filter(Boolean).join(' ')
  return res.status(429).json({ error: 'daily_limit', message, reopensAt })
}

function bodyOf(req) {
  if (req.body && typeof req.body === 'object') return req.body
  try { return JSON.parse(req.body || '{}') || {} } catch { return {} }
}

async function rateLimited(req, supabase, key, endpoint, hourly, daily) {
  const ip = String(req.headers?.['x-forwarded-for'] || '').split(',')[0].trim().toLowerCase() || 'unknown'
  const { data, error } = await supabase.rpc('consume_api_rate_limit', {
    p_ip_hash: sign(key, `ip:${endpoint}:${ip}`).toString('hex'), p_endpoint: endpoint, p_hourly_limit: hourly, p_daily_limit: daily,
  })
  // Sans compteur, on ne laisse pas passer.
  return Boolean(error) || data?.allowed !== true
}

async function readCampaign(supabase, slug) {
  const { data, error } = await supabase.rpc('mediumia_campaign_current', { p_slug: slug || null })
  if (error) throw new Error('campaign_lookup_failed')
  return data || null
}

function publicCampaign(campaign) {
  const { slug, name, giftTitle, giftDescription, message, startsAt, endsAt, quota, state, todayFull, reopensAt, waitlist } = campaign
  return { slug, name, giftTitle, giftDescription, message: message || null, startsAt, endsAt, quota, state, todayFull: todayFull === true, reopensAt: reopensAt || null, waitlist: waitlist === true && brevoConfigured(), appearance: cleanAppearance(campaign.appearance) }
}

// Accord facultatif, donné par une adresse prouvée. Une erreur ici ne touche jamais le cadeau.
async function recordOptin(supabase, email) {
  try {
    const token = unsubscribeTokenFor(email)
    const { data, error } = await supabase.rpc('record_mediumia_marketing_consent', {
      p_email: email, p_user_id: null, p_event: 'opt_in', p_source: 'form', p_identity_verified: true,
      p_text_version: MARKETING_CONSENT_VERSION, p_text_sha256: MARKETING_CONSENT_SHA256,
      p_booking_id: null, p_hold_id: null, p_confirm_token_hash: null, p_confirm_token_expires_at: null,
      p_unsubscribe_token_hash: token ? sha256(token) : null,
    })
    if (error || !data?.ok) console.error('[campagnes] accord aux actualités non enregistré')
  } catch {
    console.error('[campagnes] accord aux actualités non enregistré')
  }
}

// Contrôles communs aux deux formulaires : { done } si la réponse est déjà partie.
async function readForm(req, res, { supabase, key, body, now }, endpoint) {
  // Champ caché rempli : robot. Il croit avoir réussi, rien ne part.
  if (String(body.website ?? '').trim()) return { done: res.status(200).json({ ok: true }) }
  const age = startAge(key, body.start, now)
  if (!(age <= START_MAX_MS)) return { done: refuse(res, 'session_expired') }
  if (age < START_MIN_MS) return { done: refuse(res, 'too_fast') }
  const canonical = canonicalEmail(body.email)
  if (!canonical) return { done: refuse(res, 'invalid_email') }
  if (isDisposable(canonical)) return { done: refuse(res, 'disposable_email') }
  if (await rateLimited(req, supabase, key, endpoint, 10, 25)) return { done: refuse(res, 'rate_limited') }
  const campaign = await readCampaign(supabase, SLUG_RE.test(String(body.slug)) ? body.slug : '-')
  if (!campaign) return { done: refuse(res, 'not_found') }
  return { campaign, email: String(body.email).trim().toLowerCase(), emailHash: sha256(canonical) }
}

// Une place demandée à la base, puis l'e-mail. { ok } ou { reason, uncertain?, codeId?, resumed? }.
// waited : le cadeau est réservé avant l'envoi, et le lien se recalcule : une relance renvoie
// exactement la même réservation et le même lien.
async function sendGiftLink(supabase, { campaign, email, emailHash, source, optIn = false, waited = null, send, brevo }) {
  const linkFor = (id) => linkToken(campaign.slug, emailHash, sign(waited.key, `campaign-wait-link:v1:${campaign.id}:${id}`).subarray(0, 24))
  const newId = waited ? randomUUID() : null
  let link = waited ? linkFor(newId) : linkToken(campaign.slug, emailHash)
  const { data, error } = await supabase.rpc(waited ? 'mediumia_campaign_wait_reserve' : 'mediumia_campaign_request_code', {
    p_campaign_id: campaign.id, p_email_hash: emailHash, p_contact_hash: sha256(email),
    // Plus de code à recopier : la colonne reçoit une valeur au hasard, que personne ne connaît.
    p_code_hash: randomBytes(32).toString('hex'), p_link_hash: sha256(link),
    p_source: cleanSource(source), p_brevo: brevo, ...(waited ? { p_code_id: newId } : { p_optin_email: optIn ? email : null }),
  })
  // Réponse perdue : pour la liste d'attente, le cadeau est peut-être réservé. À vérifier plus tard.
  if (error || !data) return { reason: 'unavailable', uncertain: Boolean(waited) }
  if (!data.ok) return { reason: data.reason }
  if (waited) {
    link = linkFor(data.id)
    // Secret du serveur changé entre-temps : le premier lien reste le bon, on n'en crée pas d'autre.
    if (sha256(link) !== data.linkHash) return { reason: 'unavailable', uncertain: true }
  }

  const result = await send({
    to: email, ...buildGiftLinkEmail({ campaign, link: `${publicBase()}${CAMPAIGN_PATH}#cadeau=${link}`, plainLink: data.provider === 'brevo', reservedUntil: data.reservedUntil }),
    idempotencyKey: `campagne-lien/${data.id}`, messageType: 'campaign_link', ...(waited ? { trackingTag: sendTag(data.id), uniqueId: data.id } : {}),
  }, data.provider).catch(() => ({ status: 'error', uncertain: true }))
  if (result?.status === 'sent') return { ok: true }
  // Refus franc : la demande est retirée pour pouvoir recommencer tout de suite.
  if (!waited && !result?.uncertain) await supabase.from('mediumia_campaign_codes').delete().eq('id', data.id)
  return { reason: result?.quotaReached ? 'mail_quota' : 'email_failed', uncertain: Boolean(result?.uncertain), codeId: data.id, resumed: data.resumed === true }
}

async function sendCode(req, res, context) {
  const { supabase, body, now, send, brevo } = context
  const form = await readForm(req, res, context, 'campaign_code')
  if (form.done) return form.done
  const result = await sendGiftLink(supabase, { ...form, source: body.source, optIn: body.optIn === true, send, brevo })
  if (result.ok) return res.status(200).json({ ok: true })
  return result.reason === 'daily_limit' ? refuseDay(res, form.campaign, now) : refuse(res, result.reason)
}

async function joinWaitlist(req, res, context) {
  const { supabase, body, brevo } = context
  const form = await readForm(req, res, context, 'campaign_wait')
  if (form.done) return form.done
  const { data, error } = await supabase.rpc('mediumia_campaign_wait', {
    p_campaign_id: form.campaign.id, p_email_hash: form.emailHash, p_email: form.email, p_source: cleanSource(body.source), p_brevo: brevo,
  })
  if (error || !data) return refuse(res, 'unavailable')
  return data.ok ? res.status(200).json({ ok: true }) : refuse(res, data.reason)
}

// Chaque matin : un cadeau est réservé à chaque personne en attente, dans l'ordre d'inscription,
// PUIS son e-mail part. Sans place ou sans envoi, l'inscription est gardée. Tant qu'on ne sait
// pas si un e-mail est parti, rien n'est renvoyé : le cadeau reste réservé, l'administration le dit.
export async function sendWaitingLinks(supabase, { deadline = Date.now() + 60_000, send = sendPromotion, readLog = readBrevoLog, brevo = brevoConfigured(), parallel = 4 } = {}) {
  const counts = { sent: 0, failed: 0, checked: 0, uncertain: 0 }
  const key = campaignKey()
  if (!key) return { ...counts, error: 'not_configured' }
  const { data: active, error } = await supabase.from('mediumia_campaigns').select('slug').eq('status', 'active')
  if (error) return { ...counts, error: 'campaign_lookup_failed' }
  for (const { slug } of active || []) {
    const campaign = await readCampaign(supabase, slug)
    if (!campaign) continue
    const done = (emailHash, result, codeId) => supabase.rpc('mediumia_campaign_wait_done', { p_campaign_id: campaign.id, p_email_hash: emailHash, p_result: result, ...(codeId ? { p_code_id: codeId } : {}) })

    // Envois restés incertains : seul un journal Brevo complet permet de conclure.
    const pending = await supabase.rpc('mediumia_campaign_wait_pending', { p_campaign_id: campaign.id })
    const doubtful = pending.data || []
    const answer = doubtful.length && Date.now() < deadline ? await readLog({ since: doubtful[0].sentAt }).catch(() => null) : null
    for (const { emailHash, codeId, sentAt } of doubtful) {
      const left = answer ? answer(sendTag(codeId), sentAt) : null
      if (left === null) { counts.uncertain += 1; continue }
      await done(emailHash, left ? 'served' : 'retry', codeId)
      counts.checked += 1
    }

    if (campaign.state !== 'open' && campaign.state !== 'full') continue
    let stop = false
    const after = []
    const doubts = []
    const worker = async () => {
      while (!stop && Date.now() < deadline) {
        const next = await supabase.rpc('mediumia_campaign_wait_next', { p_campaign_id: campaign.id })
        if (next.error || !next.data) return
        const { email, emailHash, source } = next.data
        const result = await sendGiftLink(supabase, { campaign, email, emailHash, source, waited: { key }, send, brevo })
          .catch(() => ({ reason: 'email_failed', uncertain: true }))
        if (result.ok) { counts.sent += 1; await done(emailHash, 'served'); continue }
        if (result.reason === 'already_served') { await done(emailHash, 'served'); continue }
        if (['email_failed', 'unavailable'].includes(result.reason)) counts.failed += 1
        if (result.uncertain) doubts.push([emailHash, result.codeId])
        // Refusé au premier envoi : cadeau libéré. Refusé lors d'une relance : même réservation gardée.
        else if (result.codeId) { after.push([emailHash, result.resumed ? 'retry' : 'later']); if (result.reason === 'mail_quota') stop = true }
        // Plus de place aujourd'hui : chacun garde son rang.
        else { stop = true; await done(emailHash, 'retry') }
        // Plusieurs échecs : panne, on arrête.
        if (counts.failed >= 5) stop = true
      }
    }
    await Promise.all(Array.from({ length: parallel }, worker))
    for (const [emailHash, result] of after) await done(emailHash, result)
    // Réponse perdue mais e-mail visible au journal : réglé tout de suite. Sinon, demain.
    const proof = doubts.length ? await readLog({ since: new Date().toISOString(), pages: 1 }).catch(() => null) : null
    for (const [emailHash, codeId] of doubts) {
      if (codeId && proof?.(sendTag(codeId)) === true) { await done(emailHash, 'served', codeId); counts.sent += 1 }
      else counts.uncertain += 1
    }
  }
  return counts
}

const codeHash = (key, campaignId, emailHash, code) => sign(key, `campaign-code:v1:${campaignId}:${emailHash}:${code}`).toString('hex')

// Le jeton voyage dans le fragment : il n'apparaît dans aucun journal. Un tirage déjà fait
// garde son lien, pour relire la lecture.
const granted = (res, outcome, token) => res.status(200).json({ outcome, url: `/chronosphere#resume=${token}` })

// Robots et analyseurs de messagerie qui se présentent comme tels. Certains imitent un vrai
// navigateur : la protection principale reste le bouton à toucher. « CUBOT » est un téléphone.
const MAIL_SCANNER_RE = /scanner|proofpoint|mimecast|barracuda/i
const looksAutomated = (req) => {
  const agent = String(req.headers?.['user-agent'] || '').replace(/cubot/gi, '')
  return isLikelyBot(agent) || MAIL_SCANNER_RE.test(agent)
}

async function claimGift(req, res, { supabase, key, body, now }) {
  const link = body.link ? readLink(body.link) : null
  if (body.link && !link) return refuse(res, 'link_expired')
  const canonical = link ? null : canonicalEmail(body.email)
  const code = String(body.code ?? '').replace(/\D/g, '')
  if (!link && !canonical) return refuse(res, 'invalid_email')
  if (!link && code.length !== 6) return refuse(res, 'code_invalid')
  if (link) {
    // Une messagerie qui ouvre le lien toute seule ne doit rien consommer : il faut la page
    // affichée dans un vrai navigateur, puis le bouton touché.
    if (looksAutomated(req)) return refuse(res, 'open_in_browser')
    const age = startAge(key, body.start, now)
    if (!(age <= START_MAX_MS)) return refuse(res, 'link_stale')
    if (age < CLICK_MIN_MS) return refuse(res, 'too_fast')
  }
  if (await rateLimited(req, supabase, key, 'campaign_claim', 30, 100)) return refuse(res, 'rate_limited')

  const slug = link ? link.slug : body.slug
  const campaign = await readCampaign(supabase, SLUG_RE.test(String(slug)) ? slug : '-')
  if (!campaign) return refuse(res, 'not_found')
  const emailHash = link ? link.emailHash : sha256(canonical)
  const token = giftToken(key, campaign.id, emailHash)
  const { data, error } = await supabase.rpc('mediumia_campaign_claim', {
    p_campaign_id: campaign.id, p_email_hash: emailHash,
    p_code_hash: link ? null : codeHash(key, campaign.id, emailHash, code), p_link_hash: link ? link.linkHash : null,
    p_pack_token_hash: sha256(token), p_consent_version: GIFT_CONSENT_VERSION,
  })
  if (error || !data) return refuse(res, 'unavailable')
  if (!data.ok) return refuse(res, data.reason === 'code_expired' ? 'code_invalid' : data.reason)
  if (data.optinEmail) await recordOptin(supabase, data.optinEmail)
  return granted(res, data.outcome, token)
}

// Compte connecté à une adresse vérifiée : l'adresse vient du jeton de session vérifié par
// Supabase, jamais du formulaire. Mêmes contrôles d'éligibilité, décidés par la base.
async function claimWithAccount(req, res, { supabase, key, body, now }) {
  if (looksAutomated(req)) return refuse(res, 'open_in_browser')
  const age = startAge(key, body.start, now)
  if (!(age <= START_MAX_MS)) return refuse(res, 'session_expired')
  if (age < CLICK_MIN_MS) return refuse(res, 'too_fast')
  if (await rateLimited(req, supabase, key, 'campaign_account', 20, 60)) return refuse(res, 'rate_limited')
  const auth = await requireVerifiedAccount(req, supabase)
  if (!auth.user) return refuse(res, 'account_required')
  const canonical = canonicalEmail(auth.user.email)
  if (!canonical) return refuse(res, 'account_required')
  if (isDisposable(canonical)) return refuse(res, 'disposable_email')
  const campaign = await readCampaign(supabase, SLUG_RE.test(String(body.slug)) ? body.slug : '-')
  if (!campaign) return refuse(res, 'not_found')

  const emailHash = sha256(canonical)
  const token = giftToken(key, campaign.id, emailHash)
  const { data, error } = await supabase.rpc('mediumia_campaign_claim_account', {
    p_campaign_id: campaign.id, p_email_hash: emailHash, p_contact_hash: sha256(auth.user.email),
    p_code_hash: randomBytes(32).toString('hex'), p_link_hash: sha256(linkToken(campaign.slug, emailHash)),
    p_source: cleanSource(body.source), p_pack_token_hash: sha256(token), p_consent_version: GIFT_CONSENT_VERSION,
  })
  if (error || !data) return refuse(res, 'unavailable')
  if (!data.ok) return data.reason === 'daily_limit' ? refuseDay(res, campaign, now) : refuse(res, data.reason)
  if (body.optIn === true) await recordOptin(supabase, auth.user.email)
  return granted(res, data.outcome, token)
}

export async function handleCampaigns(req, res, action, { now = Date.now(), send = sendPromotion, brevo = brevoConfigured() } = {}) {
  const reading = action === 'current' || action === 'banner'
  if (!reading && !['event', 'code', 'wait', 'claim', 'account'].includes(action)) return res.status(404).json({ error: 'unknown_action' })
  if (req.method !== (reading ? 'GET' : 'POST')) return res.status(405).json({ error: 'method_not_allowed' })
  const key = campaignKey()
  if (!isSupabaseConfigured() || !key) return reading ? res.status(200).json({ campaign: null, configured: false }) : refuse(res, 'unavailable')

  try {
    const supabase = getSupabaseAdmin()
    if (reading) {
      const slug = String(req.query?.slug || '')
      const campaign = await readCampaign(supabase, action === 'current' && slug.length <= 60 && SLUG_RE.test(slug) ? slug : null)
      if (action === 'banner') {
        // Courte mise en mémoire : l'accueil ne sollicite pas la base à chaque visite.
        res.setHeader('Cache-Control', 'public, s-maxage=60')
        const { intro, seal } = cleanAppearance(campaign?.appearance)
        return res.status(200).json({ campaign: campaign?.state === 'open' ? { name: campaign.name, giftTitle: campaign.giftTitle, intro, seal } : null })
      }
      return res.status(200).json({ campaign: campaign ? publicCampaign(campaign) : null, configured: true, start: startToken(key, now) })
    }

    const body = bodyOf(req)
    if (action === 'event') {
      if (!['visit', 'open'].includes(body.type) || !SLUG_RE.test(String(body.slug)) || isLikelyBot(req.headers?.['user-agent'])) return res.status(204).end()
      if (await rateLimited(req, supabase, key, 'campaign_event', 60, 300)) return res.status(204).end()
      const campaign = await readCampaign(supabase, body.slug)
      if (campaign) await supabase.rpc('mediumia_campaign_count', { p_campaign_id: campaign.id, p_metric: body.type, p_source: cleanSource(body.source) })
      return res.status(204).end()
    }
    if (action === 'code') return await sendCode(req, res, { supabase, key, body, now, send, brevo })
    if (action === 'wait') return await joinWaitlist(req, res, { supabase, key, body, now, brevo })
    if (action === 'account') return await claimWithAccount(req, res, { supabase, key, body, now })
    return await claimGift(req, res, { supabase, key, body, now })
  } catch (error) {
    console.error('[campagnes]', action, error?.message === 'campaign_lookup_failed' ? error.message : 'handler_failed')
    // L'accueil n'affiche rien ; la page de l'enveloppe propose de réessayer.
    return action === 'banner' ? res.status(200).json({ campaign: null, configured: true }) : refuse(res, 'unavailable')
  }
}
