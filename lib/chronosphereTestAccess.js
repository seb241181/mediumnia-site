// BRANCHE DE TEST UNIQUEMENT — ne jamais fusionner dans main.
// Autorisation du 25/12/2026 : ChronoSphère utilise la clé de la base TEST déjà
// installée pour Lumïa, sur ce seul essai. Toute autre base est refusée, et les
// autres services du site ne passent jamais par ici.
import { createHash } from 'node:crypto'
import { createClient } from '@supabase/supabase-js'

const TEST_URL = 'https://wnbwhnqiulsdjcvkuwos.supabase.co'
const QA_TOKENS = [
  'QA-chrono-plus-loin-heure-connue-aaaaaaaaaaa',
  'QA-chrono-plus-loin-heure-inconnue-aaaaaaaaa',
  'QA-chrono-lecture-concise-unique-aaaaaaaaaa',
  'QA-chrono-lecture-concise-second-aaaaaaaaaa',
]
const QA_HASHES = new Set(QA_TOKENS.map((token) => createHash('sha256').update(token).digest('hex')))

export function isSupabaseConfigured(env = process.env) {
  return env.VERCEL_ENV === 'preview' && env.SUPABASE_URL === TEST_URL && Boolean(env.LUMIA_SUPABASE_TEST_KEY)
}

let client
export function getSupabaseAdmin() {
  if (!isSupabaseConfigured()) throw new Error('chronosphere_test_database_only')
  client ||= createClient(TEST_URL, process.env.LUMIA_SUPABASE_TEST_KEY, { auth: { persistSession: false } })
  return client
}

// Lectures IA autorisées : deux le 25/12/2026, deux (version concise) le 26/12/2026.
export const isQaReadingAllowed = (tokenHash) => QA_HASHES.has(tokenHash)

// Contrôle en lecture seule : des oui/non, jamais une valeur de réglage.
export async function handleChronosphereTestCheck(req, res, statusHandler) {
  res.setHeader('Cache-Control', 'no-store')
  if (req.method !== 'GET') return res.status(405).json({ error: 'method_not_allowed' })
  if (!isSupabaseConfigured()) return res.status(503).json({ testDatabase: false })
  const draws = []
  for (const packToken of QA_TOKENS) {
    const captured = { status: null, body: null }
    const fake = { setHeader() {}, status(code) { captured.status = code; return this }, json(body) { captured.body = body; return this } }
    await statusHandler({ method: 'POST', headers: {}, query: {}, body: { packToken } }, fake, 'status')
    draws.push({ http: captured.status, valid: captured.body?.valid === true, status: captured.body?.status ?? null, creditsRemaining: captured.body?.creditsRemaining ?? null })
  }
  const db = getSupabaseAdmin()
  const { count, error } = await db.from('oracle_timeline_cards').select('card_number', { count: 'exact', head: true })
  const { error: cacheError } = await db.from('geocoding_cache').select('place_hash').limit(1)
  return res.status(200).json({
    testDatabase: true,
    draws,
    cards: error ? null : count,
    geocodingCache: !cacheError,
    aiMain: Boolean(process.env.ANTHROPIC_API_KEY || process.env.CLAUDE_API_KEY || process.env.CLE_API_ANTHROPIC),
    aiBackup: Boolean(process.env.OPENAI_API_KEY || process.env.CLE_API_OPENAI),
    email: Boolean(process.env.RESEND_API_KEY && process.env.RESEND_FROM_EMAIL),
  })
}

// Une seule lecture IA pour juger la version concise, avec une personne fictive.
// Dès qu'un tirage existe pour ce crédit, même en échec, plus rien ne repart.
export async function handleChronosphereTestRun(req, res, timelineHandler) {
  res.setHeader('Cache-Control', 'no-store')
  if (req.method !== 'GET') return res.status(405).json({ error: 'method_not_allowed' })
  if (!isSupabaseConfigured()) return res.status(503).json({ testDatabase: false })
  const packToken = QA_TOKENS[3]
  const db = getSupabaseAdmin()
  const { data: pack, error } = await db.from('chronosphere_credit_packs').select('id, credits_remaining')
    .eq('pack_token_hash', createHash('sha256').update(packToken).digest('hex')).maybeSingle()
  if (error || !pack) return res.status(503).json({ error: 'test_credit_missing' })
  const { data: draws, error: drawsError } = await db.from('chronosphere_pack_draws').select('status').eq('pack_id', pack.id)
  if (drawsError) return res.status(503).json({ error: 'test_draws_unavailable' })
  if (draws.length || pack.credits_remaining !== 1) return res.status(409).json({ error: 'already_run', draws: draws.map((draw) => draw.status) })
  const captured = { status: null, body: null }
  const fake = { setHeader() {}, status(code) { captured.status = code; return this }, json(body) { captured.body = body; return this } }
  await timelineHandler({
    method: 'POST',
    headers: {},
    query: {},
    body: {
      packToken,
      numbers: [17, 31, 44],
      theme: 'Est-ce le bon moment pour lancer mon activité de massage à domicile ?',
      profile: { fullName: 'Camille Essai', birthDate: '1984-05-12', birthTime: '07:20', birthPlace: 'Lyon, France' },
      deliveryEmail: 'qa@example.invalid',
    },
  }, fake)
  return res.status(200).json({ http: captured.status, error: captured.body?.error ?? null, complete: Boolean(captured.body?.reading) })
}
