// Autour du jour touché dans le calendrier : les autres jours libres les plus
// proches, avec leurs heures. Lecture seule, même source que le calendrier.

export const NEARBY_DAYS = 3
const WINDOW_DAYS = 28

const localDate = (date) => [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-')
const noon = (key) => new Date(`${key}T12:00:00Z`).getTime()

// Quatre semaines, dont une avant : la même période sert à tous les jours d'une
// même semaine. Jamais avant demain ni après la fin des réservations.
export function nearbyWindow(date, today = new Date(), horizonDays = 42) {
  const at = (offset) => new Date(today.getFullYear(), today.getMonth(), today.getDate() + offset)
  const monday = new Date(date.getFullYear(), date.getMonth(), date.getDate() - ((date.getDay() + 6) % 7) - 7)
  const first = monday > at(1) ? monday : at(1)
  const days = Math.min(WINDOW_DAYS, Math.round((at(horizonDays) - first) / 86_400_000) + 1)
  return days > 0 ? { from: localDate(first), days } : null
}

// Les plus proches d'abord (à égalité, le jour d'après), rendus dans l'ordre du calendrier.
export function nearbyDays(free = [], chosen, wanted = NEARBY_DAYS) {
  const days = new Map()
  for (const { date, time } of free) {
    if (date === chosen) continue
    if (!days.has(date)) days.set(date, [])
    days.get(date).push(time)
  }
  const gap = (key) => Math.abs(noon(key) - noon(chosen))
  return [...days]
    .sort(([a], [b]) => gap(a) - gap(b) || b.localeCompare(a))
    .slice(0, wanted)
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, times]) => ({ date, times: [...times].sort() }))
}

// En cas de doute, une liste vide : le jour choisi reste affiché normalement.
export async function fetchNearbyFree({ practitionerSlug, serviceSlug, from, days, moment = 'any', signal, fetchImpl = fetch }) {
  try {
    const params = new URLSearchParams({ practitioner: practitionerSlug, service_slug: serviceSlug, from, days: String(days), all: '1', ...(moment === 'any' ? {} : { moment }) })
    const response = await fetchImpl(`/api/rdv-availability?${params}`, { signal })
    const body = response.ok ? await response.json() : null
    return body?.mode === 'live' && Array.isArray(body.free) ? body.free : []
  } catch { return [] }
}
