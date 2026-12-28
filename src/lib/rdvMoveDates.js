// Dates libres proposées à qui veut déplacer son rendez-vous. Lecture seule,
// même source que le calendrier de réservation.
import { nextSlotRanges } from './rdvNextSlots.js'

export const DAYS_SHOWN = 4

export const localKey = (date) => [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-')
export const dayAfter = (today, offset) => localKey(new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset))

// De la date demandée à la fin de la période, un appel par mois environ.
export function moveRanges(today, horizonDays, from) {
  const first = Math.max(1, Math.round((new Date(`${from}T12:00:00Z`) - new Date(`${localKey(today)}T12:00:00Z`)) / 86_400_000))
  return nextSlotRanges(today, horizonDays, first)
}

export function groupByDay(free = []) {
  const days = new Map()
  for (const { date, time } of free) days.set(date, [...(days.get(date) || []), time])
  return [...days].sort(([a], [b]) => a.localeCompare(b)).map(([date, times]) => ({ date, times: [...new Set(times)].sort() }))
}

// null : l'agenda n'a pas répondu. On ne dit jamais « aucune place » à tort.
export async function fetchFreeDays({ practitionerSlug, serviceSlug, range, moment = 'any', signal, fetchImpl = fetch }) {
  try {
    const params = new URLSearchParams({ practitioner: practitionerSlug, service_slug: serviceSlug, from: range.from, days: String(range.days), all: '1', ...(moment === 'any' ? {} : { moment }) })
    const response = await fetchImpl(`/api/rdv-availability?${params}`, { signal })
    const body = response.ok ? await response.json() : null
    return body?.mode === 'live' && Array.isArray(body.free) ? groupByDay(body.free) : null
  } catch { return null }
}

// Période après période, jusqu'à avoir de quoi remplir l'écran.
export async function loadFreeDays({ ranges, start, signal, ...query }) {
  let { days, next } = start
  while (days.length < start.shown && next < ranges.length) {
    const found = await fetchFreeDays({ ...query, range: ranges[next], signal })
    if (!found) return { days, next, status: 'error' }
    days = [...days, ...found]
    next += 1
  }
  return { days, next, status: 'ready' }
}
