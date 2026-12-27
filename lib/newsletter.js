/* global process */
/**
 * Les nouvelles de MediumIA, et les personnes intéressées par les ateliers.
 *
 * Une nouvelle part uniquement quand Sébastien clique, et seulement aux personnes
 * abonnées aux actualités (accord confirmé, relu au moment de l'envoi). Chaque
 * personne la reçoit une seule fois. Les règles sont dans la base
 * (mediumia_newsletter_start / claim / finish). Aucune donnée personnelle n'est journalisée.
 */
import { createHash } from 'node:crypto'
import { sendEmail } from './transactionalEmail.js'
import { productionOwnerEmail } from './mediumiaOwnerEmail.js'
import { marketingUnsubscribeUrl, unsubscribeTokenFor } from './marketingConsent.js'
import { DEFAULT_WORKSHOP, buildNewsletterEmail, cleanNewsletter, cleanWorkshop } from './newsletterMessage.js'

export const SEND_BATCH = 8
const MOMENTS = ['week', 'weekend', 'any']
const SOURCES = ['nouvelles', 'accueil', 'conferences', 'direct']
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i
const reply = (status, body) => ({ status, body })

// Intitulés, places et lieu : ceux de Sébastien, sinon ceux de départ.
export async function readWorkshop(db) {
  const { data, error } = await db.from('workshop_settings').select('themes, places, address').maybeSingle()
  if (error) return null
  return data ? { themes: data.themes, places: data.places, address: data.address || '' } : DEFAULT_WORKSHOP
}

export async function publicWorkshop(db) {
  const workshop = await readWorkshop(db)
  return workshop ? reply(200, workshop) : reply(503, { error: 'workshop_unavailable' })
}

// Page /ateliers : « Oui, ça m'intéresse ». Une adresse déjà connue est mise à jour.
export async function saveWorkshopInterest(db, body = {}, now = new Date()) {
  const firstName = String(body.first_name ?? '').replace(/\s+/g, ' ').trim()
  const email = String(body.email ?? '').trim().toLowerCase()
  const postalCode = String(body.postal_code ?? '').replace(/\s/g, '')
  if (!firstName || firstName.length > 80) return reply(400, { error: 'first_name_required' })
  if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) return reply(400, { error: 'invalid_email' })
  if (postalCode && !/^\d{5}$/.test(postalCode)) return reply(400, { error: 'invalid_postal_code' })
  const workshop = await readWorkshop(db)
  if (!workshop) return reply(503, { error: 'interest_unavailable' })
  const themes = Array.isArray(body.themes) ? workshop.themes.filter((theme) => body.themes.includes(theme)) : []
  const { error } = await db.from('workshop_interests').upsert({
    email, first_name: firstName, themes, postal_code: postalCode || null,
    moment: MOMENTS.includes(body.moment) ? body.moment : 'any',
    source: SOURCES.includes(body.source) ? body.source : 'direct',
    updated_at: now.toISOString(),
  }, { onConflict: 'email' })
  return error ? reply(503, { error: 'interest_unavailable' }) : reply(200, { ok: true })
}

async function overview(db) {
  const [subscribers, interests, letters, workshop] = await Promise.all([
    db.from('mediumia_marketing_subscriptions').select('email', { count: 'exact', head: true }).eq('status', 'subscribed').not('unsubscribe_token_hash', 'is', null),
    db.from('workshop_interests').select('email, first_name, themes, moment, postal_code, created_at').order('created_at', { ascending: false }).limit(500),
    db.from('mediumia_newsletters').select('id, subject, created_at, mediumia_newsletter_sends(status)').order('created_at', { ascending: false }).limit(5),
    readWorkshop(db),
  ])
  if (subscribers.error || interests.error || letters.error || !workshop) return reply(503, { error: 'newsletter_unavailable' })
  return reply(200, {
    workshop,
    subscribers: subscribers.count || 0,
    interests: interests.data || [],
    newsletters: (letters.data || []).map(({ mediumia_newsletter_sends: sends = [], ...letter }) => ({ ...letter, counts: tally(sends) })),
  })
}

function tally(sends) {
  const counts = { total: sends.length, queued: 0, sending: 0, sent: 0, review: 0, failed: 0, skipped: 0 }
  for (const { status } of sends) counts[status] += 1
  return counts
}

async function sendBatch(db, id, { send, tokenFor, pause }) {
  const letter = await db.from('mediumia_newsletters').select('subject, message, button_label, button_path').eq('id', id).maybeSingle()
  if (letter.error) return reply(503, { error: 'newsletter_unavailable' })
  if (!letter.data) return reply(404, { error: 'newsletter_not_found' })
  const news = { subject: letter.data.subject, message: letter.data.message, buttonLabel: letter.data.button_label, buttonPath: letter.data.button_path }
  const claimed = await db.rpc('mediumia_newsletter_claim', { p_id: id, p_limit: SEND_BATCH })
  if (claimed.error) return reply(503, { error: 'newsletter_unavailable' })
  for (const row of claimed.data || []) {
    // Sans lien de désinscription qui fonctionne, on n'écrit pas.
    const token = tokenFor(row.email)
    let state = 'skipped'
    if (token && createHash('sha256').update(token).digest('hex') === row.unsubscribe_hash) {
      const key = createHash('sha256').update(`${id}:${row.email}`).digest('hex').slice(0, 32)
      const result = await send({ to: row.email, ...buildNewsletterEmail(news, marketingUnsubscribeUrl(token)), idempotencyKey: `nouvelles/${key}` })
        .catch(() => ({ status: 'error', uncertain: true }))
      // Envoi incertain : jamais relancé.
      state = result.status === 'sent' ? 'sent' : result.uncertain ? 'review' : 'retry'
      await pause()
    }
    const saved = await db.rpc('mediumia_newsletter_finish', { p_id: id, p_email: row.email, p_status: state })
    if (saved.error) console.error('[nouvelles] finish_failed')
  }
  const sends = await db.from('mediumia_newsletter_sends').select('status').eq('newsletter_id', id)
  if (sends.error) return reply(503, { error: 'newsletter_unavailable' })
  // Rien pris alors qu'il reste du monde : la limite du jour est atteinte.
  return reply(200, { counts: tally(sends.data || []), paused: !(claimed.data || []).length })
}

// Espace de Sébastien. L'accès administrateur est vérifié avant l'appel.
export async function handleNewsletterAdmin({ db, userId, method, input = {} }, {
  send = sendEmail, env = process.env, tokenFor = unsubscribeTokenFor,
  pause = () => new Promise((resolve) => setTimeout(resolve, 250)),
} = {}) {
  if (method === 'GET') return overview(db)
  if (method !== 'POST') return reply(405, { error: 'method_not_allowed' })
  if (input.op === 'workshop') {
    const { workshop, error } = cleanWorkshop(input)
    if (error) return reply(400, { error })
    const saved = await db.from('workshop_settings').upsert({ singleton: true, themes: workshop.themes, places: workshop.places, address: workshop.address || null, updated_at: new Date().toISOString() })
    return saved.error ? reply(503, { error: 'newsletter_unavailable' }) : reply(200, { workshop })
  }
  // Jamais d'e-mail depuis un site de test.
  const owner = productionOwnerEmail(env)
  if (!owner) return reply(409, { error: 'production_only' })

  if (input.op === 'continue') return UUID.test(input.id) ? sendBatch(db, input.id, { send, tokenFor, pause }) : reply(400, { error: 'invalid_request' })
  const { news, error } = cleanNewsletter(input)
  if (error) return reply(400, { error })
  if (input.op === 'test') {
    // L'essai part chez Sébastien ; son lien de désinscription est neutre.
    const message = buildNewsletterEmail(news, 'https://mediumia.fr/preferences-email')
    const result = await send({ to: owner, ...message, subject: `[Essai] ${message.subject}` })
    return result.status === 'sent' ? reply(200, { ok: true }) : reply(502, { error: 'test_failed' })
  }
  if (input.op !== 'start' || !UUID.test(input.id)) return reply(400, { error: 'invalid_request' })
  const started = await db.rpc('mediumia_newsletter_start', {
    p_id: input.id, p_subject: news.subject, p_message: news.message, p_label: news.buttonLabel, p_path: news.buttonPath, p_user: userId,
  })
  if (started.error) return reply(503, { error: 'newsletter_unavailable' })
  if (started.data !== 'started') return reply(409, { error: started.data })
  return sendBatch(db, input.id, { send, tokenFor, pause })
}
