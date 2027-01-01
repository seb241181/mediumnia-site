/* global process */
import { captureOnce, PayPalDeclinedError } from './paypalDecline.js'
import { notePaymentDecline } from './paymentDeclineNote.js'
import { randomUUID, randomBytes, createHash } from 'node:crypto'
import { getSupabaseAdmin, isSupabaseConfigured } from './supabaseAdmin.js'
import { isPackExpired, packExpiresAt } from './chronospherePackValidity.js'
import { isCampaignGift } from './campaignAi.js'
import { getChronosphereReading } from './chronosphereReading.js'
import { buildChronosphereResumeUrl, buildChronosphereSingleUrl } from './chronosphereResume.js'
import { escapeHtml, sendEmail } from './transactionalEmail.js'
import { isTransferRef } from './transferRef.js'

const PACK_CREDITS = 3
const PACK_CONSENT_VERSION = 'chronosphere-2026-09-05-pack3-v1'
const MAX_CONSENT_VERSION = 'chronosphere-max-2026-09-23-v2'
// v1 orders created before the withdrawal-waiver wording must still capture/recover.
const MAX_ACCEPTED_CONSENT_VERSIONS = new Set([MAX_CONSENT_VERSION, 'chronosphere-max-2026-09-23-v1'])
const SINGLE_CONSENT_VERSION = 'chronosphere-2026-09-05-single-v2'
const LEGACY_CONSENT_VERSION = 'chronosphere-2026-09-02-v1'

const PACK_CONFIGS = {
  sandbox: { base: 'https://api-m.sandbox.paypal.com', amount: '1.00', displayAmount: '9.90', currency: 'EUR', referenceId: 'MEDIUMIA_CHRONOSPHERE_PACK3_SANDBOX_100', description: 'CHRONOSPHERE 999 — Pack de 3 tirages' },
  live: { base: 'https://api-m.paypal.com', amount: '9.90', displayAmount: '9.90', currency: 'EUR', referenceId: 'MEDIUMIA_CHRONOSPHERE_PACK3_990', description: 'CHRONOSPHERE 999 — Pack de 3 tirages' },
}
const MAX_CONFIGS = {
  sandbox: { base: 'https://api-m.sandbox.paypal.com', amount: '1.00', displayAmount: '19.90', currency: 'EUR', referenceId: 'MEDIUMIA_CHRONOSPHERE_MAX3_SANDBOX_100', description: 'CHRONOSPHERE MAX — Suivi de Ligne de Temps · 3 lectures' },
  live: { base: 'https://api-m.paypal.com', amount: '19.90', displayAmount: '19.90', currency: 'EUR', referenceId: 'MEDIUMIA_CHRONOSPHERE_MAX3_1990', description: 'CHRONOSPHERE MAX — Suivi de Ligne de Temps · 3 lectures' },
}
const SINGLE_CONFIGS = {
  sandbox: { base: 'https://api-m.sandbox.paypal.com', amount: '1.00', displayAmount: '5.00', currency: 'EUR', referenceId: 'MEDIUMIA_CHRONOSPHERE_SINGLE_SANDBOX_100', description: 'CHRONOSPHERE 999 — Tirage unique' },
  live: { base: 'https://api-m.paypal.com', amount: '5.00', displayAmount: '5.00', currency: 'EUR', referenceId: 'MEDIUMIA_CHRONOSPHERE_SINGLE_500', description: 'CHRONOSPHERE 999 — Tirage unique' },
}
const LEGACY_CONFIGS = {
  sandbox: { base: 'https://api-m.sandbox.paypal.com', amount: '1.00', currency: 'EUR', referenceId: 'MEDIUMIA_CHRONO_SANDBOX', description: 'CHRONOSPHERE 999 — test Sandbox' },
  live: { base: 'https://api-m.paypal.com', amount: '5.00', currency: 'EUR', referenceId: 'MEDIUMIA_CHRONOSPHERE_5', description: 'CHRONOSPHERE 999 — Tirage Oracle des Lignes de Temps' },
}

function cents(value) {
  if (!/^\d+\.\d{2}$/.test(String(value || ''))) return null
  return Math.round(Number(value) * 100)
}

function consentCustomId(version) { return `MEDIUMIA:${version}:CHRONOSPHERE` }

function runtimeConfig(configs = PACK_CONFIGS) {
  const isProduction = process.env.VERCEL_ENV === 'production'
  const env = isProduction ? 'live' : 'sandbox'
  if (isProduction && process.env.PAYPAL_CHRONOSPHERE_ENABLED !== 'true') throw new Error('chronosphere_paypal_disabled')
  return { env, ...configs[env] }
}

async function authenticatedUser(req) {
  const header = String(req.headers?.authorization || '').trim()
  const match = header.match(/^Bearer\s+(.+)$/i)
  if (!match || !isSupabaseConfigured()) return null
  const { data, error } = await getSupabaseAdmin().auth.getUser(match[1])
  if (error || !data?.user?.id) return null
  return data.user
}

async function getAccessToken(cfg) {
  const clientId = String(process.env.PAYPAL_CLIENT_ID || '').trim()
  const clientSecret = String(process.env.PAYPAL_CLIENT_SECRET || '').trim()
  if (!clientId || !clientSecret) throw new Error('paypal_not_configured')
  const auth = Buffer.from(`${clientId}:${clientSecret}`).toString('base64')
  const response = await fetch(`${cfg.base}/v1/oauth2/token`, {
    method: 'POST', headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/x-www-form-urlencoded' }, body: 'grant_type=client_credentials',
  })
  if (!response.ok) throw new Error('paypal_auth_failed')
  const data = await response.json()
  if (!data.access_token) throw new Error('paypal_auth_failed')
  return data.access_token
}

async function captureOrder(cfg, accessToken, orderId) {
  return captureOnce({ base: cfg.base, accessToken, orderId, keyPrefix: 'chrono-capture' })
}

function verifiedPayment(cfg, data, expectedCustomId) {
  const unit = (data.purchase_units || []).find((entry) => entry.reference_id === cfg.referenceId)
  const capture = unit?.payments?.captures?.find((entry) => entry.status === 'COMPLETED')
  if (!unit || !capture?.id) throw new Error('paypal_payment_invalid')
  if (capture.amount?.currency_code !== cfg.currency || capture.amount?.value !== cfg.amount) throw new Error('paypal_amount_mismatch')
  const echoedCustomId = unit.custom_id || capture.custom_id || null
  if (echoedCustomId && echoedCustomId !== expectedCustomId) throw new Error('paypal_consent_mismatch')
  return { orderId: data.id, captureId: capture.id, amount: capture.amount, capturedAt: capture.create_time || new Date().toISOString() }
}

// Relecture d'un tirage offert par le lien : jamais la date, l'heure ni le lieu de naissance,
// ni les positions qui permettraient de les retrouver. Le lien peut avoir été transféré.
export function reviewableReading(result) {
  if (!result?.cards) return null
  const sky = { ...result.sky }
  delete sky.resolvedBirthPlace
  delete sky.timeZone
  delete sky.natal
  return { ...result, profile: { fullName: result.profile?.fullName }, sky }
}

export function generateChronospherePaymentToken() {
  const token = randomBytes(32).toString('base64url')
  return { token, hash: createHash('sha256').update(token).digest('hex') }
}

export function getChronosphereProductDefinition(product, env) {
  if (env !== 'sandbox' && env !== 'live') return null
  if (product === 'single') {
    return { product, credits: 1, table: 'chronosphere_paid_draws', consentVersion: SINGLE_CONSENT_VERSION, ...SINGLE_CONFIGS[env] }
  }
  if (product === 'pack3') {
    return { product, credits: PACK_CREDITS, table: 'chronosphere_credit_packs', consentVersion: PACK_CONSENT_VERSION, productType: 'pack3', ...PACK_CONFIGS[env] }
  }
  if (product === 'max3') {
    return { product, credits: PACK_CREDITS, table: 'chronosphere_credit_packs', consentVersion: MAX_CONSENT_VERSION, productType: 'max3', ...MAX_CONFIGS[env] }
  }
  return null
}

async function captureSingleDraw({ supabase, orderId }) {
  const { data: draw, error } = await supabase.from('chronosphere_paid_draws')
    .select('id, status, consent_version, consent_accepted_at, paypal_env, amount_cents, currency, paypal_capture_id')
    .eq('paypal_order_id', orderId).maybeSingle()
  if (error) throw new Error('draw_lookup_failed')
  if (!draw) return null

  if (isTransferRef(draw.paypal_capture_id)) throw new Error('already_paid_by_transfer')

  const isNewSingle = draw.consent_version === SINGLE_CONSENT_VERSION
  const configs = isNewSingle ? SINGLE_CONFIGS : LEGACY_CONFIGS
  const expectedConsent = isNewSingle ? SINGLE_CONSENT_VERSION : LEGACY_CONSENT_VERSION
  const cfg = runtimeConfig(configs)
  if (draw.consent_version !== expectedConsent || !draw.consent_accepted_at) throw new Error('paypal_consent_mismatch')
  if (draw.paypal_env !== cfg.env || draw.amount_cents !== cents(cfg.amount) || draw.currency !== cfg.currency) throw new Error('paypal_payment_invalid')

  const payment = verifiedPayment(cfg, await captureOrder(cfg, await getAccessToken(cfg), orderId), consentCustomId(expectedConsent))
  if (payment.orderId !== orderId) throw new Error('paypal_payment_invalid')
  const { data: updated, error: updateError } = await supabase.from('chronosphere_paid_draws')
    .update({ status: 'ready', paypal_capture_id: payment.captureId, captured_at: payment.capturedAt })
    .eq('paypal_order_id', payment.orderId).eq('status', 'payment_pending').select('id').maybeSingle()
  if (updateError) throw new Error('capture_update_failed')
  if (!updated) {
    const { data: capturedDraw, error: capturedDrawError } = await supabase.from('chronosphere_paid_draws')
      .select('paypal_capture_id').eq('paypal_order_id', orderId).maybeSingle()
    if (capturedDrawError) throw new Error('draw_lookup_failed')
    if (capturedDraw?.paypal_capture_id !== payment.captureId) throw new Error('capture_update_failed')
  }
  return { status: 'COMPLETED', product: 'single', orderId: payment.orderId, captureId: payment.captureId, amount: payment.amount, legacy: !isNewSingle }
}

// Virement reçu : tirage ou pack ouvert, avec un nouveau lien personnel par e-mail
// (seule l'empreinte du premier est conservée). Le suivi MAX s'ouvre depuis le compte.
export async function openChronosphereByTransfer(supabase, { orderId, ref, email, firstName = null, now = new Date(), send = sendEmail }) {
  const token = generateChronospherePaymentToken()
  let product = null
  for (const table of ['chronosphere_credit_packs', 'chronosphere_paid_draws']) {
    const single = table === 'chronosphere_paid_draws'
    const { data: row, error } = await supabase.from(table).select(single ? 'id, status, paypal_capture_id' : 'id, status, paypal_capture_id, product_type, credits_total')
      .eq('paypal_order_id', orderId).maybeSingle()
    if (error) throw new Error('chronosphere_open_failed')
    if (!row) continue
    product = single ? 'single' : row.product_type
    if (row.paypal_capture_id && row.paypal_capture_id !== ref) return { error: 'already_paid' }
    if (!row.paypal_capture_id && row.status !== 'payment_pending') return { error: 'order_unavailable' }
    const paid = { paypal_capture_id: ref, captured_at: now.toISOString() }
    const change = {
      ...(product === 'max3' ? {} : { [single ? 'draw_token_hash' : 'pack_token_hash']: token.hash }),
      ...(row.paypal_capture_id ? {} : single ? { status: 'ready', ...paid } : { status: 'active', credits_remaining: row.credits_total, ...paid }),
    }
    if (Object.keys(change).length) {
      const { data: opened, error: openError } = await supabase.from(table).update(change).eq('id', row.id).eq('status', row.status).select('id').maybeSingle()
      if (openError || !opened) throw new Error('chronosphere_open_failed')
    }
    break
  }
  if (!product) return { error: 'order_unavailable' }
  const url = product === 'single' ? buildChronosphereSingleUrl(token.token) : product === 'max3' ? 'https://mediumia.fr/chronosphere-max' : buildChronosphereResumeUrl(token.token)
  const what = { single: 'Votre tirage ChronoSphère est ouvert.', pack3: 'Vos 3 tirages ChronoSphère sont ouverts, à utiliser dans les 6 mois.', max3: 'Votre suivi ChronoSphère MAX est ouvert, avec 3 lectures à faire dans les 6 mois. Connectez-vous avec le compte utilisé pour la commande.' }[product]
  const note = product === 'max3' ? '' : 'Ce lien est personnel. Gardez cet e-mail pour le retrouver.'
  const hello = firstName ? `Bonjour ${firstName},` : 'Bonjour,'
  const sent = await send({
    to: email, subject: 'Votre virement est bien reçu : votre ChronoSphère est ouverte',
    text: [hello, `Votre virement est bien reçu, merci. ${what}`, url, note, 'Sébastien · MediumIA'].filter(Boolean).join('\n\n'),
    html: `<div style="font-family:Georgia,serif;color:#1A1535;max-width:620px;line-height:1.55"><p>${escapeHtml(hello)}</p><p>Votre virement est bien reçu, merci. ${escapeHtml(what)}</p><p style="margin:26px 0"><a href="${escapeHtml(url)}" style="display:inline-block;background:#C9A84C;color:#1A1535;text-decoration:none;padding:14px 22px;border-radius:8px;font-weight:700">Ouvrir ma ChronoSphère</a></p>${note ? `<p style="font-size:14px;color:#59516b">${escapeHtml(note)}</p>` : ''}<p>Sébastien · MediumIA</p></div>`,
    idempotencyKey: `transfer-chronosphere/${ref}/${token.hash.slice(0, 12)}`,
  }).catch(() => ({ status: 'error' }))
  // Sans cet e-mail, la personne n'a pas son lien : l'ouverture reste à reprendre.
  if (sent.status !== 'sent') throw new Error('chronosphere_email_failed')
  return { ok: true, email: 'sent' }
}

export async function handleChronospherePayPal(req, res, action) {
  let packCfg
  let singleCfg
  try {
    packCfg = runtimeConfig(PACK_CONFIGS)
    singleCfg = runtimeConfig(SINGLE_CONFIGS)
  } catch (error) {
    return res.status(error?.message === 'chronosphere_paypal_disabled' ? 404 : 503).json({ error: error?.message === 'chronosphere_paypal_disabled' ? 'not_found' : (error?.message || 'paypal_unavailable') })
  }

  if (action === 'config') {
    if (req.method !== 'GET') return res.status(405).json({ error: 'method_not_allowed' })
    const clientId = String(process.env.PAYPAL_CLIENT_ID || '').trim()
    if (!clientId) return res.status(500).json({ error: 'paypal_not_configured' })
    const single = getChronosphereProductDefinition('single', singleCfg.env)
    const pack = getChronosphereProductDefinition('pack3', packCfg.env)
    const max = getChronosphereProductDefinition('max3', packCfg.env)
    return res.status(200).json({
      clientId,
      env: packCfg.env,
      products: {
        single: { amount: single.amount, displayAmount: single.displayAmount, currency: single.currency, credits: single.credits, consentVersion: single.consentVersion },
        pack3: { amount: pack.amount, displayAmount: pack.displayAmount, currency: pack.currency, credits: pack.credits, consentVersion: pack.consentVersion },
        max3: { amount: max.amount, displayAmount: max.displayAmount, currency: max.currency, credits: max.credits, consentVersion: max.consentVersion },
      },
    })
  }

  if (action === 'status') {
    if (req.method !== 'POST') return res.status(405).json({ error: 'method_not_allowed' })
    if (!isSupabaseConfigured()) return res.status(404).json({ valid: false })

    const packToken = typeof req.body?.packToken === 'string' ? req.body.packToken.trim() : ''
    const requestedProduct = req.body?.product === 'max3' ? 'max3' : null
    const supabase = getSupabaseAdmin()
    let pack = null
    let lookupError = null
    let user = null
    let resumeMode = 'token'

    if (packToken) {
      const tokenHash = createHash('sha256').update(packToken).digest('hex')
      const lookup = await supabase.from('chronosphere_credit_packs')
        .select('id, user_id, product_type, credits_remaining, credits_total, status, created_at, captured_at, grant_reference')
        .eq('pack_token_hash', tokenHash).maybeSingle()
      pack = lookup.data
      lookupError = lookup.error
    } else if (requestedProduct === 'max3') {
      user = await authenticatedUser(req)
      if (!user) return res.status(401).json({ error: 'auth_required', valid: false })
      const lookup = await supabase.from('chronosphere_credit_packs')
        .select('id, user_id, product_type, credits_remaining, credits_total, status, created_at, captured_at')
        .eq('user_id', user.id)
        .eq('product_type', 'max3')
        .in('status', ['active', 'exhausted'])
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle()
      pack = lookup.data
      lookupError = lookup.error
      resumeMode = 'account'
    } else {
      return res.status(404).json({ valid: false })
    }

    if (lookupError) return res.status(503).json({ error: 'pack_status_unavailable' })
    if (!pack) return res.status(404).json({ valid: false })

    let maxTimeline = null
    let maxProfile = null
    let resumedPackToken = null
    if (pack.product_type === 'max3') {
      user ||= await authenticatedUser(req)
      if (!user || user.id !== pack.user_id) return res.status(401).json({ error: 'auth_required', valid: false })

      if (resumeMode === 'account') {
        const replacement = generateChronospherePaymentToken()
        const { data: rotated, error: rotateError } = await supabase.from('chronosphere_credit_packs')
          .update({ pack_token_hash: replacement.hash })
          .eq('id', pack.id)
          .eq('user_id', user.id)
          .eq('product_type', 'max3')
          .select('id')
          .maybeSingle()
        if (rotateError || !rotated) return res.status(503).json({ error: 'max_resume_unavailable' })
        resumedPackToken = replacement.token
      }

      const { data: profile, error: profileError } = await supabase.from('mediumia_profiles')
        .select('full_name, birth_date, birth_time, birth_place')
        .eq('user_id', user.id)
        .maybeSingle()
      if (profileError) return res.status(503).json({ error: 'max_profile_unavailable' })
      maxProfile = profile ? {
        fullName: profile.full_name || '',
        birthDate: profile.birth_date || '',
        birthTime: profile.birth_time ? String(profile.birth_time).slice(0, 5) : '',
        birthPlace: profile.birth_place || '',
      } : null

      const { data: timeline, error: timelineError } = await supabase.from('chronosphere_timelines')
        .select('id, title, theme, status, created_at, updated_at, memory_consent_at')
        .eq('max_pack_id', pack.id).eq('user_id', user.id).maybeSingle()
      if (timelineError) return res.status(503).json({ error: 'max_timeline_unavailable' })
      if (timeline) {
        const { data: entries, error: entriesError } = await supabase.from('chronosphere_timeline_entries')
          .select('id, sequence_number, read_at, snapshot_json, comparison_json, source_draw_id')
          .eq('timeline_id', timeline.id).eq('user_id', user.id).order('sequence_number', { ascending: true })
        if (entriesError) return res.status(503).json({ error: 'max_timeline_unavailable' })
        // Textes complets déjà enregistrés (jamais régénérés) : uniquement les
        // tirages de CE pack, pour son propriétaire connecté, et seulement si le
        // consentement de mémoire existe. Aucune donnée de naissance n'est renvoyée.
        const fullReadings = new Map()
        const drawIds = (entries || []).map((entry) => entry.source_draw_id).filter(Boolean)
        if (timeline.memory_consent_at && drawIds.length) {
          const { data: draws } = await supabase.from('chronosphere_pack_draws')
            .select('id, result_json')
            .eq('pack_id', pack.id).eq('status', 'completed').in('id', drawIds)
          for (const draw of draws || []) {
            const result = draw.result_json
            if (!result) continue
            fullReadings.set(draw.id, {
              reading: getChronosphereReading(result),
              cards: (result.cards || []).map((card) => ({
                number: card.number, name: card.name, block: card.block, astre: card.astre || null,
              })),
            })
          }
        }
        maxTimeline = {
          id: timeline.id,
          title: timeline.title,
          theme: timeline.theme,
          status: timeline.status,
          createdAt: timeline.created_at,
          updatedAt: timeline.updated_at,
          entries: (entries || []).map((entry) => ({
            id: entry.id,
            sequenceNumber: entry.sequence_number,
            readAt: entry.read_at,
            snapshot: entry.snapshot_json ? { ...entry.snapshot_json, sourceDraw: undefined } : null,
            comparison: entry.comparison_json || null,
            fullReading: fullReadings.get(entry.source_draw_id) || null,
          })),
        }
      }
    }

    const expired = isPackExpired(pack)
    // Tirage offert déjà fait : la lecture n'a pas été envoyée par e-mail, le détenteur du
    // lien personnel la relit ici (jamais régénérée, aucun appel à l'IA).
    const campaignGift = isCampaignGift(pack)
    let savedReading = null
    if (campaignGift && !expired && pack.credits_remaining === 0) {
      const { data: draws, error: readingError } = await supabase.from('chronosphere_pack_draws')
        .select('result_json').eq('pack_id', pack.id).eq('status', 'completed').order('completed_at', { ascending: false }).limit(1)
      if (readingError) return res.status(503).json({ error: 'pack_status_unavailable' })
      savedReading = reviewableReading(draws?.[0]?.result_json)
    }
    return res.status(200).json({
      valid: true,
      product: pack.product_type === 'max3' ? 'max3' : 'pack3',
      // An expired pack reads as used up: its remaining draws are no longer available.
      creditsRemaining: expired ? 0 : pack.credits_remaining,
      expired,
      expiresAt: packExpiresAt(pack),
      creditsTotal: pack.credits_total,
      status: pack.status,
      resumeMode,
      ...(campaignGift ? { campaignGift } : {}),
      ...(savedReading ? { savedReading } : {}),
      ...(resumedPackToken ? { packToken: resumedPackToken } : {}),
      maxTimeline,
      maxProfile,
    })
  }

  if (action === 'create') {
    if (req.method !== 'POST') return res.status(405).json({ error: 'method_not_allowed' })
    if (req.body?.consentAccepted !== true) return res.status(400).json({ error: 'consent_required' })
    const product = req.body?.product
    const productDefinition = getChronosphereProductDefinition(product, packCfg.env)
    if (!productDefinition) return res.status(400).json({ error: 'invalid_product' })
    if (!isSupabaseConfigured()) return res.status(500).json({ error: 'supabase_not_configured' })
    try {
      const maxUser = product === 'max3' ? await authenticatedUser(req) : null
      if (product === 'max3' && !maxUser) return res.status(401).json({ error: 'auth_required' })
      const cfg = product === 'single' ? singleCfg : (product === 'max3' ? runtimeConfig(MAX_CONFIGS) : packCfg)
      const consentVersion = productDefinition.consentVersion
      const accessToken = await getAccessToken(cfg)
      const response = await fetch(`${cfg.base}/v2/checkout/orders`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${accessToken}`, 'Content-Type': 'application/json', 'PayPal-Request-Id': randomUUID() },
        body: JSON.stringify({
          intent: 'CAPTURE',
          purchase_units: [{ reference_id: cfg.referenceId, description: cfg.description, amount: { currency_code: cfg.currency, value: cfg.amount }, custom_id: consentCustomId(consentVersion) }],
          payment_source: { paypal: { experience_context: { shipping_preference: 'NO_SHIPPING', user_action: 'PAY_NOW' } } },
        }),
      })
      const data = await response.json().catch(() => ({}))
      if (!response.ok || !data.id) throw new Error('paypal_create_order_failed')
      const token = generateChronospherePaymentToken()
      const supabase = getSupabaseAdmin()
      const { error: insertError } = product === 'single'
        ? await supabase.from('chronosphere_paid_draws').insert({
          draw_token_hash: token.hash, paypal_order_id: data.id, paypal_env: cfg.env, amount_cents: cents(cfg.amount), currency: cfg.currency,
          status: 'payment_pending', consent_version: SINGLE_CONSENT_VERSION, consent_accepted_at: new Date().toISOString(),
        })
        : await supabase.from('chronosphere_credit_packs').insert({
          pack_token_hash: token.hash, paypal_order_id: data.id, paypal_env: cfg.env, amount_cents: cents(cfg.amount), currency: cfg.currency,
          credits_total: PACK_CREDITS, credits_remaining: 0, status: 'payment_pending',
          consent_version: product === 'max3' ? MAX_CONSENT_VERSION : PACK_CONSENT_VERSION,
          consent_accepted_at: new Date().toISOString(),
          product_type: product === 'max3' ? 'max3' : 'pack3',
          user_id: product === 'max3' ? maxUser.id : null,
        })
      if (insertError) throw new Error(product === 'single' ? 'draw_insert_failed' : 'pack_insert_failed')
      return product === 'single'
        ? res.status(201).json({ id: data.id, product, drawToken: token.token })
        : res.status(201).json({ id: data.id, product, packToken: token.token, credits: PACK_CREDITS })
    } catch (error) {
      const code = error?.message || 'paypal_create_order_failed'
      console.error('[chronosphere-paypal] create failed:', code)
      return res.status(['paypal_not_configured', 'supabase_not_configured'].includes(code) ? 500 : code === 'already_paid_by_transfer' ? 409 : 502).json({ error: code })
    }
  }

  if (action === 'capture') {
    if (req.method !== 'POST') return res.status(405).json({ error: 'method_not_allowed' })
    const orderId = typeof req.body?.orderId === 'string' ? req.body.orderId.trim() : ''
    if (!/^[A-Za-z0-9_-]{5,80}$/.test(orderId)) return res.status(400).json({ error: 'invalid_order_id' })
    if (!isSupabaseConfigured()) return res.status(500).json({ error: 'supabase_not_configured' })
    try {
      const supabase = getSupabaseAdmin()
      const { data: pack, error: lookupError } = await supabase.from('chronosphere_credit_packs')
        .select('id, user_id, product_type, status, consent_version, consent_accepted_at, paypal_env, amount_cents, currency, paypal_capture_id, credits_remaining, credits_total')
        .eq('paypal_order_id', orderId).maybeSingle()
      if (lookupError) throw new Error('pack_lookup_failed')
      if (!pack) {
        const single = await captureSingleDraw({ supabase, orderId })
        if (single) return res.status(200).json(single)
        throw new Error('pack_not_found')
      }
      if (isTransferRef(pack.paypal_capture_id)) throw new Error('already_paid_by_transfer')
      const isMax = pack.product_type === 'max3' || MAX_ACCEPTED_CONSENT_VERSIONS.has(pack.consent_version)
      const packUser = isMax ? await authenticatedUser(req) : null
      if (isMax && (!packUser || packUser.id !== pack.user_id)) return res.status(401).json({ error: 'auth_required' })
      const expectedConsent = !isMax
        ? PACK_CONSENT_VERSION
        : MAX_ACCEPTED_CONSENT_VERSIONS.has(pack.consent_version) ? pack.consent_version : MAX_CONSENT_VERSION
      const cfg = isMax ? runtimeConfig(MAX_CONFIGS) : packCfg
      if (pack.consent_version !== expectedConsent || !pack.consent_accepted_at) throw new Error('paypal_consent_mismatch')
      if (pack.paypal_env !== cfg.env || pack.amount_cents !== cents(cfg.amount) || pack.currency !== cfg.currency) throw new Error('paypal_payment_invalid')
      const payment = verifiedPayment(cfg, await captureOrder(cfg, await getAccessToken(cfg), orderId), consentCustomId(expectedConsent))
      if (payment.orderId !== orderId) throw new Error('paypal_payment_invalid')
      const { data: updated, error: updateError } = await supabase.from('chronosphere_credit_packs')
        .update({ status: 'active', credits_remaining: PACK_CREDITS, paypal_capture_id: payment.captureId, captured_at: payment.capturedAt })
        .eq('paypal_order_id', payment.orderId).eq('status', 'payment_pending').select('credits_remaining, credits_total, status, paypal_capture_id').maybeSingle()
      if (updateError) throw new Error('capture_update_failed')
      let state = updated
      if (!state) {
        const { data: capturedPack, error: capturedPackError } = await supabase.from('chronosphere_credit_packs')
          .select('credits_remaining, credits_total, status, paypal_capture_id').eq('paypal_order_id', orderId).maybeSingle()
        if (capturedPackError) throw new Error('pack_lookup_failed')
        if (capturedPack?.paypal_capture_id !== payment.captureId) throw new Error('capture_update_failed')
        state = capturedPack
      }
      return res.status(200).json({ status: 'COMPLETED', product: isMax ? 'max3' : 'pack3', orderId: payment.orderId, captureId: payment.captureId, amount: payment.amount, creditsRemaining: state.credits_remaining, creditsTotal: state.credits_total, packStatus: state.status })
    } catch (error) {
      const code = error?.message || 'paypal_capture_failed'
      console.error('[chronosphere-paypal] capture failed:', code)
      if (error instanceof PayPalDeclinedError) {
        await notePaymentDecline(getSupabaseAdmin(), { source: 'chronosphere', orderId, env: packCfg.env, ...error.buyer, label: 'ChronoSphère' })
        return res.status(402).json({ error: code, restartable: error.restartable })
      }
      return res.status(['paypal_not_configured', 'supabase_not_configured'].includes(code) ? 500 : code === 'already_paid_by_transfer' ? 409 : 502).json({ error: code })
    }
  }

  return res.status(400).json({ error: 'invalid_chronosphere_paypal_action' })
}
