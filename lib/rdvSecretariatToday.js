/**
 * GET /api/rdv-admin?action=secretariat-today&practitioner_id=X
 *
 * Page « Secrétariat » du pilotage : ce qu'une secrétaire regarde le matin, en
 * un seul appel, en lecture seule.
 *   - aujourd'hui : les rendez-vous dans l'ordre, avec ce qui reste à payer ;
 *   - à faire : paiements à vérifier, demandes à traiter, guidances e-mail,
 *     virements, paiements non terminés à relancer, e-mails non reçus, avis ;
 *   - les 7 prochains jours : rendez-vous pris sur le maximum de la journée ;
 *   - caisse du mois : encaissé, remboursé, reste à encaisser ;
 *   - paiements en ligne : réussis, partis sans payer, vraies erreurs techniques ;
 *   - le site cette semaine : prestations vues → créneaux choisis → réservations.
 *
 * Les montants viennent des mêmes écritures que la caisse (rdv_financial_entries,
 * bookingBalances) : cette page n'a pas sa propre comptabilité.
 */
import { bookingBalances, parisDayBounds, readBookingEntries, readIdPages } from './rdvDayPayments.js'
import { loadIncompleteReservations } from './rdvIncompleteReservations.js'
import { enrichSecretariatRequests } from './rdvSecretariat.js'
import { loadSessionsToConfirm } from './rdvSessionsToConfirm.js'

const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// Refus normaux du parcours (créneau pris, client qui annule, carte refusée par
// sa banque…) : ce ne sont pas des pannes du site.
export const BUSINESS_PAYMENT_CODES = new Set([
  'slot_held', 'slot_unavailable', 'daily_limit_reached', 'checkout_expired', 'checkout_context_changed',
  'paypal_cancelled', 'paypal_restart', 'paypal_instrument_declined', 'paypal_capture_declined',
  'paypal_transaction_refused', 'rate_limit_exceeded', 'offer_cancelled', 'offer_used', 'offer_expired',
  'offer_invalid', 'already_converted', 'bank_too_close', 'switched_to_bank', 'recovered_after_approval',
])

export function parisDay(instant) {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris', year: 'numeric', month: '2-digit', day: '2-digit' }).format(new Date(instant))
}

export function addDays(day, n) {
  const d = new Date(day + 'T12:00:00Z')
  d.setUTCDate(d.getUTCDate() + n)
  return d.toISOString().slice(0, 10)
}

// 0 = lundi, comme booking_availability_rules.day_of_week.
function weekdayIndex(day) {
  return (new Date(day + 'T12:00:00Z').getUTCDay() + 6) % 7
}

const phoneKey = (value) => { const digits = String(value || '').replace(/\D/g, ''); return digits.length >= 9 ? digits.slice(-9) : null }
const emailKey = (value) => String(value || '').trim().toLowerCase() || null

// Même téléphone ou même e-mail, réservation confirmée après la demande.
export function bookedSince(request, bookings = []) {
  const phone = phoneKey(request.customer_phone)
  const email = emailKey(request.customer_email)
  return bookings.some((b) => Date.parse(b.created_at) > Date.parse(request.created_at)
    && ((phone && phone === phoneKey(b.customer_phone)) || (email && email === emailKey(b.customer_email))))
}

// Une réponse envoyée sans rendez-vous pris revient dans « À faire » après trois jours.
const FOLLOWUP_DAYS = 3

const fullName = (row) => [row?.customer_first_name, row?.customer_last_name].filter(Boolean).join(' ').trim()

/**
 * Calcul pur (testable) à partir des lignes lues en base.
 */
export function buildSecretariat({
  now = new Date(), maxPerDay = null, bookings = [], services = [], entries = [], rules = [], exceptions = [],
  requests = [], unansweredOffers = [], incomplete = { rows: [] }, monthEntries = [], payments = [], checkoutEvents = [],
  funnel = [], emailPending = null, emailOldestDueAt = null, reviewsPending = 0, deliveryIssues = null, toConfirm = [],
  recentBookings = [], practitionerSlug = null, heldOffers = [],
}) {
  const today = parisDay(now)
  const days = Array.from({ length: 7 }, (_, i) => addDays(today, i))
  const serviceMap = new Map(services.map((s) => [s.id, s]))
  const balances = bookingBalances(bookings, services, entries)
  const confirmed = bookings.filter((b) => b.status === 'confirmed')

  const todayRows = confirmed
    .filter((b) => parisDay(b.starts_at) === today)
    .sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at))
    .map((b) => {
      const service = serviceMap.get(b.service_id) || {}
      const balance = balances[b.id] || { total_cents: 0, paid_cents: 0, remaining_cents: 0 }
      return {
        id: b.id,
        starts_at: b.starts_at,
        ends_at: b.ends_at,
        name: fullName(b) || 'Client',
        phone: b.customer_phone || null,
        email: b.customer_email || null,
        service_title: service.title || null,
        duration_min: Number(service.duration_min) || Math.round((Date.parse(b.ends_at) - Date.parse(b.starts_at)) / 60000) || null,
        modality: b.modality || service.modality || null,
        video_channel: b.video_channel || null,
        total_cents: balance.total_cents,
        paid_cents: balance.paid_cents,
        remaining_cents: balance.remaining_cents,
        session_outcome: b.session_outcome || 'pending',
        past: Date.parse(b.ends_at) <= now.getTime(),
        started: Date.parse(b.starts_at) <= now.getTime(),
      }
    })

  const ruleDays = new Set(rules.map((r) => Number(r.day_of_week)))
  const exceptionByDay = new Map(exceptions.map((e) => [String(e.exception_date), e]))
  const week = days.map((day) => {
    const exception = exceptionByDay.get(day)
    const open = exception ? exception.exception_type !== 'closed' : ruleDays.has(weekdayIndex(day))
    const count = confirmed.filter((b) => parisDay(b.starts_at) === day).length
    return {
      day,
      count,
      open,
      max: maxPerDay,
      places_left: open && maxPerDay != null ? Math.max(0, maxPerDay - count) : null,
      full: open && maxPerDay != null && count >= maxPerDay,
    }
  })

  // À faire : le plus urgent en premier.
  const rows = incomplete.rows || []
  const todo = []
  // « Régularisé » ou « Ne plus relancer » : la décision est prise, la ligne quitte la liste.
  for (const row of rows.filter((r) => r.reason === 'payment_review' && !['resolved', 'stop'].includes(r.state))) {
    todo.push({ kind: 'payment_review', priority: 1, at: row.created_at, title: `Paiement à vérifier — ${row.name || 'client'}`, detail: 'Un paiement est peut-être passé sans rendez-vous confirmé : vérifiez avant de rappeler.', phone: row.contact_allowed === false ? null : row.phone, email: row.contact_allowed === false ? null : row.email, starts_at: row.starts_at, id: row.id })
  }
  const slot = (iso) => new Date(iso).toLocaleString('fr-FR', { timeZone: 'Europe/Paris', weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })
  for (const r of requests.filter((r) => r.intake_agent !== 'waitlist' && r.followup_state !== 'waitlist')) {
    // A réservé depuis son dernier message : plus rien à faire, elle reste dans « Demandes ».
    if (r.booked_since ?? bookedSince(r, recentBookings)) continue
    const name = fullName(r) || 'client'
    const contact = { first_name: r.customer_first_name || null, phone: r.customer_phone || null, email: r.customer_email || null, id: r.id, held: heldOffers.filter((o) => o.request_id === r.id).map((o) => o.starts_at) }
    const text = (r.wrote_back && r.last_received_text) || r.customer_message || null
    // Réponse déjà envoyée (suivi noté, ou message parti du téléphone) : on attend, puis on relance.
    const answeredAt = r.wrote_back ? null : [r.followup_state && (r.followup_at || r.created_at), r.answered_at].filter(Boolean).sort().at(-1)
    if (answeredAt) {
      const waited = Math.floor((now.getTime() - Date.parse(answeredAt)) / 86_400_000)
      if (waited >= FOLLOWUP_DAYS && !r.upcoming_booking_at) {
        todo.push({ kind: 'request_followup', priority: 3, at: answeredAt, title: `Sans nouvelle depuis ${waited} jours : ${name}`, detail: r.preferred_period || r.customer_message || null, ...contact })
      }
    } else if (r.believes_booked) {
      todo.push({ kind: 'request_unbooked', priority: 1, at: r.last_received_at || r.created_at, title: `Pense avoir rendez-vous : ${name}`, detail: 'Aucune réservation à son nom sur le site. Regardez l’agenda avant de répondre.', message: text, ...contact })
    } else if (r.upcoming_booking_at) {
      todo.push({ kind: 'request_booked', priority: 2, at: r.last_received_at || r.created_at, title: `Message de ${name}`, detail: `A déjà rendez-vous ${slot(r.upcoming_booking_at)}.`, message: text, ...contact })
    } else {
      todo.push({ kind: 'request', priority: 2, at: r.last_received_at || r.created_at, title: r.wrote_back ? `Vous a répondu : ${name}` : `Demande de rendez-vous : ${name}`, detail: r.wrote_back ? text : r.preferred_period || text, ...contact })
    }
  }
  if (emailPending) {
    todo.push({ kind: 'email_question', priority: 3, at: emailOldestDueAt, title: emailPending > 1 ? `${emailPending} guidances par e-mail à rédiger` : 'Une guidance par e-mail à rédiger', detail: null, due_at: emailOldestDueAt })
  }
  // Séance dans moins de 4 jours : le virement est à vérifier avant tout le reste.
  for (const row of rows.filter((r) => r.reason === 'bank_review')) {
    const until = Date.parse(row.starts_at) - now.getTime()
    const soon = until > 0 && until < 4 * 86_400_000
    todo.push({ kind: 'bank_review', priority: soon ? 1 : 3, at: row.created_at, title: `Virement à vérifier — ${row.name || 'client'}`, detail: [soon ? 'Séance dans moins de 4 jours.' : until <= 0 ? 'Date passée : notez ce que vous avez reçu, ou fermez la demande.' : null, until > 0 && row.state === 'resolved' ? 'Le rendez-vous n’est pas confirmé tant que le virement n’est pas validé.' : null, row.reference ? `Référence ${row.reference}` : null].filter(Boolean).join(' ') || null, phone: row.contact_allowed === false ? null : row.phone, email: row.contact_allowed === false ? null : row.email, starts_at: row.starts_at, id: row.id })
  }
  const weekAgo = now.getTime() - 7 * 86_400_000
  for (const row of rows.filter((r) => r.reason === 'expired_paypal' && r.contact_allowed !== false && (!r.state || r.state === 'todo') && (Date.parse(r.created_at) >= weekAgo || (Date.parse(r.starts_at) > now.getTime() && Date.parse(r.starts_at) < now.getTime() + 7 * 86_400_000) || (r.approved && Date.parse(r.starts_at) > now.getTime()) || incomplete.report?.upcoming_48h.includes(r.id) || incomplete.report?.new_24h.includes(r.id)))) {
    const until = Date.parse(row.starts_at) - now.getTime()
    const ahead = until > 0
    const detail = row.approved && ahead
      ? 'Cette personne a validé dans PayPal, mais rien n’est réservé et rien n’est encaissé sur le site. Elle croit sûrement avoir rendez-vous : appelez-la.'
      : ahead && until < 7 * 86_400_000
        ? 'La date choisie approche et rien n’est réservé sur le site. Cette personne croit peut-être avoir rendez-vous : regardez l’agenda, puis appelez.'
        : 'Réservation PayPal non finalisée : aucun encaissement confirmé dans MediumIA.'
    todo.push({ kind: 'unfinished_payment', priority: row.approved && ahead ? 1 : ahead && until < 7 * 86_400_000 ? 2 : 4, at: row.created_at,
      title: `${row.approved && ahead ? 'A validé PayPal, sans rendez-vous' : 'Paiement non terminé'} : ${row.name || 'client'}`, detail,
      phone: row.contact_allowed === false ? null : row.phone, email: row.contact_allowed === false ? null : row.email, starts_at: row.starts_at, attempts: row.attempts, id: row.id })
  }
  // Lien expiré sans réponse : la place reste gardée, il faut relancer ou noter le refus.
  // Dates proposées ensemble : une seule ligne ; si la demande est déjà affichée
  // plus haut, ses places y sont rappelées.
  const seen = new Set(todo.filter((t) => t.held?.length).map((t) => t.id))
  for (const o of unansweredOffers) {
    if (o.request_id && seen.has(o.request_id)) continue
    const together = o.group_id ? unansweredOffers.filter((x) => x.group_id === o.group_id) : [o]
    if (together[0] !== o) continue
    if (together.length > 1) {
      todo.push({ kind: 'offer_unanswered', priority: 3, at: o.expires_at, title: `${together.length} places gardées sans réponse : ${o.customer_first_name || 'client'}`, detail: 'Le lien a expiré. Relancez, ou notez « A dit non » pour libérer les places.', phone: o.customer_phone || null, email: o.customer_email || null, starts_at: o.starts_at, id: o.group_id, group_id: o.group_id, held: together.map((x) => x.starts_at) })
      continue
    }
    todo.push({ kind: 'offer_unanswered', priority: 3, at: o.expires_at, title: `Place gardée sans réponse : ${o.customer_first_name || 'client'}`, detail: 'Son lien a expiré. Relancez, ou notez « A dit non » pour libérer la place.', phone: o.customer_phone || null, email: o.customer_email || null, starts_at: o.starts_at, id: o.id })
  }
  // Inscriptions « Prévenez-moi » du site : une seule ligne, quel que soit le nombre.
  const waiting = requests.filter((r) => r.intake_agent === 'waitlist' && r.source_channel === 'form' && !r.followup_state)
  if (waiting.length) {
    todo.push({ kind: 'waitlist', priority: 5, at: null, title: waiting.length > 1 ? `${waiting.length} personnes attendent une place` : 'Une personne attend une place', detail: 'Inscription faite sur la page de rendez-vous. Rien ne lui est envoyé automatiquement.' })
  }
  if (deliveryIssues) {
    todo.push({ kind: 'email_delivery', priority: 4, at: null, title: deliveryIssues > 1 ? `${deliveryIssues} clients ne reçoivent pas les e-mails` : 'Un client ne reçoit pas les e-mails', detail: 'Adresse refusée par sa messagerie : contactez-le par téléphone.' })
  }
  if (reviewsPending) {
    todo.push({ kind: 'review', priority: 5, at: null, title: reviewsPending > 1 ? `${reviewsPending} avis clients à valider` : 'Un avis client à valider', detail: null })
  }
  todo.sort((a, b) => a.priority - b.priority || (Date.parse(a.at || 0) || 0) - (Date.parse(b.at || 0) || 0))

  // Caisse du mois : mêmes règles que la caisse du jour (une carte cadeau
  // utilisée n'est pas un encaissement).
  const counted = monthEntries.filter((e) => e.payment_method !== 'gift_card')
  const money = {
    month: today.slice(0, 7),
    collected_cents: counted.filter((e) => e.direction !== 'refund').reduce((s, e) => s + Number(e.gross_cents || 0), 0),
    refunded_cents: counted.filter((e) => e.direction === 'refund').reduce((s, e) => s + Number(e.gross_cents || 0), 0),
    to_collect_week_cents: confirmed.reduce((s, b) => s + (balances[b.id]?.remaining_cents || 0), 0),
    to_collect_today_cents: todayRows.reduce((s, r) => s + r.remaining_cents, 0),
    to_collect_today_count: todayRows.filter((r) => r.remaining_cents > 0).length,
  }

  const technical = checkoutEvents.filter((e) => e.error_code && !BUSINESS_PAYMENT_CODES.has(e.error_code))
  const onlinePayments = {
    paid: payments.filter((p) => p.status === 'captured').length,
    left_without_paying: payments.filter((p) => p.status === 'order_pending' || (p.status === 'expired' && !['superseded_by_retry', 'switched_to_bank'].includes(p.last_error_code))).length,
    card_declined: checkoutEvents.filter((e) => e.error_code === 'paypal_instrument_declined').length,
    technical_errors: technical.length,
    last_technical_error_at: technical.map((e) => e.created_at).sort().at(-1) || null,
  }
  onlinePayments.status = onlinePayments.technical_errors > 0 ? 'check' : 'ok'

  const sum = (name) => funnel.filter((r) => r.event_name === name).reduce((s, r) => s + Number(r.event_count || 0), 0)
  const site = {
    viewed_service: sum('rdv_funnel_service'),
    chose_slot: sum('rdv_funnel_slot'),
    booked: sum('rdv_funnel_confirmed'),
  }

  const nextToday = todayRows.find((r) => !r.past) || null
  return {
    today,
    practitioner_slug: practitionerSlug,
    generated_at: now.toISOString(),
    summary: { today_count: todayRows.length, next_at: nextToday?.starts_at || null, todo_count: todo.filter((t) => t.kind !== 'request_followup').length },
    today_bookings: todayRows,
    to_confirm: toConfirm,
    todo,
    incomplete_report: incomplete.report || null,
    week,
    money,
    online_payments: onlinePayments,
    site,
  }
}

export async function getSecretariatToday({ supabase, userId, practitionerId, now = new Date() }) {
  if (!UUID_RE.test(String(practitionerId || ''))) return { status: 400, body: { error: 'practitioner_required' } }
  const { data: practitioner, error: ownerError } = await supabase
    .from('booking_practitioners')
    .select('id, slug, max_per_day')
    .eq('id', practitionerId)
    .eq('owner_id', userId)
    .maybeSingle()
  if (ownerError) return { status: 503, body: { error: 'owner_lookup_failed' } }
  if (!practitioner) return { status: 403, body: { error: 'forbidden' } }

  const today = parisDay(now)
  const weekStart = parisDayBounds(today).start
  const weekEnd = parisDayBounds(addDays(today, 6)).end
  const monthStart = parisDayBounds(today.slice(0, 8) + '01').start
  const sevenDaysAgo = new Date(now.getTime() - 7 * 86_400_000).toISOString()

  const [bookingsRes, rulesRes, exceptionsRes, requestsRes, monthRes, paymentsRes, eventsRes, funnelRes, offersRes] = await Promise.all([
    supabase.from('bookings')
      .select('id, service_id, status, booked_price_cents, customer_first_name, customer_last_name, customer_phone, customer_email, starts_at, ends_at, modality, video_channel, session_outcome')
      .eq('practitioner_id', practitionerId).neq('status', 'cancelled')
      .gte('starts_at', weekStart).lt('starts_at', weekEnd).order('starts_at', { ascending: true }),
    supabase.from('booking_availability_rules').select('day_of_week').eq('practitioner_id', practitionerId),
    supabase.from('booking_exceptions').select('exception_date, exception_type').eq('practitioner_id', practitionerId)
      .gte('exception_date', today).lte('exception_date', addDays(today, 6)),
    supabase.from('booking_requests')
      .select('*')
      .eq('practitioner_id', practitionerId).eq('status', 'pending').order('created_at', { ascending: false }).limit(100),
    readIdPages(() => supabase.from('rdv_financial_entries')
      .select('id, payment_method, direction, gross_cents')
      .eq('practitioner_id', practitionerId).gte('occurred_at', monthStart), 500),
    supabase.from('rdv_paypal_payments').select('status, last_error_code').gte('created_at', sevenDaysAgo).limit(1000),
    supabase.from('rdv_checkout_events').select('error_code, created_at').eq('practitioner_id', practitionerId).gte('created_at', sevenDaysAgo).limit(1000),
    supabase.from('mediumia_event_daily_counts').select('event_name, event_count')
      .in('event_name', ['rdv_funnel_service', 'rdv_funnel_slot', 'rdv_funnel_confirmed'])
      .gte('event_date', addDays(today, -6)),
    supabase.from('booking_slot_offers')
      .select('id, starts_at, expires_at, customer_first_name, customer_phone, customer_email, group_id, request_id')
      .eq('practitioner_id', practitionerId).eq('status', 'open').gt('starts_at', now.toISOString())
      .order('starts_at', { ascending: true }).limit(200),
  ])
  if ([bookingsRes, rulesRes, exceptionsRes, requestsRes, monthRes].some((r) => r.error)) {
    return { status: 503, body: { error: 'secretariat_unavailable' } }
  }

  // Personnes qui ont réservé depuis leur demande : une panne ici ne masque rien.
  let recentBookings = []
  const oldest = (requestsRes.data || []).map((r) => r.created_at).sort()[0]
  if (oldest) {
    const recent = await supabase.from('bookings').select('created_at, customer_phone, customer_email')
      .eq('practitioner_id', practitionerId).eq('status', 'confirmed').gte('created_at', oldest).limit(1000)
    if (!recent.error) recentBookings = recent.data || []
  }

  // Réponses déjà parties, personnes qui ont réécrit ou déjà réservé : même tri que
  // la page « Demandes ». Une panne ici ne masque aucune demande.
  let requests = requestsRes.data || []
  try { requests = await enrichSecretariatRequests(supabase, userId, requests) } catch { /* demandes affichées telles quelles */ }

  const bookings = bookingsRes.data || []
  const serviceIds = [...new Set(bookings.map((b) => b.service_id).filter(Boolean))]
  const [servicesRes, entriesRes] = await Promise.all([
    serviceIds.length
      ? supabase.from('booking_services').select('id, title, price_cents, duration_min, modality').in('id', serviceIds)
      : Promise.resolve({ data: [], error: null }),
    bookings.length ? readBookingEntries(supabase, practitionerId, bookings.map((b) => b.id)) : Promise.resolve({ data: [] }),
  ])
  if (servicesRes.error || entriesRes.error) return { status: 503, body: { error: 'secretariat_unavailable' } }

  // Paiements non terminés et virements à vérifier : même règle que la liste
  // « Réservations non finalisées ». Une panne ici ne masque pas le reste.
  let incomplete = { rows: [] }
  try {
    const response = await loadIncompleteReservations(supabase,practitionerId,now.getTime())
    if (response.status === 200) incomplete = response.body
  } catch { /* liste facultative */ }

  let toConfirm = []
  try { toConfirm = await loadSessionsToConfirm(supabase, practitionerId, now) } catch { /* liste facultative */ }

  let emailPending = null
  let emailOldestDueAt = null
  let reviewsPending = 0
  let deliveryIssues = null
  if (practitioner.slug === 'sebastien-seguin') {
    const [emailRes, reviewsRes, deliveryRes] = await Promise.all([
      supabase.from('mediumia_email_questions').select('due_at', { count: 'exact' })
        .in('status', ['paid', 'in_progress', 'manual_review', 'refund_pending']).order('due_at', { ascending: true }).limit(1),
      supabase.from('customer_reviews').select('id', { count: 'exact', head: true }).eq('status', 'pending'),
      supabase.from('email_delivery_issues').select('recipient', { count: 'exact', head: true }).is('resolved_at', null),
    ])
    if (!emailRes.error) { emailPending = Number(emailRes.count || 0); emailOldestDueAt = emailRes.data?.[0]?.due_at || null }
    if (!reviewsRes.error) reviewsPending = Number(reviewsRes.count || 0)
    if (!deliveryRes.error) deliveryIssues = Number(deliveryRes.count || 0)
  }

  return {
    status: 200,
    body: buildSecretariat({
      now,
      maxPerDay: practitioner.max_per_day ?? null,
      bookings,
      services: servicesRes.data || [],
      entries: entriesRes.data || [],
      rules: rulesRes.data || [],
      exceptions: exceptionsRes.data || [],
      requests,
      heldOffers: offersRes.error ? [] : offersRes.data || [],
      unansweredOffers: offersRes.error ? [] : (offersRes.data || []).filter((o) => Date.parse(o.expires_at) <= now.getTime()).slice(0, 20),
      incomplete,
      monthEntries: monthRes.data || [],
      payments: paymentsRes.error ? [] : paymentsRes.data || [],
      checkoutEvents: eventsRes.error ? [] : eventsRes.data || [],
      funnel: funnelRes.error ? [] : funnelRes.data || [],
      emailPending,
      emailOldestDueAt,
      reviewsPending,
      deliveryIssues,
      toConfirm,
      recentBookings,
      practitionerSlug: practitioner.slug,
    }),
  }
}
