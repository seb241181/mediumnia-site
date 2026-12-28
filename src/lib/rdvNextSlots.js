// Prochains créneaux libres de la page publique de réservation.

export const WANTED = 3

// Moments de la journée proposés au-dessus des prochaines places.
export const MOMENTS = [['any', 'Tous'], ['morning', 'Matin'], ['afternoon', 'Après-midi'], ['late', 'Dès 16 h']]

// « Vous cherchez plus tôt ? » : quand la semaine qui vient n'offre pas trois places.
export function startsLate(slots, today = new Date()) {
  const third = slots[WANTED - 1]
  return !third || third.date > localDate(new Date(today.getFullYear(), today.getMonth(), today.getDate() + 7))
}

const RANGE_DAYS = 31
// Au plus trois mois parcourus : au-delà, le calendrier prend le relais.
const MAX_REQUESTS = 3

const localDate = (date) => [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-')

// Périodes à interroger : de demain à la fin de l'horizon de réservation,
// comme le calendrier.
export function nextSlotRanges(today, horizonDays = 42, fromDay = 1) {
  const ranges = []
  for (let offset = fromDay; offset <= horizonDays && ranges.length < MAX_REQUESTS; offset += RANGE_DAYS) {
    ranges.push({
      from: localDate(new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset)),
      days: Math.min(RANGE_DAYS, horizonDays - offset + 1),
    })
  }
  return ranges
}

// `wanted` places suffisent pour s'arrêter ; `most` : ce qu'on garde si la période en a plus.
export async function fetchNextSlots({ practitionerSlug, serviceSlug, horizonDays, signal, today = new Date(), fetchImpl = fetch, wanted = WANTED, most = wanted, moment = 'any', fromDay = 1 }) {
  const found = []
  for (const { from, days } of nextSlotRanges(today, horizonDays ?? 42, fromDay)) {
    const params = new URLSearchParams({ practitioner: practitionerSlug, service_slug: serviceSlug, from, days: String(days), next: String(most - found.length), ...(moment === 'any' ? {} : { moment }) })
    const response = await fetchImpl(`/api/rdv-availability?${params}`, { signal })
    if (!response.ok) break
    const body = await response.json()
    if (body?.mode !== 'live' || !Array.isArray(body.next)) break
    found.push(...body.next)
    if (found.length >= wanted) break
  }
  return found.slice(0, most)
}

// Lien du rappel « Reprendre ma réservation » : #reprise=<prestation>,<date>,<heure>
export function parseResume(hash) {
  const [service, date, time] = (new URLSearchParams(String(hash || '').replace(/^#/, '')).get('reprise') || '').split(',')
  if (!/^[a-z0-9-]{1,120}$/.test(service || '') || !/^\d{4}-\d{2}-\d{2}$/.test(date || '') || !/^\d{2}:\d{2}$/.test(time || '')) return null
  return { service, date, time }
}

// Lien « Enregistrer mon rendez-vous » d'un e-mail : #garder=<identifiant>
export function parseKeep(hash) {
  const id = new URLSearchParams(String(hash || '').replace(/^#/, '')).get('garder') || ''
  return /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(id) ? id : null
}

// Lien d'une réponse du secrétariat : #seance=<prestation>
export function parseSession(hash) {
  const service = new URLSearchParams(String(hash || '').replace(/^#/, '')).get('seance') || ''
  return /^[a-z0-9-]{1,120}$/.test(service) ? service : null
}

// null : l'agenda n'a pas répondu, on n'affirme rien.
export async function isSlotFree({ practitionerSlug, serviceSlug, date, time, fetchImpl = fetch }) {
  try {
    const params = new URLSearchParams({ practitioner: practitionerSlug, service_slug: serviceSlug, date })
    const response = await fetchImpl(`/api/rdv-availability?${params}`)
    const body = response.ok ? await response.json() : null
    if (body?.mode !== 'live' || !Array.isArray(body.slots)) return null
    return body.slots.some((slot) => slot.time === time && slot.available === true)
  } catch { return null }
}

export const hourLabel = (time) => time.replace(/^0/, '').replace(':', ' h ')

export function slotLabel({ date, time }) {
  const day = new Intl.DateTimeFormat('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Paris' }).format(new Date(`${date}T12:00:00Z`))
  return { day, hour: hourLabel(time) }
}
