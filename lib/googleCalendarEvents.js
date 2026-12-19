/**
 * lib/googleCalendarEvents.js
 *
 * Crée ou synchronise un événement Google Calendar pour un booking MediumIA.
 *
 * Idempotent :
 *   - si booking.google_event_id est déjà renseigné → retourne already_synced
 *   - utilise un event ID déterministe (UUID sans tirets) pour éviter les
 *     doublons en cas de retry réseau
 *
 * Ne lance jamais d'exception. Ne logue jamais de tokens.
 */

import { decrypt, encrypt, refreshGoogleToken } from './googleOAuth.js'

/**
 * Convertit un UUID de booking en Google Calendar event ID valide.
 * Google event ID : 5-1024 chars, [0-9a-v].
 * UUID hex (0-9, a-f) ⊂ [0-9a-v] → suppression des tirets suffit.
 */
export function toGoogleEventId(bookingId) {
  return bookingId.replace(/-/g, '') // 32 chars [0-9a-f]
}

// The booking note is plain text from the customer, never markup. The
// professional event is private and created without guests. Do not copy the
// note into public pages, notifications, or existing events with unknown guests.
export function privateBookingNote(event) {
  const note = typeof event?.customerMessage === 'string' ? event.customerMessage.trim() : ''
  if (!note) return { description: event?.description }
  const escapedNote = note.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;')
  return { description: [event?.description || '', '', 'Note de réservation :', escapedNote].join('\n'), visibility: 'private' }
}

// Google Agenda : les réservations visio MediumIA sont vert basilic (event color 10).
function isVisioBookingEvent(event) {
  return /\bvisio\b/i.test(String(event?.title || ''))
}

// Alias exporté pour les helpers hors-fichier qui ont besoin du même accès.
export { getActiveCalendarAccess as getActiveCalendarAccessForSync }

async function getActiveCalendarAccess(supabase, practitionerId) {
  const { data: conn, error } = await supabase
    .from('booking_calendar_connections')
    .select('access_token_enc, refresh_token_enc, token_expiry, google_calendar_id')
    .eq('practitioner_id', practitionerId)
    .eq('is_active', true)
    .single()

  if (error && error.code !== 'PGRST116') return { status: 'failed', reason: 'connection_lookup_error' }
  if (!conn) return { status: 'not_connected' }
  if (!conn.google_calendar_id || conn.google_calendar_id === 'primary') {
    return { status: 'failed', reason: 'missing_calendar_id' }
  }

  try {
    let accessToken
    if (Date.now() > new Date(conn.token_expiry).getTime() - 60_000) {
      const refreshed = await refreshGoogleToken(conn.refresh_token_enc)
      accessToken = refreshed.access_token
      await supabase.from('booking_calendar_connections').update({
        access_token_enc: encrypt(accessToken),
        token_expiry:     refreshed.expires_at,
        updated_at:       new Date().toISOString(),
      }).eq('practitioner_id', practitionerId)
    } else {
      accessToken = decrypt(conn.access_token_enc)
    }
    return { status: 'ready', accessToken, calendarId: conn.google_calendar_id }
  } catch {
    console.error(`[googleCalendarEvents] Erreur token pour praticien ${practitionerId}`)
    return { status: 'failed', reason: 'token_error' }
  }
}

async function fetchGoogleEvent({ accessToken, calendarId, googleEventId }) {
  const getRes = await fetch(
    `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(googleEventId)}`,
    { headers: { Authorization: `Bearer ${accessToken}` } },
  )
  if (!getRes.ok) return null
  return getRes.json()
}

// Owner authorization is performed by the calling RDV handler, before OAuth access.
export async function listAgendaGoogleEvents({ supabase, practitionerId, start, end, fetchImpl = fetch }) {
  const access = await getActiveCalendarAccess(supabase, practitionerId)
  if (access.status !== 'ready') return { status: access.status, events: [] }
  const events = []
  let pageToken
  const signal = AbortSignal.timeout(8000)
  try {
    for (let page = 0; page < 20; page++) {
      const url = new URL(`https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(access.calendarId)}/events`)
      url.search = new URLSearchParams({ timeMin: start, timeMax: end, singleEvents: 'true', showDeleted: 'false', maxResults: '250', ...(pageToken ? { pageToken } : {}) })
      const response = await fetchImpl(url.toString(), {
        headers: { Authorization: `Bearer ${access.accessToken}` },
        signal, redirect: 'error',
      })
      if (!response.ok) return { status: 'unavailable', events: [] }
      const body = await response.json()
      if (!Array.isArray(body.items)) return { status: 'unavailable', events: [] }
      events.push(...body.items)
      pageToken = body.nextPageToken
      if (!pageToken) return { status: 'ready', events, calendarId: access.calendarId }
    }
    return { status: 'limit_exceeded', events: [] }
  } catch {
    return { status: 'unavailable', events: [] }
  }
}

export async function moveBookingGoogleEvent({ supabase, practitionerId, googleEventId, previous, target, fetchImpl = fetch }) {
  if (!googleEventId || !previous?.starts_at || !previous?.ends_at || !target?.starts_at || !target?.ends_at) {
    return { status: 'manual_review', reason: 'invalid_sync_snapshot' }
  }
  const access = await getActiveCalendarAccess(supabase, practitionerId)
  if (access.status !== 'ready') return { status: 'manual_review', reason: access.reason || access.status }
  const eventUrl = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(access.calendarId)}/events/${encodeURIComponent(googleEventId)}`
  try {
    const signal = AbortSignal.timeout(8000)
    const currentResponse = await fetchImpl(eventUrl, { headers: { Authorization: `Bearer ${access.accessToken}` }, signal, redirect: 'error' })
    if (currentResponse.status === 404 || currentResponse.status === 410) return { status: 'manual_review', reason: 'google_event_missing' }
    if ([400, 401, 403].includes(currentResponse.status)) return { status: 'manual_review', reason: `google_get_${currentResponse.status}` }
    if (!currentResponse.ok) return { status: 'retry', reason: `google_get_${currentResponse.status}` }
    const current = await currentResponse.json()
    if (current.status === 'cancelled') return { status: 'manual_review', reason: 'google_event_cancelled' }
    if (!current.start?.dateTime || !current.end?.dateTime) return { status: 'retry', reason: 'google_response_incomplete' }
    const startsAt = Date.parse(current.start.dateTime)
    const endsAt = Date.parse(current.end.dateTime)
    const sameInterval = (start, end) => startsAt === Date.parse(start) && endsAt === Date.parse(end)
    if (sameInterval(target.starts_at, target.ends_at)) return { status: 'done', idempotent: true }
    if (!sameInterval(previous.starts_at, previous.ends_at) || !current.etag) {
      return { status: 'manual_review', reason: 'google_event_changed' }
    }
    const patchUrl = new URL(eventUrl)
    patchUrl.searchParams.set('sendUpdates', 'none')
    const response = await fetchImpl(patchUrl.toString(), {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${access.accessToken}`, 'Content-Type': 'application/json', 'If-Match': current.etag },
      body: JSON.stringify({
        start: { dateTime: target.starts_at, timeZone: 'Europe/Paris' },
        end: { dateTime: target.ends_at, timeZone: 'Europe/Paris' },
      }),
      signal, redirect: 'error',
    })
    if (response.ok) return { status: 'done' }
    if ([400, 401, 403, 404, 410, 412].includes(response.status)) return { status: 'manual_review', reason: `google_patch_${response.status}` }
    return { status: 'retry', reason: `google_patch_${response.status}` }
  } catch {
    // An uncertain PATCH is reconciled by a fresh GET on the next attempt.
    return { status: 'retry', reason: 'google_network_uncertain' }
  }
}

// Renomme l'événement Google après un changement de prestation, seulement si
// son titre est encore celui que MediumIA avait écrit (« Prestation — Client »).
// Un titre modifié à la main n'est jamais écrasé. Aucune notification envoyée.
export async function renameBookingGoogleEvent({ supabase, practitionerId, googleEventId, previousTitle, nextTitle, fetchImpl = fetch }) {
  if (!googleEventId || !previousTitle || !nextTitle) return { status: 'skipped' }
  const access = await getActiveCalendarAccess(supabase, practitionerId)
  if (access.status !== 'ready') return { status: 'not_connected' }
  const eventUrl = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(access.calendarId)}/events/${encodeURIComponent(googleEventId)}`
  try {
    const signal = AbortSignal.timeout(8000)
    const currentResponse = await fetchImpl(eventUrl, { headers: { Authorization: `Bearer ${access.accessToken}` }, signal, redirect: 'error' })
    if (!currentResponse.ok) return { status: 'failed' }
    const current = await currentResponse.json()
    const summary = String(current.summary || '')
    if (current.status === 'cancelled' || !summary.startsWith(`${previousTitle} — `) || !current.etag) return { status: 'manual' }
    const patchUrl = new URL(eventUrl)
    patchUrl.searchParams.set('sendUpdates', 'none')
    const response = await fetchImpl(patchUrl.toString(), {
      method: 'PATCH',
      headers: { Authorization: `Bearer ${access.accessToken}`, 'Content-Type': 'application/json', 'If-Match': current.etag },
      body: JSON.stringify({ summary: `${nextTitle}${summary.slice(previousTitle.length)}` }),
      signal, redirect: 'error',
    })
    return { status: response.ok ? 'updated' : 'failed' }
  } catch {
    return { status: 'failed' }
  }
}

/**
 * Visio de Sébastien = WhatsApp ou FaceTime : aucun Google Meet n'est jamais
 * demandé (pas de conferenceData, pas de conferenceDataVersion) et la colonne
 * historique bookings.google_meet_link n'est plus écrite.
 *
 * @param {object}      opts
 * @param {object}      opts.supabase              Client Supabase admin
 * @param {string}      opts.practitionerId         UUID du praticien
 * @param {string}      opts.bookingId              UUID du booking
 * @param {string|null} opts.currentGoogleEventId   bookings.google_event_id actuel
 * @param {object}      opts.event
 * @param {string}      opts.event.title            Résumé de l'événement
 * @param {string}      opts.event.startsAt         ISO 8601
 * @param {string}      opts.event.endsAt           ISO 8601
 * @param {string}      [opts.event.timezone]       IANA (défaut: Europe/Paris)
 * @param {string}      [opts.event.location]       Adresse si présentiel
 * @param {string}      opts.event.description      Corps de l'événement
 *
 * @returns {Promise<{
 *   status: 'synced'|'already_synced'|'not_connected'|'failed',
 *   google_event_id: string|null,
 * }>}
 */
export async function syncBookingToGoogleCalendar({
  supabase,
  practitionerId,
  bookingId,
  currentGoogleEventId,
  event,
}) {
  // 1. Idempotence : déjà synchronisé
  if (currentGoogleEventId) {
    return { status: 'already_synced', google_event_id: currentGoogleEventId }
  }

  // 2. Connexion Google active, avec calendrier explicitement configuré.
  const calendar = await getActiveCalendarAccess(supabase, practitionerId)
  if (calendar.status === 'not_connected') {
    return { status: 'not_connected', google_event_id: null }
  }
  if (calendar.status !== 'ready') {
    return { status: 'failed', google_event_id: null, reason: calendar.reason }
  }

  const googleEventId = toGoogleEventId(bookingId)
  const { accessToken, calendarId } = calendar
  const tz = event.timezone || 'Europe/Paris'

  // 3. Événement agenda simple : jamais de visioconférence Google.
  const eventBody = {
    id:          googleEventId,
    summary:     event.title,
    start:       { dateTime: event.startsAt, timeZone: tz },
    end:         { dateTime: event.endsAt,   timeZone: tz },
    ...privateBookingNote(event),
  }
  if (event.location) eventBody.location = event.location
  if (isVisioBookingEvent(event)) eventBody.colorId = '10'

  // 4. Création via Google Calendar API.
  try {
    const calRes = await fetch(
      `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events`,
      {
        method:  'POST',
        headers: {
          Authorization:  `Bearer ${accessToken}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(eventBody),
      }
    )

    if (calRes.ok) {
      const calData = await calRes.json()
      return linkCreatedEvent({ supabase, practitionerId, bookingId, eventId: calData.id || googleEventId, ownEventId: googleEventId, accessToken, calendarId })
    }

    // 409 : event ID déjà utilisé → récupérer l'événement existant
    if (calRes.status === 409) {
      const existing = await fetchGoogleEvent({ accessToken, calendarId, googleEventId })
      if (existing) {
        return linkCreatedEvent({ supabase, practitionerId, bookingId, eventId: existing.id, ownEventId: googleEventId, accessToken, calendarId })
      }
    }

    // Lire uniquement reason + status — jamais le corps complet ni les tokens
    const errBody = await calRes.json().catch(() => null)
    const reason = errBody?.error?.errors?.[0]?.reason || errBody?.error?.status || 'unknown'
    console.error(`[googleCalendarEvents] Google HTTP ${calRes.status} reason=${reason}`)
    return { status: 'failed', google_event_id: null, reason }
  } catch (err) {
    console.error(`[googleCalendarEvents] Exception réseau pour booking ${bookingId}:`, err?.message)
    return { status: 'failed', google_event_id: null, reason: 'network_error' }
  }
}

// Enregistre l'événement créé sur le rendez-vous SEULEMENT s'il n'en a pas
// encore : si le secrétariat a rattaché un événement existant pendant la
// création, on ne l'écrase jamais. L'événement que nous venons de créer (ID
// déterministe MediumIA) est alors supprimé pour éviter un doublon ; aucun
// autre événement n'est jamais supprimé.
async function linkCreatedEvent({ supabase, practitionerId, bookingId, eventId, ownEventId, accessToken, calendarId }) {
  const linked = await supabase.from('bookings')
    .update({ google_event_id: eventId })
    .eq('id', bookingId)
    .eq('practitioner_id', practitionerId)
    .is('google_event_id', null)
    .select('id')
  if (linked.error) return { status: 'failed', google_event_id: null, reason: 'link_failed' }
  if (Array.isArray(linked.data) && linked.data.length > 0) return { status: 'synced', google_event_id: eventId }
  const current = await supabase.from('bookings').select('google_event_id')
    .eq('id', bookingId).eq('practitioner_id', practitionerId).maybeSingle()
  const currentId = current.data?.google_event_id || null
  if (currentId === eventId) return { status: 'synced', google_event_id: eventId }
  if (!currentId) return { status: 'failed', google_event_id: null, reason: 'booking_not_linkable' }
  if (eventId === ownEventId) {
    try {
      const del = await fetch(
        `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendarId)}/events/${encodeURIComponent(eventId)}`,
        { method: 'DELETE', headers: { Authorization: `Bearer ${accessToken}` } },
      )
      if (!del.ok && del.status !== 404 && del.status !== 410) console.error(`[googleCalendarEvents] Doublon non supprimé pour booking ${bookingId} (HTTP ${del.status})`)
    } catch {
      console.error(`[googleCalendarEvents] Doublon non supprimé pour booking ${bookingId} (réseau)`)
    }
  }
  return { status: 'already_synced', google_event_id: currentId, reason: 'attached_concurrently' }
}

/**
 * Supprime l'événement Google lié à un booking avant de libérer le créneau
 * MediumIA. Les réponses 404/410 sont idempotentes : l'événement est déjà absent.
 */
export async function deleteBookingFromGoogleCalendar({
  supabase,
  practitionerId,
  googleEventId,
  timeoutMs = 8000,
}) {
  if (!googleEventId) return { status: 'not_synced' }

  const calendar = await getActiveCalendarAccess(supabase, practitionerId)
  if (calendar.status !== 'ready') {
    return { status: calendar.status, reason: calendar.reason || null }
  }

  // Délai borné : un Google lent ne doit pas épuiser le temps du cron.
  const controller = typeof AbortController === 'function' ? new AbortController() : null
  const timer = controller ? setTimeout(() => controller.abort(), timeoutMs) : null
  try {
    const calRes = await fetch(
      `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendar.calendarId)}/events/${encodeURIComponent(googleEventId)}`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${calendar.accessToken}` },
        ...(controller ? { signal: controller.signal } : {}),
      },
    )

    if (calRes.ok || calRes.status === 404 || calRes.status === 410) {
      return { status: calRes.ok ? 'deleted' : 'already_deleted' }
    }

    const errBody = await calRes.json().catch(() => null)
    const reason = errBody?.error?.errors?.[0]?.reason || errBody?.error?.status || 'unknown'
    console.error(`[googleCalendarEvents] Suppression Google HTTP ${calRes.status} reason=${reason}`)
    return { status: 'failed', reason }
  } catch (err) {
    console.error(`[googleCalendarEvents] Exception suppression Google:`, err?.name || err?.message)
    return { status: 'failed', reason: err?.name === 'AbortError' ? 'timeout' : 'network_error' }
  } finally {
    if (timer) clearTimeout(timer)
  }
}

/**
 * Remet dans Google Agenda l'événement d'un rendez-vous rétabli (issue #147),
 * ou après une annulation interrompue. Idempotent et sans doublon :
 *   1. l'ancien événement (supprimé = « cancelled » chez Google) est réactivé
 *      par PATCH, avec les horaires et le texte à jour ;
 *   2. s'il n'existe plus (404/410), il est recréé avec un identifiant FIXE
 *      (recreateEventId) : un nouvel essai après une réponse perdue reçoit 409
 *      et réactive ce même événement au lieu d'en créer un second ;
 *   3. aucune visioconférence Google n'est jamais ajoutée.
 * Statuts : restored | created | not_connected | failed (refus net de Google :
 * rien n'a été appliqué) | uncertain (délai dépassé, coupure, erreur 5xx : la
 * modification a pu être appliquée ; à rejouer, jamais à compenser à l'aveugle).
 * Ne lance jamais d'exception.
 */
export async function restoreBookingInGoogleCalendar({
  supabase,
  practitionerId,
  googleEventId,
  recreateEventId = null,
  event,
  fetchImpl = fetch,
  timeoutMs = 8000,
  deadlineAt = null,
}) {
  const calendar = await getActiveCalendarAccess(supabase, practitionerId)
  if (calendar.status === 'not_connected') return { status: 'not_connected', google_event_id: googleEventId || null }
  if (calendar.status !== 'ready') return { status: 'failed', reason: calendar.reason || 'calendar_unavailable' }

  const tz = event.timezone || 'Europe/Paris'
  const body = {
    summary: event.title,
    start: { dateTime: event.startsAt, timeZone: tz },
    end: { dateTime: event.endsAt, timeZone: tz },
    description: event.description,
  }
  if (isVisioBookingEvent(event)) body.colorId = '10'
  const base = `https://www.googleapis.com/calendar/v3/calendars/${encodeURIComponent(calendar.calendarId)}/events`
  const headers = { Authorization: `Bearer ${calendar.accessToken}`, 'Content-Type': 'application/json' }
  // Délai par appel, jamais au-delà de l'échéance globale (cron) : aucun appel
  // n'est lancé une fois l'échéance passée.
  const call = async (url, init) => {
    const left = deadlineAt ? deadlineAt - Date.now() : Infinity
    if (left <= 0) throw Object.assign(new Error('budget_exhausted'), { name: 'AbortError', budget: true })
    const controller = typeof AbortController === 'function' ? new AbortController() : null
    const timer = controller ? setTimeout(() => controller.abort(), Math.min(timeoutMs, left)) : null
    try {
      return await fetchImpl(url, { ...init, ...(controller ? { signal: controller.signal } : {}) })
    } finally {
      if (timer) clearTimeout(timer)
    }
  }
  const verdict = (res, step) => (res.status >= 500 || res.status === 429)
    ? { status: 'uncertain', reason: `${step}_${res.status}` }
    : { status: 'failed', reason: `${step}_${res.status}` }
  const reactivate = async (id) => {
    const res = await call(`${base}/${encodeURIComponent(id)}`, { method: 'PATCH', headers, body: JSON.stringify({ ...body, status: 'confirmed' }) })
    if (res.ok) return { status: 'restored', google_event_id: id }
    if (res.status === 404 || res.status === 410) return { status: 'missing' }
    return verdict(res, 'patch')
  }

  try {
    if (googleEventId) {
      const first = await reactivate(googleEventId)
      if (first.status !== 'missing') return first
    }
    if (!recreateEventId) return { status: 'failed', reason: 'recreate_id_missing' }
    const createRes = await call(base, { method: 'POST', headers, body: JSON.stringify({ id: recreateEventId, ...body }) })
    if (createRes.ok) return { status: 'created', google_event_id: recreateEventId }
    if (createRes.status === 409) {
      // Déjà créé lors d'un essai précédent (réponse perdue) : on le réactive.
      const again = await reactivate(recreateEventId)
      return again.status === 'missing' ? { status: 'failed', reason: 'recreate_conflict' } : (again.status === 'restored' ? { status: 'created', google_event_id: recreateEventId } : again)
    }
    return verdict(createRes, 'create')
  } catch (err) {
    console.error('[googleCalendarEvents] Rétablissement Google incertain:', err?.name || err?.message)
    return { status: 'uncertain', reason: err?.budget ? 'budget_exhausted' : (err?.name === 'AbortError' ? 'timeout' : 'network_error') }
  }
}
