// Synchronisation Google Agenda des demandes de virement (`rdv_booking_holds`).
//
// Trois moments dans la vie d'une demande :
//   1. création      → événement provisoire (couleur JAUNE BANANE, colorId 5)
//      titre « [Virement en attente] Prénom Nom » ; écrit `google_event_id`
//      sur le hold.
//   2. validation    → le MÊME événement devient définitif (couleur neutre,
//      titre `Prestation — Client`, description complète). Jamais de doublon :
//      on PATCH l'existant, on n'en recrée pas.
//   3. annulation    → suppression de l'événement Google puis effacement de
//      `google_event_id` sur le hold.
//
// Tout est idempotent : chaque helper vérifie l'état courant avant d'agir,
// et sait reprendre en cas de panne (status 'retry' avec comptage d'essais).

import { CABINET_LOCATION, isCabinetAppointment } from './cabinetAddress.js'

const CALENDAR_ROOT = 'https://www.googleapis.com/calendar/v3/calendars'
const PROVISIONAL_COLOR_ID = '5'       // Banana (jaune)
const SYNC_TIMEOUT_MS = 8000
const MAX_ATTEMPTS = 6

// ── Utilitaires internes ─────────────────────────────────────────────────────

// ID Google déterministe à partir de l'UUID du hold. Base32hex (a-v, 0-9),
// 38 caractères : accepté par l'API Google Calendar. Permet d'être idempotent
// même en cas de timeout réseau : un retry recréera la même clé, et Google
// répondra « duplicate » que l'on sait traiter sans doublon.
export function bankHoldGoogleEventId(holdId) {
  return 'mdiabk' + String(holdId || '').replace(/-/g, '').toLowerCase()
}

function controller() {
  if (typeof AbortController !== 'function') return { signal: undefined, done() {} }
  const c = new AbortController()
  const timer = setTimeout(() => c.abort(), SYNC_TIMEOUT_MS)
  return { signal: c.signal, done() { clearTimeout(timer) } }
}

function buildProvisionalEventBody({ hold, service, practitioner }) {
  const name = [hold.customer_first_name, hold.customer_last_name].filter(Boolean).join(' ').trim() || 'Client'
  const serviceTitle = service?.title || 'Prestation MediumIA'
  // Montant à afficher : ce que la cliente doit VERSER (arrhes ou solde),
  // pas le prix total du service. Pour un service 80 € avec arrhes 20 €, on
  // doit annoncer « Virement demandé : 20,00 € » au praticien, pas 80 €.
  const transferAmount = Number(hold.reservation_payment_cents || 0)
  const servicePrice = Number(hold.service_price_cents || 0)
  const description = [
    'MediumIA — DEMANDE DE VIREMENT EN ATTENTE',
    'Le créneau est bloqué jusqu\u2019\u00e0 r\u00e9ception du virement ou annulation explicite.',
    '',
    `Client : ${name}`,
    `Email : ${hold.customer_email || '—'}`,
    ...(hold.customer_phone ? [`T\u00e9l\u00e9phone : ${hold.customer_phone}`] : []),
    `Prestation : ${serviceTitle}`,
    hold.selected_modality === 'video' ? 'Visio — WhatsApp / FaceTime (\u00e0 confirmer)' : 'En pr\u00e9sence',
    ...(transferAmount ? [`Virement demand\u00e9 : ${(transferAmount / 100).toFixed(2)} \u20ac`] : []),
    ...(servicePrice && servicePrice !== transferAmount ? [`Prix total du service : ${(servicePrice / 100).toFixed(2)} \u20ac`] : []),
    `Identifiant hold MediumIA : ${hold.id}`,
  ].join('\n')
  return {
    summary: `[Virement en attente] ${name}`,
    description,
    start: { dateTime: hold.starts_at, timeZone: 'Europe/Paris' },
    end: { dateTime: hold.ends_at, timeZone: 'Europe/Paris' },
    colorId: PROVISIONAL_COLOR_ID,
    location: isCabinetAppointment({ practitionerSlug: practitioner?.slug, modality: hold.selected_modality })
      ? CABINET_LOCATION : undefined,
  }
}

// Importe `privateBookingNote` paresseusement pour éviter le cycle d'import.
let _privateBookingNoteFn = null
async function privateBookingNoteAsync(event) {
  if (!_privateBookingNoteFn) _privateBookingNoteFn = (await import('./googleCalendarEvents.js')).privateBookingNote
  return _privateBookingNoteFn(event)
}

function buildFinalEventBody({ booking, service, practitioner }) {
  const name = [booking.customer_first_name, booking.customer_last_name].filter(Boolean).join(' ').trim() || 'Client'
  const serviceTitle = service?.title || 'Prestation MediumIA'
  const price = Number(booking.booked_price_cents || 0)
  const paid = Number(booking.reservation_payment_cents || 0)
  const description = [
    'MediumIA Rendez-vous',
    '',
    paid || !price ? 'Virement valid\u00e9 par le praticien' : 'Paiement en ligne non abouti : \u00e0 r\u00e9gler le jour de la s\u00e9ance',
    `Client : ${name}`,
    `Email : ${booking.customer_email || '—'}`,
    ...(booking.customer_phone ? [`T\u00e9l\u00e9phone : ${booking.customer_phone}`] : []),
    `Prestation : ${serviceTitle}`,
    booking.modality === 'video' ? 'Visio — ' + (booking.video_channel || 'canal \u00e0 confirmer') : 'En pr\u00e9sence',
    ...(price ? [`Prix total : ${(price / 100).toFixed(2)} \u20ac`] : []),
    ...(paid ? [`Arrhes encaiss\u00e9es : ${(paid / 100).toFixed(2)} \u20ac`] : []),
    `Identifiant MediumIA : ${booking.id}`,
  ].join('\n')
  return {
    summary: `${serviceTitle} — ${name}`,
    description,
    start: { dateTime: booking.starts_at, timeZone: booking.timezone || 'Europe/Paris' },
    end: { dateTime: booking.ends_at, timeZone: booking.timezone || 'Europe/Paris' },
    // Supprimer la couleur provisoire : `null` retire le colorId côté Google.
    colorId: null,
    location: isCabinetAppointment({ practitionerSlug: practitioner?.slug, modality: booking.modality })
      ? CABINET_LOCATION : undefined,
  }
}

async function markHoldSync({ supabase, holdId, patch }) {
  await supabase.from('rdv_booking_holds').update({
    ...patch,
    google_sync_updated_at: new Date().toISOString(),
  }).eq('id', holdId)
}

async function readPractitionerSlug(supabase, practitionerId) {
  if (!practitionerId) return null
  const { data } = await supabase.from('booking_practitioners').select('slug').eq('id', practitionerId).maybeSingle()
  return data?.slug || null
}

// Une annulation a pu aboutir pendant la création (son DELETE a reçu 404 avant
// que Google n'enregistre le POST) : on relit l'état et on supprime si besoin.
async function settleCreatedEvent({ supabase, holdId, eventId, fetchImpl, getAccess, idempotent = false }) {
  const { data: fresh } = await supabase.from('rdv_booking_holds').select('status, converted_booking_id').eq('id', holdId).maybeSingle()
  if (fresh && ['expired', 'cancelled'].includes(fresh.status)) {
    const cleanup = await cancelProvisionalGoogleEventForBankHold({ supabase, holdId, fetchImpl, getAccess })
    return { status: 'cancelled_after_race', google_event_id: eventId, cleanup: cleanup.status }
  }
  // Virement confirmé pendant la création : la promotion a pu ne rien trouver
  // et créer l'événement du RDV. Un seul événement doit subsister.
  if (fresh?.status === 'converted' && fresh.converted_booking_id) {
    const { data: b } = await supabase.from('bookings').select('google_event_id').eq('id', fresh.converted_booking_id).maybeSingle()
    if (b?.google_event_id && b.google_event_id !== eventId) {
      const cleanup = await cancelProvisionalGoogleEventForBankHold({ supabase, holdId, fetchImpl, getAccess })
      if (!['deleted', 'already_deleted'].includes(cleanup.status)) {
        // Hold converti : la reprise ne le supprimerait pas (elle promeut le
        // booking). On le signale donc directement au secrétariat.
        await markHoldSync({ supabase, holdId, patch: {
          google_event_id: eventId, google_sync_status: 'review',
          google_sync_error: 'orphan_duplicate_event:' + String(cleanup.reason || cleanup.status).slice(0, 80),
        } })
        console.error('[bank-google] doublon provisoire non supprimé', { holdId, reason: cleanup.reason || cleanup.status })
      }
      return { status: 'duplicate_removed', google_event_id: b.google_event_id, cleanup: cleanup.status }
    }
    return promoteProvisionalGoogleEventToBooking({ supabase, bookingId: fresh.converted_booking_id, fetchImpl, getAccess })
  }
  return { status: 'synced', google_event_id: eventId, ...(idempotent ? { idempotent: true } : {}) }
}

// ── Création : événement provisoire (jaune banane) ───────────────────────────
export async function createProvisionalGoogleEventForBankHold({ supabase, holdId, fetchImpl = fetch, getAccess = null }) {
  const { data: hold, error } = await supabase.from('rdv_booking_holds').select(`
    id, practitioner_id, service_id, status,
    starts_at, ends_at, selected_modality, service_price_cents, reservation_payment_cents,
    customer_first_name, customer_last_name, customer_email, customer_phone,
    google_event_id, google_sync_status, google_sync_attempt_count
  `).eq('id', holdId).maybeSingle()
  if (error || !hold) return { status: 'failed', reason: 'hold_not_found' }
  // Idempotence : si l'événement existe déjà sur ce hold, rien à faire.
  if (hold.google_event_id) return { status: 'already_synced', google_event_id: hold.google_event_id }
  if (hold.status !== 'payment_pending') return { status: 'skipped', reason: 'hold_not_pending' }

  const access = await (getAccess || (await import('./googleCalendarEvents.js')).getActiveCalendarAccessForSync
    || (() => { throw new Error('calendar_access_not_wired') }))(supabase, hold.practitioner_id)
  if (access.status !== 'ready') {
    const retryable = access.status === 'failed' || access.status === 'not_connected'
    await markHoldSync({ supabase, holdId, patch: {
      google_sync_status: retryable ? 'retry' : 'review',
      google_sync_error: access.status + (access.reason ? ':' + access.reason : ''),
      google_sync_attempt_count: (hold.google_sync_attempt_count || 0) + 1,
    } })
    return { status: access.status, reason: access.reason || null }
  }

  const [{ data: service }, slug] = await Promise.all([
    supabase.from('booking_services').select('title').eq('id', hold.service_id).maybeSingle(),
    readPractitionerSlug(supabase, hold.practitioner_id),
  ])
  const deterministicId = bankHoldGoogleEventId(hold.id)
  const body = { id: deterministicId, ...buildProvisionalEventBody({ hold, service: service || null, practitioner: { slug } }) }
  // Nettoie les champs undefined pour un corps JSON valide.
  if (body.location === undefined) delete body.location

  const url = new URL(`${CALENDAR_ROOT}/${encodeURIComponent(access.calendarId)}/events`)
  // `sendUpdates=none` : Google n'envoie aucun e-mail d'invitation au client.
  url.searchParams.set('sendUpdates', 'none')
  const c = controller()
  try {
    const response = await fetchImpl(url.toString(), {
      method: 'POST',
      headers: { Authorization: `Bearer ${access.accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      ...(c.signal ? { signal: c.signal } : {}),
    })
    // 409 duplicate = retry après timeout : l'événement a bien été créé lors
    // d'une tentative précédente, on est idempotent et on écrit l'ID dans le hold.
    if (response.status === 409) {
      await markHoldSync({ supabase, holdId, patch: {
        google_event_id: deterministicId,
        google_sync_status: 'synced',
        google_sync_error: null,
        google_sync_attempt_count: (hold.google_sync_attempt_count || 0) + 1,
      } })
      // L'événement existant peut dater d'avant un déplacement de la demande :
      // on lui applique les heures actuelles du hold (échec → retry du cron).
      const realigned = await rescheduleProvisionalGoogleEventForBankHold({ supabase, holdId, eventId: deterministicId, fetchImpl, getAccess })
      const settled = await settleCreatedEvent({ supabase, holdId, eventId: deterministicId, fetchImpl, getAccess, idempotent: true })
      return realigned.status === 'failed' && settled.status === 'synced' ? { ...settled, status: 'retry', reason: realigned.reason } : settled
    }
    if (!response.ok) {
      const data = await response.json().catch(() => ({}))
      const reason = data?.error?.errors?.[0]?.reason || data?.error?.status || `http_${response.status}`
      const terminal = [400, 401, 403, 404, 410].includes(response.status)
      const attempts = (hold.google_sync_attempt_count || 0) + 1
      await markHoldSync({ supabase, holdId, patch: {
        google_sync_status: terminal || attempts >= MAX_ATTEMPTS ? 'review' : 'retry',
        google_sync_error: reason.slice(0, 120),
        google_sync_attempt_count: attempts,
      } })
      return { status: 'failed', reason }
    }
    const data = await response.json()
    // ID attendu = deterministicId ; Google renvoie le même.
    await markHoldSync({ supabase, holdId, patch: {
      google_event_id: data.id || deterministicId,
      google_sync_status: 'synced',
      google_sync_error: null,
      google_sync_attempt_count: (hold.google_sync_attempt_count || 0) + 1,
    } })
    // Déplacement pendant la création : l'événement porte les heures envoyées,
    // on le recale si le hold a bougé depuis (échec → retry du cron).
    const createdId = data.id || deterministicId
    const { data: moved } = await supabase.from('rdv_booking_holds').select('status, starts_at, ends_at').eq('id', holdId).maybeSingle()
    if (moved?.status === 'payment_pending'
        && (Date.parse(moved.starts_at) !== Date.parse(body.start.dateTime) || Date.parse(moved.ends_at) !== Date.parse(body.end.dateTime))) {
      const realigned = await rescheduleProvisionalGoogleEventForBankHold({ supabase, holdId, eventId: createdId, fetchImpl, getAccess })
      if (realigned.status !== 'rescheduled') return { status: 'retry', reason: realigned.reason || 'moved_during_creation', google_event_id: createdId }
    }
    return settleCreatedEvent({ supabase, holdId, eventId: createdId, fetchImpl, getAccess })
  } catch (err) {
    const attempts = (hold.google_sync_attempt_count || 0) + 1
    await markHoldSync({ supabase, holdId, patch: {
      google_sync_status: attempts >= MAX_ATTEMPTS ? 'review' : 'retry',
      google_sync_error: (err?.name || 'network_error').slice(0, 120),
      google_sync_attempt_count: attempts,
    } })
    return { status: 'failed', reason: err?.name === 'AbortError' ? 'timeout' : 'network_error' }
  } finally { c.done() }
}

// ── Déplacement d'une demande en attente : même événement, nouvelles heures ──
export async function rescheduleProvisionalGoogleEventForBankHold({ supabase, holdId, eventId = null, fetchImpl = fetch, getAccess = null }) {
  const { data: hold } = await supabase.from('rdv_booking_holds')
    .select('id, practitioner_id, status, starts_at, ends_at, google_event_id, google_sync_attempt_count')
    .eq('id', holdId).maybeSingle()
  if (!hold) return { status: 'failed', reason: 'hold_not_found' }
  if (hold.status !== 'payment_pending') return { status: 'skipped', reason: 'hold_not_pending' }
  const targetEventId = hold.google_event_id || eventId
  if (!targetEventId) return createProvisionalGoogleEventForBankHold({ supabase, holdId, fetchImpl, getAccess })
  const attempts = Number(hold.google_sync_attempt_count || 0) + 1
  const fail = async (reason, terminal = false) => {
    await markHoldSync({ supabase, holdId, patch: {
      google_sync_status: terminal || attempts >= MAX_ATTEMPTS ? 'review' : 'retry',
      google_sync_error: ('reschedule_failed:' + reason).slice(0, 120),
      google_sync_attempt_count: attempts,
    } })
    return { status: 'failed', reason }
  }
  const access = await (getAccess || (await import('./googleCalendarEvents.js')).getActiveCalendarAccessForSync)(supabase, hold.practitioner_id)
  if (access.status !== 'ready') return fail(access.status)
  const url = new URL(`${CALENDAR_ROOT}/${encodeURIComponent(access.calendarId)}/events/${encodeURIComponent(targetEventId)}`)
  url.searchParams.set('sendUpdates', 'none')
  // Un déplacement concurrent peut changer les heures pendant le PATCH : on
  // relit le hold après chaque envoi et on renvoie tant qu'il a changé (3 fois
  // au plus). « synced » n'est écrit que pour les heures réellement envoyées.
  let times = { starts_at: hold.starts_at, ends_at: hold.ends_at }
  for (let round = 0; round < 3; round += 1) {
    const c = controller()
    try {
      const response = await fetchImpl(url.toString(), {
        method: 'PATCH',
        headers: { Authorization: `Bearer ${access.accessToken}`, 'Content-Type': 'application/json' },
        body: JSON.stringify({
          start: { dateTime: times.starts_at, timeZone: 'Europe/Paris' },
          end: { dateTime: times.ends_at, timeZone: 'Europe/Paris' },
        }),
        ...(c.signal ? { signal: c.signal } : {}),
      })
      if (!response.ok) return fail(`http_${response.status}`, [400, 401, 403, 404, 410].includes(response.status))
    } catch (err) {
      return fail(err?.name === 'AbortError' ? 'timeout' : 'network_error')
    } finally { c.done() }
    const { data: fresh } = await supabase.from('rdv_booking_holds')
      .select('status, starts_at, ends_at, converted_booking_id').eq('id', holdId).maybeSingle()
    // Virement confirmé pendant le recalage : notre PATCH a pu écraser
    // l'événement promu avec d'anciennes heures. On le repromeut (même
    // événement, données et heures du RDV confirmé).
    if (fresh?.status === 'converted' && fresh.converted_booking_id) {
      return promoteProvisionalGoogleEventToBooking({ supabase, bookingId: fresh.converted_booking_id, fetchImpl, getAccess })
    }
    if (!fresh || fresh.status !== 'payment_pending') return { status: 'skipped', reason: 'hold_not_pending' }
    if (Date.parse(fresh.starts_at) === Date.parse(times.starts_at) && Date.parse(fresh.ends_at) === Date.parse(times.ends_at)) {
      await supabase.from('rdv_booking_holds').update({
        google_sync_status: 'synced', google_sync_error: null, google_sync_attempt_count: attempts,
        google_sync_updated_at: new Date().toISOString(),
      }).eq('id', holdId).eq('starts_at', times.starts_at).eq('ends_at', times.ends_at)
      return { status: 'rescheduled', google_event_id: targetEventId }
    }
    times = { starts_at: fresh.starts_at, ends_at: fresh.ends_at }
  }
  // Toujours en mouvement : on laisse le cron reprendre plus tard.
  await markHoldSync({ supabase, holdId, patch: { google_sync_status: 'pending', google_sync_error: 'reschedule_concurrent_moves' } })
  return { status: 'retry', reason: 'concurrent_moves' }
}

// ── Validation : promotion du MÊME événement vers l'état définitif ───────────
export async function promoteProvisionalGoogleEventToBooking({ supabase, bookingId, fetchImpl = fetch, getAccess = null }) {
  const { data: booking, error } = await supabase.from('bookings').select(`
    id, practitioner_id, service_id, starts_at, ends_at, timezone, status,
    modality, video_channel, customer_first_name, customer_last_name, customer_email, customer_phone,
    customer_message, booked_price_cents, reservation_payment_cents, google_event_id
  `).eq('id', bookingId).maybeSingle()
  if (error || !booking) return { status: 'failed', reason: 'booking_not_found' }
  if (booking.status !== 'confirmed') {
    // RDV annulé alors que la promotion n'avait pas encore abouti : l'événement
    // n'est rattaché qu'au hold, l'annulation du booking ne peut pas le trouver.
    // On supprime donc l'événement du hold (jamais celui d'un booking synchronisé).
    if (booking.status === 'cancelled' && !booking.google_event_id) {
      const { data: h } = await supabase.from('rdv_booking_holds').select('id')
        .eq('converted_booking_id', booking.id).maybeSingle()
      if (h?.id) {
        const cleanup = await cancelProvisionalGoogleEventForBankHold({ supabase, holdId: h.id, fetchImpl, getAccess })
        return { status: 'skipped', reason: 'booking_cancelled', cleanup: cleanup.status }
      }
    }
    return { status: 'skipped', reason: 'booking_not_confirmed' }
  }

  // L'événement provisoire a été écrit sur le hold ; après confirmation on le
  // retrouve via converted_booking_id. Idempotent : si c'est déjà promu
  // (booking.google_event_id est aligné sur le hold), on marque synced et on sort.
  let googleEventId = booking.google_event_id
  let holdId = null
  let holdAttempts = 0
  let reconciling = false
  const { data: hold } = await supabase.from('rdv_booking_holds')
    .select('id, google_event_id, google_sync_attempt_count')
    .eq('converted_booking_id', booking.id).maybeSingle()
  if (hold?.id) {
    holdId = hold.id
    holdAttempts = Number(hold.google_sync_attempt_count || 0)
    if (!googleEventId && hold.google_event_id) googleEventId = hold.google_event_id
  }
  // Le RDV a son propre événement (rattaché à la main ou créé à part) et le
  // hold garde encore l'événement jaune : on ne touche jamais à celui du RDV,
  // on supprime seulement le jaune.
  // Événement rattaché à la main lors d'une régularisation : jamais modifié,
  // même si l'événement jaune a déjà été supprimé (hold sans ID).
  if (booking.google_event_id) {
    const { data: attached } = await supabase.from('rdv_bank_request_actions').select('id')
      .eq('attached_google_event_id', booking.google_event_id).limit(1).maybeSingle()
    // Rattachement depuis l'agenda (rdv_admin_attach_google_event).
    const { data: linkedByAgenda } = attached ? { data: null } : await supabase.from('rdv_google_event_links').select('id')
      .eq('booking_id', booking.id).eq('google_event_id', booking.google_event_id).limit(1).maybeSingle()
    if (attached || linkedByAgenda) {
      if (holdId && hold.google_event_id && hold.google_event_id !== booking.google_event_id) {
        const cleanup = await cancelProvisionalGoogleEventForBankHold({ supabase, holdId, fetchImpl, getAccess })
        return { status: 'skipped', reason: 'attached_manual_event', cleanup: cleanup.status, google_event_id: booking.google_event_id }
      }
      return { status: 'skipped', reason: 'attached_manual_event', google_event_id: booking.google_event_id }
    }
  }
  if (holdId && hold.google_event_id && booking.google_event_id && booking.google_event_id !== hold.google_event_id) {
    const cleanup = await cancelProvisionalGoogleEventForBankHold({ supabase, holdId, fetchImpl, getAccess })
    return { status: 'skipped', reason: 'booking_has_own_event', cleanup: cleanup.status, google_event_id: booking.google_event_id }
  }
  // Création incertaine : le POST provisoire a pu être accepté par Google sans
  // que la réponse arrive (ID jamais persisté). On tente le PATCH sur l'ID
  // déterministe du hold : 404 = aucun orphelin, le caller crée normalement ;
  // succès = on retrouve et promeut l'événement, jamais de second événement.
  if (!googleEventId && holdId) {
    googleEventId = bankHoldGoogleEventId(holdId)
    reconciling = true
  }
  if (!googleEventId) return { status: 'skipped', reason: 'no_provisional_event' }

  const access = await (getAccess || (await import('./googleCalendarEvents.js')).getActiveCalendarAccessForSync)(supabase, booking.practitioner_id)
  if (access.status !== 'ready') {
    if (holdId) {
      await markHoldSync({ supabase, holdId, patch: {
        google_sync_status: access.status === 'not_connected' ? 'retry' : 'retry',
        google_sync_error: access.status + (access.reason ? ':' + access.reason : ''),
        google_sync_attempt_count: holdAttempts + 1,
      } })
    }
    return { status: access.status, reason: access.reason || null, google_event_id: googleEventId }
  }
  const [{ data: service }, slug] = await Promise.all([
    supabase.from('booking_services').select('title').eq('id', booking.service_id).maybeSingle(),
    readPractitionerSlug(supabase, booking.practitioner_id),
  ])
  const body = buildFinalEventBody({ booking, service: service || null, practitioner: { slug } })
  if (body.location === undefined) delete body.location
  // Conserver la note du client (visibilité privée), comme le fait l'ancien
  // sync `syncBookingToGoogleCalendar` via `privateBookingNote`.
  const noteApplied = await privateBookingNoteAsync({ description: body.description, customerMessage: booking.customer_message })
  if (noteApplied.description) body.description = noteApplied.description
  if (noteApplied.visibility) body.visibility = noteApplied.visibility

  const url = new URL(`${CALENDAR_ROOT}/${encodeURIComponent(access.calendarId)}/events/${encodeURIComponent(googleEventId)}`)
  url.searchParams.set('sendUpdates', 'none')
  const c = controller()
  try {
    const response = await fetchImpl(url.toString(), {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${access.accessToken}`, 'Content-Type': 'application/json' },
      body: JSON.stringify(body),
      ...(c.signal ? { signal: c.signal } : {}),
    })
    if (!response.ok) {
      if (reconciling && (response.status === 404 || response.status === 410)) {
        return { status: 'skipped', reason: 'no_provisional_event' }
      }
      const data = await response.json().catch(() => ({}))
      const reason = data?.error?.errors?.[0]?.reason || data?.error?.status || `http_${response.status}`
      const terminal = [400, 401, 403, 404, 410].includes(response.status)
      const nextAttempts = holdAttempts + 1
      if (holdId) {
        // IMPORTANT : on persiste 'retry' sur le hold pour que le retry batch
        // le reprenne, et on ne touche PAS à l'événement (jamais supprimé).
        await markHoldSync({ supabase, holdId, patch: {
          google_sync_status: terminal || nextAttempts >= MAX_ATTEMPTS ? 'review' : 'retry',
          google_sync_error: reason.slice(0, 120),
          google_sync_attempt_count: nextAttempts,
        } })
      }
      return { status: 'failed', reason, google_event_id: googleEventId }
    }
    // Rattache l'événement au booking (jamais de recréation ailleurs), sans
    // jamais écraser un événement rattaché à la main pendant la promotion.
    const linked = await supabase.from('bookings').update({ google_event_id: googleEventId })
      .eq('id', booking.id).or(`google_event_id.is.null,google_event_id.eq.${googleEventId}`).select('id')
    if (!linked.error && Array.isArray(linked.data) && linked.data.length === 0) {
      const cleanup = holdId
        ? await cancelProvisionalGoogleEventForBankHold({ supabase, holdId, fetchImpl, getAccess })
        : { status: 'skipped' }
      return { status: 'skipped', reason: 'attached_concurrently', cleanup: cleanup.status }
    }
    if (holdId) await markHoldSync({ supabase, holdId, patch: {
      ...(reconciling ? { google_event_id: googleEventId } : {}),
      google_sync_status: 'synced', google_sync_error: null,
      google_sync_attempt_count: holdAttempts + 1,
    } })
    return { status: 'promoted', google_event_id: googleEventId }
  } catch (err) {
    const nextAttempts = holdAttempts + 1
    if (holdId) {
      await markHoldSync({ supabase, holdId, patch: {
        google_sync_status: nextAttempts >= MAX_ATTEMPTS ? 'review' : 'retry',
        google_sync_error: (err?.name || 'network_error').slice(0, 120),
        google_sync_attempt_count: nextAttempts,
      } })
    }
    return { status: 'failed', reason: err?.name === 'AbortError' ? 'timeout' : 'network_error', google_event_id: googleEventId }
  } finally { c.done() }
}

// ── Repli : aucun événement provisoire n'existe chez Google ──────────────────
// Crée l'événement du RDV confirmé avec la synchro standard (ID dérivé du
// booking, idempotente). Utilisé à la validation ET par la reprise du cron.
export async function syncBankBookingWithoutProvisional({ supabase, bookingId, syncBooking = null }) {
  const { data: booking } = await supabase.from('bookings').select(`
    id, practitioner_id, service_id, status, starts_at, ends_at, timezone,
    customer_first_name, customer_last_name, customer_email, customer_phone, customer_message,
    modality, video_channel, google_event_id
  `).eq('id', bookingId).maybeSingle()
  if (!booking) return { status: 'failed', reason: 'booking_not_found' }
  if (booking.status !== 'confirmed') return { status: 'skipped', reason: 'booking_not_confirmed' }
  const [{ data: service }, { data: practitioner }] = await Promise.all([
    supabase.from('booking_services').select('title').eq('id', booking.service_id).maybeSingle(),
    supabase.from('booking_practitioners').select('slug, timezone').eq('id', booking.practitioner_id).maybeSingle(),
  ])
  const sync = syncBooking || (await import('./googleCalendarEvents.js')).syncBookingToGoogleCalendar
  const name = booking.customer_first_name + ' ' + booking.customer_last_name
  return sync({
    supabase, practitionerId: booking.practitioner_id, bookingId: booking.id,
    currentGoogleEventId: booking.google_event_id,
    event: {
      title: (service?.title || 'Prestation MediumIA') + ' — ' + name,
      startsAt: booking.starts_at, endsAt: booking.ends_at,
      timezone: practitioner?.timezone || booking.timezone || 'Europe/Paris',
      customerMessage: booking.customer_message,
      location: isCabinetAppointment({ practitionerSlug: practitioner?.slug, modality: booking.modality }) ? CABINET_LOCATION : undefined,
      description: ['MediumIA Rendez-vous', '', booking.reservation_payment_cents === 0 ? 'Paiement en ligne non abouti : à régler le jour de la séance' : 'Virement validé par le praticien',
        'Client : ' + name,
        'Email : ' + booking.customer_email,
        ...(booking.customer_phone ? ['Téléphone : ' + booking.customer_phone] : []),
        ...(booking.modality === 'video' ? ['Visio : ' + (booking.video_channel || 'canal à confirmer')] : []),
        'Identifiant MediumIA : ' + booking.id].join('\n'),
    },
  })
}

// Échec de suppression : l'ID est conservé (la reprise sait quoi supprimer),
// les essais sont comptés et le dossier passe en « review » au-delà du
// maximum, ce qui l'affiche au secrétariat. Jamais d'échec silencieux.
async function recordCleanupFailure({ supabase, hold, eventId, reason }) {
  const attempts = Number(hold.google_sync_attempt_count || 0) + 1
  const review = attempts >= MAX_ATTEMPTS
  await markHoldSync({ supabase, holdId: hold.id, patch: {
    google_event_id: eventId,
    google_sync_status: review ? 'review' : 'retry',
    google_sync_error: ('orphan_cleanup_failed:' + reason).slice(0, 120),
    google_sync_attempt_count: attempts,
  } })
  console.error('[bank-google] suppression de l\u2019événement provisoire en échec', { holdId: hold.id, attempts, reason, review })
}

// ── Annulation : suppression de l'événement provisoire ───────────────────────
export async function cancelProvisionalGoogleEventForBankHold({ supabase, holdId, fetchImpl = fetch, getAccess = null }) {
  const { data: hold } = await supabase.from('rdv_booking_holds')
    .select('id, practitioner_id, google_event_id, google_sync_status, google_sync_attempt_count').eq('id', holdId).maybeSingle()
  if (!hold) return { status: 'skipped', reason: 'hold_not_found' }
  // Réconcilie les créations incertaines : si la POST précédente a été
  // acceptée par Google mais la réponse perdue, l'ID n'a jamais été persisté.
  // L'ID Google étant déterministe, on peut quand même tenter la suppression.
  // Google renvoie 404 si le fantôme n'existe pas — idempotent.
  const targetEventId = hold.google_event_id || bankHoldGoogleEventId(hold.id)

  const access = await (getAccess || (await import('./googleCalendarEvents.js')).getActiveCalendarAccessForSync)(supabase, hold.practitioner_id)
  if (access.status !== 'ready') {
    await recordCleanupFailure({ supabase, hold, eventId: targetEventId, reason: access.status })
    return { status: access.status }
  }
  const url = new URL(`${CALENDAR_ROOT}/${encodeURIComponent(access.calendarId)}/events/${encodeURIComponent(targetEventId)}`)
  url.searchParams.set('sendUpdates', 'none')
  const c = controller()
  try {
    const response = await fetchImpl(url.toString(), {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${access.accessToken}` },
      ...(c.signal ? { signal: c.signal } : {}),
    })
    if (response.ok || response.status === 404 || response.status === 410) {
      await markHoldSync({ supabase, holdId, patch: {
        google_event_id: null,
        google_sync_status: 'cancelled',
        google_sync_error: null,
      } })
      return { status: response.ok ? 'deleted' : 'already_deleted' }
    }
    await recordCleanupFailure({ supabase, hold, eventId: targetEventId, reason: `http_${response.status}` })
    return { status: 'failed', reason: `http_${response.status}` }
  } catch (err) {
    await recordCleanupFailure({ supabase, hold, eventId: targetEventId, reason: err?.name || 'network_error' })
    return { status: 'failed', reason: err?.name === 'AbortError' ? 'timeout' : 'network_error' }
  } finally { c.done() }
}

// ── Rejeu en lot : pour les holds dont la synchro a échoué temporairement ────
// Reprise automatique des échecs de synchronisation Google des NOUVELLES demandes.
//   - google_sync_status NULL (anciens holds, pré-déploiement) → jamais touché.
//   - 'pending' / 'retry' → selon l'état réel du dossier (cf. 4 cas ci-dessous).
//   - 'review' → stoppé, requiert une intervention humaine.
//   - 'synced' / 'cancelled' → final, rien à faire.
//
// Les quatre cas pris en charge pour les nouvelles demandes, selon la consigne :
//   1. Virement en attente (hold payment_pending, event absent) : créer.
//   2. Virement confirmé (hold converted, event présent, booking sans id) :
//      promouvoir le MÊME événement — JAMAIS supprimer.
//   3. Annulation explicite (hold expired/cancelled par la RPC, event présent) :
//      supprimer uniquement l'événement associé.
//   4. Erreur Google : conserver le dossier, enregistrer l'échec, laisser status='retry'.
export async function retryBankHoldGoogleSync({ supabase, limit = 20, now = new Date(), fetchImpl = fetch, getAccess = null, syncBooking = null }) {
  const { data: pending } = await supabase.from('rdv_booking_holds')
    .select('id, status, google_event_id, google_sync_status, google_sync_attempt_count, converted_booking_id')
    .in('google_sync_status', ['pending', 'retry'])
    .order('google_sync_updated_at', { ascending: true, nullsFirst: true })
    .limit(limit)
  const results = []
  for (const row of pending || []) {
    let outcome
    if (row.status === 'payment_pending') {
      // Cas 1 : création (ou réconciliation idempotente si l'event existe déjà).
      // Un hold déjà doté d'un événement et repassé en pending a été déplacé.
      outcome = row.google_event_id
        ? await rescheduleProvisionalGoogleEventForBankHold({ supabase, holdId: row.id, fetchImpl, getAccess })
        : await createProvisionalGoogleEventForBankHold({ supabase, holdId: row.id, fetchImpl, getAccess })
    } else if (row.status === 'converted' && row.converted_booking_id) {
      // Cas 2 : virement confirmé — promotion du même event. Jamais de suppression.
      outcome = await promoteProvisionalGoogleEventToBooking({ supabase, bookingId: row.converted_booking_id, fetchImpl, getAccess })
      if (outcome.status === 'skipped' && outcome.reason === 'no_provisional_event') {
        // Aucun événement provisoire chez Google : on crée celui du RDV, sinon
        // le RDV confirmé n'apparaîtrait jamais dans l'agenda.
        const fb = await syncBankBookingWithoutProvisional({ supabase, bookingId: row.converted_booking_id, syncBooking })
        const ok = fb.status === 'synced' || fb.status === 'already_synced'
        const attempts = Number(row.google_sync_attempt_count || 0) + 1
        await markHoldSync({ supabase, holdId: row.id, patch: ok
          ? { google_sync_status: 'synced', google_sync_error: null, google_sync_attempt_count: attempts }
          : { google_sync_status: attempts >= MAX_ATTEMPTS ? 'review' : 'retry',
              google_sync_error: String(fb.reason || fb.status || 'booking_sync_failed').slice(0, 120),
              google_sync_attempt_count: attempts } })
        outcome = { status: ok ? 'booking_event_synced' : 'failed', reason: fb.reason || null, google_event_id: fb.google_event_id || null }
      }
    } else if (['expired', 'cancelled'].includes(row.status) && row.google_event_id) {
      // Cas 3 : annulation explicite (RPC cancel) → suppression de l'event.
      outcome = await cancelProvisionalGoogleEventForBankHold({ supabase, holdId: row.id, fetchImpl, getAccess })
    } else {
      // Rien à faire : dossier sans action attendue.
      await markHoldSync({ supabase, holdId: row.id, patch: { google_sync_status: 'synced', google_sync_error: null } })
      outcome = { status: 'already_up_to_date' }
    }
    results.push({ id: row.id, hold_status: row.status, ...outcome })
    // Cas 4 : si l'opération a échoué, chaque helper a déjà persisté 'retry'
    // ou 'review' avec le compteur d'essais. Rien à faire ici en plus.
  }
  return { processed: results.length, results, now: now.toISOString() }
}

export const BANK_SYNC_COLOR_ID = PROVISIONAL_COLOR_ID
export const __test = { buildProvisionalEventBody, buildFinalEventBody }
