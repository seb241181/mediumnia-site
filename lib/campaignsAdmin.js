/* global process */
/**
 * Rubrique « Campagnes » de l'espace de Sébastien (api/rdv-admin.js?action=campaigns).
 * L'accès administrateur est vérifié avant l'appel.
 *
 *   GET              campagnes et statistiques
 *   POST save        crée ou modifie (contenu, dates, quota, apparence, plafonds)
 *   POST status      active ou suspend : la suspension ferme l'enveloppe, les cadeaux
 *                    déjà reçus restent utilisables
 *   POST emergency   arrêt d'urgence : plus de cadeau ni d'appel IA pour la campagne
 */
import { DateTime } from 'luxon'
import { cleanAppearance, cleanCampaign, slugFor } from './campaignOptions.js'
import { brevoConfigured } from './brevoEmail.js'

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const FIELDS = 'id, slug, name, gift_title, gift_description, message, appearance, starts_at, ends_at, quota, granted_count, status, emergency_stop, ai_budget_microusd, daily_email_limit, email_provider, updated_at'
const ZONE = 'Europe/Paris'
const reply = (status, body) => ({ status, body })

// Jours de Paris → instants, fin exclue (le lendemain à minuit).
export function campaignWindow(startDay, endDay) {
  return {
    starts_at: DateTime.fromISO(startDay, { zone: ZONE }).startOf('day').toUTC().toISO(),
    ends_at: DateTime.fromISO(endDay, { zone: ZONE }).plus({ days: 1 }).startOf('day').toUTC().toISO(),
  }
}

export function campaignState(row, now = Date.now()) {
  if (row.status === 'draft') return 'draft'
  if (now >= Date.parse(row.ends_at)) return 'ended'
  if (row.emergency_stop || row.status === 'suspended') return 'paused'
  if (now < Date.parse(row.starts_at)) return 'upcoming'
  return row.granted_count >= row.quota ? 'full' : 'open'
}

function present(row, stats, now, { reserved = 0, waiting = 0 } = {}) {
  return {
    id: row.id, slug: row.slug, name: row.name, giftTitle: row.gift_title, giftDescription: row.gift_description, message: row.message,
    appearance: cleanAppearance(row.appearance),
    startDay: DateTime.fromISO(row.starts_at, { zone: ZONE }).toISODate(),
    endDay: DateTime.fromISO(row.ends_at, { zone: ZONE }).minus({ milliseconds: 1 }).toISODate(),
    quota: row.quota, granted: row.granted_count, reserved, waiting, status: row.status, emergencyStop: row.emergency_stop, state: campaignState(row, now),
    aiBudgetUsd: Math.round(Number(row.ai_budget_microusd) / 1_000_000), dailyEmailLimit: row.daily_email_limit, emailProvider: row.email_provider || 'resend', stats,
  }
}

async function overview(db, { env, now }) {
  const { data, error } = await db.from('mediumia_campaigns').select(FIELDS).order('starts_at', { ascending: false }).limit(12)
  if (error) return reply(503, { error: 'campaigns_unavailable' })
  const campaigns = await Promise.all((data || []).map(async (row) => {
    // Paiements d'essai (sandbox) comptés seulement hors production.
    const stats = await db.rpc('mediumia_campaign_stats', { p_campaign_id: row.id, p_include_sandbox: Boolean(env.VERCEL_ENV) && env.VERCEL_ENV !== 'production' })
    const line = await db.rpc('mediumia_campaign_waiting', { p_campaign_id: row.id })
    return present(row, stats.error ? null : stats.data, now, line.error ? {} : line.data || {})
  }))
  // Présence de la clé seulement, jamais sa valeur.
  return reply(200, { campaigns, brevoReady: brevoConfigured(env) })
}

async function save(db, userId, input, env) {
  const { campaign, error } = cleanCampaign(input)
  if (error) return reply(400, { error })
  // Sans clé, les liens repasseraient par Resend : on ne laisse pas croire le contraire.
  if (campaign.emailProvider === 'brevo' && !brevoConfigured(env)) return reply(409, { error: 'brevo_not_configured' })
  const row = {
    name: campaign.name, gift_title: campaign.giftTitle, gift_description: campaign.giftDescription, message: campaign.message, appearance: campaign.appearance,
    ...campaignWindow(campaign.startDay, campaign.endDay), quota: campaign.quota, daily_email_limit: campaign.dailyEmailLimit,
    ai_budget_microusd: campaign.aiBudgetUsd * 1_000_000, updated_at: new Date().toISOString(), updated_by: userId,
    ...(campaign.emailProvider ? { email_provider: campaign.emailProvider } : {}),
  }
  if (input.id) {
    if (!UUID.test(input.id)) return reply(400, { error: 'invalid_request' })
    const { data, error: failed } = await db.from('mediumia_campaigns').update(row).eq('id', input.id).select('id').maybeSingle()
    // 23514 : la base refuse un quota plus bas que les cadeaux déjà donnés.
    if (failed) return failed.code === '23514' ? reply(409, { error: 'quota_below_granted' }) : reply(503, { error: 'campaigns_unavailable' })
    return data ? reply(200, { id: data.id }) : reply(404, { error: 'campaign_not_found' })
  }
  const slug = slugFor(campaign.name)
  for (const candidate of [slug, `${slug}-${campaign.startDay.slice(0, 7)}`, `${slug}-${campaign.startDay}`]) {
    // Une nouvelle campagne naît en brouillon : rien n'est public avant l'activation.
    const { data, error: failed } = await db.from('mediumia_campaigns').insert({ ...row, slug: candidate, status: 'draft' }).select('id').maybeSingle()
    if (!failed) return reply(200, { id: data.id })
    if (failed.code !== '23505') return reply(503, { error: 'campaigns_unavailable' })
  }
  return reply(409, { error: 'name_taken' })
}

export async function handleCampaignsAdmin({ db, userId, method, input = {} }, { env = process.env, now = Date.now() } = {}) {
  if (method === 'GET') return overview(db, { env, now })
  if (method !== 'POST') return reply(405, { error: 'method_not_allowed' })
  if (input.op === 'save') return save(db, userId, input, env)
  if (!UUID.test(String(input.id || ''))) return reply(400, { error: 'invalid_request' })

  let change = null
  if (input.op === 'status' && ['active', 'suspended'].includes(input.status)) change = { status: input.status }
  if (input.op === 'emergency' && typeof input.stop === 'boolean') change = { emergency_stop: input.stop }
  if (!change) return reply(400, { error: 'invalid_request' })
  const { data, error } = await db.from('mediumia_campaigns').update({ ...change, updated_at: new Date(now).toISOString(), updated_by: userId }).eq('id', input.id).select('id').maybeSingle()
  if (error) return reply(503, { error: 'campaigns_unavailable' })
  return data ? reply(200, { ok: true }) : reply(404, { error: 'campaign_not_found' })
}
