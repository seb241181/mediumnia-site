/**
 * Espace client MediumIA — « Mes ChronoSphères » : lectures, suivis MAX et règlements.
 * Appelé par GET /api/rdv-config?accountAction=chronosphere (voir accountApiHandler.js).
 *
 * Une lecture n'enregistre pas l'adresse en clair, seulement son empreinte. Elle est
 * rattachée au compte si elle a été envoyée à une adresse VÉRIFIÉE de ce compte :
 * la personne l'a donc déjà reçue par e-mail.
 *
 * Règles :
 * - rien n'est régénéré : on relit ce qui est enregistré ;
 * - ni données de naissance, ni jeton de pack, ni référence PayPal ne sortent d'ici ;
 * - le règlement et les tirages restants d'un pack ne sont montrés que si toutes ses
 *   lectures ont été envoyées au compte (un pack peut servir à plusieurs personnes) ;
 * - un suivi MAX n'est visible que de son propriétaire ;
 * - les paiements de test (Sandbox) et non encaissés sont ignorés.
 */
import { createHash } from 'node:crypto'
import { getChronosphereReading } from './chronosphereReading.js'
import { isGiftActivation } from './chronosphereFinance.js'
import { isPackExpired, packExpiresAt } from './chronospherePackValidity.js'

const MAX_READINGS = 100
const PAID_STATUSES = ['active', 'exhausted']
const PACK_COLUMNS = 'id, user_id, product_type, status, credits_total, credits_remaining, amount_cents, paypal_env, paypal_capture_id, captured_at, created_at'
export const CHRONOSPHERE_LABELS = { single: 'Tirage unique', pack3: 'Pack de 3 tirages', gift1: 'Tirage offert', max3: 'ChronoSphère MAX' }

const text = (value) => (typeof value === 'string' && value.trim() ? value.trim() : null)
const isTest = (row) => row?.paypal_env === 'sandbox'
export const deliveryHash = (email) => createHash('sha256').update(String(email).trim().toLowerCase()).digest('hex')

function shapeReading(draw, product) {
  const result = draw.result_json
  if (!result) return null
  const reading = getChronosphereReading(result)
  const complete = reading?.sections?.length > 0
  return {
    id: draw.id,
    product,
    productLabel: CHRONOSPHERE_LABELS[product] || 'ChronoSphère',
    readAt: draw.completed_at || draw.created_at || null,
    theme: text(result.theme),
    cards: (Array.isArray(result.cards) ? result.cards : []).map((card) => ({ number: card?.number ?? null, name: text(card?.name) })),
    reading: complete ? reading : null,
    // Très anciennes lectures : texte d'origine si le découpage en parties échoue.
    plainText: complete ? null : text(result.interpretation),
  }
}

function shapePayment(row, product) {
  if (!row.paypal_capture_id || !row.captured_at) return null
  const gift = isGiftActivation(row.paypal_capture_id)
  return {
    id: row.id,
    label: CHRONOSPHERE_LABELS[product] || 'ChronoSphère',
    paidAt: row.captured_at,
    method: gift ? 'Carte cadeau' : 'PayPal',
    // La carte cadeau a été réglée par la personne qui l'a offerte.
    amountCents: gift ? null : Math.trunc(Number(row.amount_cents) || 0),
  }
}

function shapeCredits(pack, now) {
  const total = Math.trunc(Number(pack.credits_total) || 0)
  const left = Math.max(0, Math.trunc(Number(pack.credits_remaining) || 0))
  const expired = left > 0 && isPackExpired(pack, now)
  return { id: pack.id, purchasedAt: pack.captured_at || pack.created_at || null, total, used: Math.max(0, total - left), remaining: expired ? 0 : left, expired, expiresAt: left > 0 ? packExpiresAt(pack) : null }
}

export function buildAccountChronosphere({ userId, hashes, singles = [], draws = [], packs = [], packDeliveries = [], consentedIds = [], now = new Date() }) {
  const mine = new Set(hashes)
  const byId = new Map(packs.filter((pack) => !isTest(pack) && PAID_STATUSES.includes(pack.status)).map((pack) => [pack.id, pack]))
  const currentMaxId = [...byId.values()].filter((pack) => pack.product_type === 'max3' && pack.user_id === userId)
    .sort((a, b) => new Date(b.created_at || 0).getTime() - new Date(a.created_at || 0).getTime())[0]?.id
  const readings = []
  const payments = []
  const followUps = []
  const openPacks = []

  for (const draw of singles) {
    if (isTest(draw) || !mine.has(draw.delivery_email_hash)) continue
    readings.push(shapeReading(draw, 'single'))
    payments.push(shapePayment(draw, 'single'))
  }
  for (const draw of draws) {
    const pack = byId.get(draw.pack_id)
    if (!pack || (pack.user_id && pack.user_id !== userId)) continue
    if (pack.product_type === 'max3') {
      // Le suivi MAX le plus récent s'ouvre dans sa page, avec ses comparaisons.
      // Les suivis plus anciens n'y sont plus accessibles : leurs lectures sont ici.
      if (pack.user_id !== userId || pack.id === currentMaxId || !consentedIds.includes(pack.id)) continue
    } else if (!mine.has(draw.delivery_email_hash)) continue
    readings.push(shapeReading(draw, pack.product_type))
  }
  for (const pack of byId.values()) {
    if (pack.product_type === 'max3') {
      if (pack.user_id !== userId) continue
      if (pack.id === currentMaxId) followUps.push(shapeCredits(pack, now))
      payments.push(shapePayment(pack, 'max3'))
      continue
    }
    const deliveries = packDeliveries.filter((delivery) => delivery.pack_id === pack.id)
    const allMine = pack.user_id ? pack.user_id === userId : deliveries.length > 0 && deliveries.every((delivery) => mine.has(delivery.delivery_email_hash))
    if (!allMine) continue
    payments.push(shapePayment(pack, pack.product_type))
    const credits = shapeCredits(pack, now)
    if (credits.remaining > 0) openPacks.push(credits)
  }

  const newest = (key) => (a, b) => new Date(b[key] || 0).getTime() - new Date(a[key] || 0).getTime()
  return {
    readings: readings.filter((item) => item && (item.reading || item.plainText)).sort(newest('readAt')),
    followUps: followUps.sort(newest('purchasedAt')),
    openPacks: openPacks.sort(newest('purchasedAt')),
    payments: payments.filter(Boolean).sort(newest('paidAt')),
  }
}

async function rows(query) {
  const { data, error } = await query
  if (error) throw new Error('chronosphere_lookup_failed')
  return data || []
}

export async function loadAccountChronosphere(supabase, userId, now = new Date()) {
  const emails = await rows(supabase.from('mediumia_account_emails').select('email').eq('user_id', userId))
  const hashes = emails.map((row) => deliveryHash(row.email))

  const [singles, draws, owned] = await Promise.all([
    hashes.length ? rows(supabase.from('chronosphere_paid_draws')
      .select('id, delivery_email_hash, amount_cents, paypal_env, paypal_capture_id, captured_at, completed_at, created_at, result_json')
      .eq('status', 'completed').in('delivery_email_hash', hashes).order('completed_at', { ascending: false }).limit(MAX_READINGS)) : [],
    hashes.length ? rows(supabase.from('chronosphere_pack_draws')
      .select('id, pack_id, delivery_email_hash, completed_at, created_at, result_json')
      .eq('status', 'completed').in('delivery_email_hash', hashes).order('completed_at', { ascending: false }).limit(MAX_READINGS)) : [],
    rows(supabase.from('chronosphere_credit_packs').select(PACK_COLUMNS).eq('user_id', userId).in('status', PAID_STATUSES)),
  ])

  const packIds = [...new Set(draws.map((draw) => draw.pack_id))]
  const ownedMaxIds = owned.filter((pack) => pack.product_type === 'max3').map((pack) => pack.id)
  // Suivis MAX successifs : lectures des plus anciens, quelle que soit l'adresse d'envoi.
  // Comme sur la page MAX : relecture seulement si l'accord de mémoire existe.
  const timelines = ownedMaxIds.length > 1 ? await rows(supabase.from('chronosphere_timelines')
    .select('max_pack_id, memory_consent_at').eq('user_id', userId).in('max_pack_id', ownedMaxIds)) : []
  const consentedIds = timelines.filter((timeline) => timeline.memory_consent_at).map((timeline) => timeline.max_pack_id)
  const maxDraws = consentedIds.length ? await rows(supabase.from('chronosphere_pack_draws')
    .select('id, pack_id, delivery_email_hash, completed_at, created_at, result_json')
    .eq('status', 'completed').in('pack_id', consentedIds)) : []
  const allDraws = [...new Map([...draws, ...maxDraws].map((draw) => [draw.id, draw])).values()]
  const [used, packDeliveries] = packIds.length ? await Promise.all([
    rows(supabase.from('chronosphere_credit_packs').select(PACK_COLUMNS).in('id', packIds)),
    rows(supabase.from('chronosphere_pack_draws').select('pack_id, delivery_email_hash').eq('status', 'completed').in('pack_id', packIds)),
  ]) : [[], []]

  return buildAccountChronosphere({ userId, hashes, singles, draws: allDraws, consentedIds, packs: [...owned, ...used], packDeliveries, now })
}
