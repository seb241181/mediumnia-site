/* global process */
/**
 * Désinscriptions et signalements « indésirable » faits chez Brevo, reportés dans la
 * liste des actualités de MediumIA (source « provider », journal des accords).
 *
 * Lus chaque matin et juste avant chaque lot de nouvelles. Seules les personnes encore
 * abonnées changent : rendez-vous, paiements et cadeaux n'en dépendent pas. Une adresse
 * introuvable (hardBounce) n'est pas un refus : elle n'est pas reportée.
 */
import { brevoConfigured } from './brevoEmail.js'

const WITHDRAWN = new Set(['unsubscribedViaEmail', 'unsubscribedViaMA', 'unsubscribedViaApi', 'contactFlaggedAsSpam'])
const PAGE = 100
const MAX_PAGES = 50

export async function syncBrevoUnsubscribes(db, { env = process.env, fetcher = fetch } = {}) {
  if (!brevoConfigured(env)) return { ok: true, skipped: true, withdrawn: 0 }
  try {
    const gone = new Map() // adresse → date du refus la plus récente
    let complete = false
    for (let page = 0; page < MAX_PAGES && !complete; page += 1) {
      const res = await fetcher(`https://api.brevo.com/v3/smtp/blockedContacts?limit=${PAGE}&offset=${page * PAGE}&sort=desc`, {
        headers: { 'api-key': env.BREVO_API_KEY.trim(), Accept: 'application/json' }, signal: AbortSignal.timeout(8_000),
      })
      if (!res.ok) throw new Error(`http_${res.status}`)
      const contacts = (await res.json()).contacts || []
      for (const { email, reason, blockedAt } of contacts) {
        const key = String(email).trim().toLowerCase()
        if (WITHDRAWN.has(reason?.code) && !gone.has(key)) gone.set(key, Date.parse(blockedAt))
      }
      complete = contacts.length < PAGE
    }
    if (!complete) throw new Error('too_many_pages')
    let withdrawn = 0
    const emails = [...gone.keys()]
    for (let i = 0; i < emails.length; i += 100) {
      const active = await db.from('mediumia_marketing_subscriptions').select('email, requested_at, confirmed_at').in('email', emails.slice(i, i + 100)).in('status', ['subscribed', 'pending'])
      if (active.error) throw new Error('lookup_failed')
      for (const { email, requested_at: asked, confirmed_at: confirmed } of active.data || []) {
        // Accord redonné après ce refus : il compte. Date illisible : le refus l'emporte.
        if (gone.get(email) < Math.max(Date.parse(asked) || 0, Date.parse(confirmed) || 0)) continue
        const saved = await db.rpc('record_mediumia_marketing_consent', { p_email: email, p_user_id: null, p_event: 'withdrawn', p_source: 'provider', p_identity_verified: false })
        if (saved.error || saved.data?.ok === false) throw new Error('withdraw_failed')
        withdrawn += 1
      }
    }
    return { ok: true, withdrawn }
  } catch (error) {
    // Jamais d'adresse dans les journaux.
    console.error(`[brevo] désinscriptions non relues (${String(error?.message || 'error').slice(0, 40)})`)
    return { ok: false, withdrawn: 0 }
  }
}
