/* global process */
/**
 * Séances terminées que le praticien n'a pas encore confirmées.
 *
 * La demande d'avis (rdvReviewRequests.js) ne part que pour une séance déclarée
 * effectuée. Une séance oubliée ne la reçoit jamais : cette liste la remet sous
 * les yeux du praticien tant qu'une confirmation est encore utile, et un e-mail
 * du matin lui signale celles qui restent. Rien n'est confirmé automatiquement.
 */
import { titreSansTiret } from './sansTiretsLongs.js'
import { escapeHtml, sendEmail } from './transactionalEmail.js'
import { productionOwnerEmail } from './mediumiaOwnerEmail.js'
import { REVIEW_MAX_DELAY_MS } from './rdvReviewRequests.js'

const DAY = 86_400_000
export const CONFIRM_URL = 'https://mediumia.fr/rdv'

// Le traitement du matin passe entre 7 h et 8 h UTC. Après 7 h, on compte sur
// celui du lendemain : on ne promet jamais une demande qui ne partirait plus.
export function confirmableSince(now = new Date()) {
  const next = new Date(now)
  next.setUTCHours(8, 0, 0, 0)
  if (now.getUTCHours() >= 7) next.setTime(next.getTime() + DAY)
  return new Date(next.getTime() - REVIEW_MAX_DELAY_MS)
}

export async function loadSessionsToConfirm(supabase, practitionerId, now = new Date()) {
  const { data, error } = await supabase
    .from('bookings')
    .select('id, service_id, customer_first_name, customer_last_name, starts_at, ends_at')
    .eq('practitioner_id', practitionerId)
    .eq('status', 'confirmed')
    .eq('booking_source', 'mediumia')
    .eq('session_outcome', 'pending')
    .is('review_request_sent_at', null)
    .gte('ends_at', confirmableSince(now).toISOString())
    .lte('ends_at', now.toISOString())
    .order('starts_at', { ascending: true })
    .limit(60)
  if (error) throw new Error('sessions_to_confirm_unavailable')
  if (!data?.length) return []
  const ids = [...new Set(data.map((b) => b.service_id).filter(Boolean))]
  const { data: services } = ids.length
    ? await supabase.from('booking_services').select('id, title').in('id', ids)
    : { data: [] }
  const titles = new Map((services || []).map((s) => [s.id, s.title]))
  return data.map((b) => ({
    id: b.id,
    starts_at: b.starts_at,
    ends_at: b.ends_at,
    name: [b.customer_first_name, b.customer_last_name].filter(Boolean).join(' ').trim() || 'Client',
    service_title: titles.get(b.service_id) || null,
  }))
}

export function buildSessionsToConfirmEmail(sessions) {
  const n = sessions.length
  const when = (iso) => new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit', timeZone: 'Europe/Paris' }).format(new Date(iso))
  const lines = sessions.map((s) => [when(s.starts_at), s.name, s.service_title && titreSansTiret(s.service_title)].filter(Boolean).join(' · '))
  const intro = n > 1 ? `${n} séances passées attendent votre confirmation.` : 'Une séance passée attend votre confirmation.'
  const why = 'Une fois la séance confirmée, le client reçoit votre demande d’avis Google. Sans confirmation, il ne reçoit rien.'
  const subject = n > 1 ? `${n} séances à confirmer` : 'Une séance à confirmer'
  const text = `Bonjour,\n\n${intro}\n\n${lines.join('\n')}\n\n${why}\n\nConfirmer : ${CONFIRM_URL}\n\nMediumIA`
  const html = `<!doctype html><html><body style="margin:0;background:#f5f0e6;font-family:Georgia,serif"><table width="100%" cellspacing="0" cellpadding="0" border="0"><tr><td align="center" style="padding:32px 16px"><table width="100%" cellspacing="0" cellpadding="0" border="0" style="max-width:560px;background:#fffdf8"><tr><td style="padding:34px 32px;color:#1a1535;font-size:16px;line-height:1.65">
<p>Bonjour,</p>
<p>${escapeHtml(intro)}</p>
<ul style="padding-left:20px">${lines.map((l) => `<li style="margin:6px 0">${escapeHtml(l)}</li>`).join('')}</ul>
<p style="margin:26px 0"><a href="${CONFIRM_URL}" style="display:inline-block;background:#d4af5a;color:#1a1535;text-decoration:none;padding:14px 24px;border-radius:10px;font-weight:bold">Confirmer les séances</a></p>
<p style="font-size:14px;color:#5c5570">${escapeHtml(why)}</p>
</td></tr></table></td></tr></table></body></html>`
  return { subject, html, text }
}

// Un seul e-mail par matin, et seulement s'il reste des séances à confirmer.
export async function sendSessionsToConfirmReminder(supabase, now = new Date(), send = sendEmail, env = process.env) {
  const to = productionOwnerEmail(env)
  if (!to) return { status: 'not_configured' }
  const { data: owner, error } = await supabase.from('booking_practitioners').select('id').eq('slug', 'sebastien-seguin').maybeSingle()
  if (error || !owner) throw new Error('practitioner_lookup_failed')
  const sessions = await loadSessionsToConfirm(supabase, owner.id, now)
  if (!sessions.length) return { status: 'none', count: 0 }
  const result = await send({ to, ...buildSessionsToConfirmEmail(sessions), idempotencyKey: `rdv-sessions-to-confirm/${now.toISOString().slice(0, 10)}` })
  return { status: result.status, count: sessions.length }
}
