/* global process, Buffer */
/**
 * Campagnes événementielles, côté public. api/rdv-config.js?campaignAction=<action>
 *
 *   GET  current   la campagne à afficher, son état, un jeton de départ
 *   GET  banner    invitation discrète de l'accueil (seulement si la campagne est ouverte)
 *   POST event     compte une visite ou une ouverture (aucune donnée personnelle)
 *   POST code      envoie un code à l'adresse donnée
 *   POST claim     vérifie le code (ou le lien reçu) et attribue le cadeau
 *
 * Dates, quota, doublons et plafonds sont décidés par la base, sous verrou
 * (mediumia_campaign_request_code / _claim) : ce fichier ne fait que les appeler.
 * L'adresse n'est jamais écrite en clair ni journalisée ; l'IP non plus (empreinte HMAC).
 */
import { createHash, createHmac, randomBytes, randomInt, timingSafeEqual } from 'node:crypto'
import { getSupabaseAdmin, isSupabaseConfigured } from './supabaseAdmin.js'
import { escapeHtml, sendEmail } from './transactionalEmail.js'
import { isLikelyBot } from './mediumiaAnalytics.js'
import { MARKETING_CONSENT_SHA256, unsubscribeTokenFor } from './marketingConsent.js'
import { MARKETING_CONSENT_VERSION } from './marketingConsentText.js'
import { CAMPAIGN_PATH, cleanAppearance, cleanSource } from './campaignOptions.js'

const GIFT_CONSENT_VERSION = 'courtesy-2026-v1'
const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/
const SLUG_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/
// Entre l'arrivée sur la page et la demande : ni instantané (robot), ni la veille.
export const START_MIN_MS = 2_500
export const START_MAX_MS = 3 * 3_600_000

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

const linkToken = (slug, emailHash) => `${slug}.${Buffer.from(emailHash, 'hex').toString('base64url')}.${randomBytes(24).toString('base64url')}`
function readLink(value) {
  const [slug, mail, nonce, extra] = String(value ?? '').split('.')
  if (extra !== undefined || !SLUG_RE.test(slug || '') || !/^[A-Za-z0-9_-]{43}$/.test(mail || '') || !/^[A-Za-z0-9_-]{32}$/.test(nonce || '')) return null
  return { slug, emailHash: Buffer.from(mail, 'base64url').toString('hex'), linkHash: sha256(value) }
}

function publicBase() {
  const preview = process.env.VERCEL_ENV === 'preview' ? (process.env.VERCEL_BRANCH_URL || process.env.VERCEL_URL) : null
  return preview ? `https://${preview}` : 'https://mediumia.fr'
}

export function buildGiftCodeEmail({ campaign, code, link }) {
  const shown = `${code.slice(0, 3)} ${code.slice(3)}`
  const safe = escapeHtml(link)
  return {
    subject: `Votre code : ${shown}, pour ${campaign.name}`,
    html: `<!doctype html><html><body style="margin:0;background:#f5f0e6;font-family:Georgia,serif"><table width="100%" cellspacing="0" cellpadding="0" border="0"><tr><td align="center" style="padding:32px 16px"><table width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:560px;background:#fffdf8">
<tr><td style="background:#0b1130;padding:28px 32px;color:#fffaf0"><p style="margin:0;color:#e4c77a;font-size:12px;letter-spacing:2px">MEDIUMIA</p><h1 style="margin:12px 0 0;font-size:24px;font-weight:normal">${escapeHtml(campaign.name)}</h1></td></tr>
<tr><td style="padding:28px 32px;color:#3d3650;font-size:16px;line-height:1.65"><p style="margin-top:0">Bonjour,</p><p>Voici le code qui ouvre votre cadeau : <strong>${escapeHtml(campaign.giftTitle)}</strong>.</p>
<p style="text-align:center;margin:26px 0;font-size:32px;letter-spacing:6px;color:#1a1535"><strong>${shown}</strong></p>
<p>Recopiez-le sur la page, il est valable 20 minutes. Vous pouvez aussi cliquer ici :</p>
<p style="text-align:center;margin:26px 0"><a href="${safe}" style="display:inline-block;background:#0b1130;color:#e4c77a;text-decoration:none;padding:14px 26px;border-radius:8px;font-weight:bold">Recevoir mon tirage</a></p>
<p>Gardez cet e-mail : son bouton vous ramènera à votre cadeau si vous préférez faire votre tirage plus tard.</p>
<p style="font-size:13px;color:#6f687e">Aucun paiement ni aucune carte bancaire ne vous seront demandés. Si vous n’êtes pas à l’origine de cette demande, ignorez simplement cet e-mail.</p>
<p style="margin-bottom:0">Lumïa et Sébastien · MediumIA</p></td></tr></table></td></tr></table></body></html>`,
    text: `Bonjour,\n\nVoici le code qui ouvre votre cadeau (${campaign.giftTitle}) : ${shown}\n\nRecopiez-le sur la page, il est valable 20 minutes. Vous pouvez aussi ouvrir ce lien :\n${link}\n\nGardez cet e-mail : son lien vous ramènera à votre cadeau si vous préférez faire votre tirage plus tard.\n\nAucun paiement ni aucune carte bancaire ne vous seront demandés. Si vous n’êtes pas à l’origine de cette demande, ignorez simplement cet e-mail.\n\nLumïa et Sébastien · MediumIA`,
  }
}

const MESSAGES = {
  invalid_email: 'Vérifiez votre adresse e-mail.',
  disposable_email: 'Utilisez votre adresse habituelle : votre lecture y sera envoyée.',
  session_expired: 'La page est ouverte depuis longtemps. Rechargez-la, puis recommencez.',
  too_fast: 'Un instant, puis réessayez.',
  rate_limited: 'Trop de demandes depuis cette connexion. Réessayez un peu plus tard.',
  too_soon: 'Un code vient de partir. Regardez votre boîte de réception, ou réessayez dans une minute.',
  too_many: 'Plusieurs codes ont déjà été envoyés à cette adresse aujourd’hui. Réessayez demain.',
  daily_limit: 'Beaucoup d’enveloppes ont été ouvertes aujourd’hui. Revenez demain : la vôtre vous attendra, dans la limite des cadeaux disponibles.',
  email_failed: 'L’e-mail n’est pas parti. Réessayez dans un instant.',
  code_invalid: 'Ce code n’est pas valable, ou il a expiré. Vérifiez-le ou demandez-en un nouveau.',
  code_locked: 'Trop d’essais avec ce code. Demandez-en un nouveau.',
  link_expired: 'Ce lien n’est plus valable. Demandez un nouveau code.',
  upcoming: 'Cette enveloppe n’est pas encore ouverte.',
  ended: 'Cette campagne est terminée. Merci à toutes les personnes qui y ont participé.',
  paused: 'Cette campagne fait une pause. Revenez un peu plus tard.',
  full: 'Tous les cadeaux ont trouvé leur destinataire. Merci de votre intérêt.',
  not_found: 'Cette campagne n’est pas disponible.',
  unavailable: 'Le service est momentanément indisponible. Réessayez dans quelques instants.',
}
const STATUS = { invalid_email: 400, disposable_email: 400, session_expired: 400, code_invalid: 400, code_locked: 400, link_expired: 400, too_fast: 429, rate_limited: 429, too_soon: 429, too_many: 429, daily_limit: 429, email_failed: 502, not_found: 404, unavailable: 503 }
const refuse = (res, reason) => {
  const error = MESSAGES[reason] ? reason : 'not_found'
  return res.status(STATUS[error] || 409).json({ error, message: MESSAGES[error] })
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
  const { slug, name, giftTitle, giftDescription, message, startsAt, endsAt, quota, state } = campaign
  return { slug, name, giftTitle, giftDescription, message: message || null, startsAt, endsAt, quota, state, appearance: cleanAppearance(campaign.appearance) }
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

async function sendCode(req, res, { supabase, key, body, now, send }) {
  // Champ caché rempli : robot. Il croit avoir réussi, rien ne part.
  if (String(body.website ?? '').trim()) return res.status(200).json({ ok: true })
  const age = startAge(key, body.start, now)
  if (!(age <= START_MAX_MS)) return refuse(res, 'session_expired')
  if (age < START_MIN_MS) return refuse(res, 'too_fast')
  const canonical = canonicalEmail(body.email)
  if (!canonical) return refuse(res, 'invalid_email')
  if (isDisposable(canonical)) return refuse(res, 'disposable_email')
  if (await rateLimited(req, supabase, key, 'campaign_code', 10, 25)) return refuse(res, 'rate_limited')
  const campaign = await readCampaign(supabase, SLUG_RE.test(String(body.slug)) ? body.slug : '-')
  if (!campaign) return refuse(res, 'not_found')

  const email = String(body.email).trim().toLowerCase()
  const emailHash = sha256(canonical)
  const code = String(randomInt(0, 1_000_000)).padStart(6, '0')
  const link = linkToken(campaign.slug, emailHash)
  const { data, error } = await supabase.rpc('mediumia_campaign_request_code', {
    p_campaign_id: campaign.id, p_email_hash: emailHash, p_contact_hash: sha256(email),
    p_code_hash: codeHash(key, campaign.id, emailHash, code), p_link_hash: sha256(link),
    p_source: cleanSource(body.source), p_optin_email: body.optIn === true ? email : null,
  })
  if (error || !data) return refuse(res, 'unavailable')
  if (!data.ok) return refuse(res, data.reason)

  const result = await send({
    to: email, ...buildGiftCodeEmail({ campaign, code, link: `${publicBase()}${CAMPAIGN_PATH}#cadeau=${link}` }),
    idempotencyKey: `campagne-code/${data.id}`, messageType: 'campaign_code',
  }).catch(() => ({ status: 'error', uncertain: true }))
  if (result?.status !== 'sent') {
    // Refus franc : la demande est retirée pour pouvoir recommencer tout de suite.
    if (!result?.uncertain) await supabase.from('mediumia_campaign_codes').delete().eq('id', data.id)
    return refuse(res, 'email_failed')
  }
  return res.status(200).json({ ok: true })
}

const codeHash = (key, campaignId, emailHash, code) => sign(key, `campaign-code:v1:${campaignId}:${emailHash}:${code}`).toString('hex')

async function claimGift(req, res, { supabase, key, body }) {
  const link = body.link ? readLink(body.link) : null
  if (body.link && !link) return refuse(res, 'link_expired')
  const canonical = link ? null : canonicalEmail(body.email)
  const code = String(body.code ?? '').replace(/\D/g, '')
  if (!link && !canonical) return refuse(res, 'invalid_email')
  if (!link && code.length !== 6) return refuse(res, 'code_invalid')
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
  if (data.outcome === 'already_used') return res.status(200).json({ outcome: 'already_used' })
  // Le jeton voyage dans le fragment : il n'apparaît dans aucun journal.
  return res.status(200).json({ outcome: data.outcome, url: `/chronosphere#resume=${token}` })
}

export async function handleCampaigns(req, res, action, { now = Date.now(), send = sendEmail } = {}) {
  const reading = action === 'current' || action === 'banner'
  if (!reading && !['event', 'code', 'claim'].includes(action)) return res.status(404).json({ error: 'unknown_action' })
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
    return action === 'code' ? await sendCode(req, res, { supabase, key, body, now, send }) : await claimGift(req, res, { supabase, key, body })
  } catch (error) {
    console.error('[campagnes]', action, error?.message === 'campaign_lookup_failed' ? error.message : 'handler_failed')
    // L'accueil n'affiche rien ; la page de l'enveloppe propose de réessayer.
    return action === 'banner' ? res.status(200).json({ campaign: null, configured: true }) : refuse(res, 'unavailable')
  }
}
