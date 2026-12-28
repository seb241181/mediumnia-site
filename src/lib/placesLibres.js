// « Places à remplir » : les places libres du site, rangées par semaine, et le
// texte à publier. Rien n'est publié d'ici : l'image et le texte sont remis à
// la personne, qui les partage elle-même.
import { hourLabel } from './rdvNextSlots.js'

const WEEKS_AFTER = 4
const MAX_RANGE = 31
export const MAX_DAYS = 6
const MAX_HOURS = 3

const at = (date) => new Date(`${date}T12:00:00Z`)
const iso = (date) => date.toISOString().slice(0, 10)
const format = (date, options) => new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', ...options }).format(at(date)).replace(/^1 /, '1er ')

export const dayName = (date) => {
  const text = `${format(date, { weekday: 'long' })} ${format(date, { day: 'numeric', month: 'long' })}`
  return text.charAt(0).toUpperCase() + text.slice(1)
}
export const shortDay = (date) => format(date, { day: 'numeric', month: 'short' })
export const longDay = (date) => format(date, { day: 'numeric', month: 'long' })
export const hours = (times) => times.map((time) => hourLabel(time).replace(/ h 00$/, ' h'))

export function monday(date) {
  const day = at(date)
  day.setUTCDate(day.getUTCDate() - ((day.getUTCDay() + 6) % 7))
  return iso(day)
}

// Toutes les semaines ouvertes de la période, même sans place : une semaine
// complète se voit aussi.
export function byWeek(days = {}, free = []) {
  const weeks = new Map()
  for (const date of Object.keys(days).sort()) {
    if (!weeks.has(monday(date))) weeks.set(monday(date), { monday: monday(date), places: 0 })
  }
  for (const slot of free) {
    const week = weeks.get(monday(slot.date))
    if (week) week.places += 1
  }
  return [...weeks.values()]
}

// Trois horaires par jour au plus : le premier, un au milieu, le dernier.
function spread(times) {
  const sorted = [...times].sort()
  return sorted.length <= MAX_HOURS ? sorted : [sorted[0], sorted[Math.ceil((sorted.length - 1) / 2)], sorted.at(-1)]
}

// Jours à montrer : les premiers de la semaine choisie, ou de la période.
// `more` : d'autres horaires existent ce jour-là, on le dit.
export function daysToShow(free = [], week = null) {
  const days = new Map()
  for (const { date, time } of free) {
    if (week && monday(date) !== week) continue
    if (!days.has(date)) days.set(date, [])
    days.get(date).push(time)
  }
  return [...days].slice(0, MAX_DAYS).map(([date, times]) => ({ date, times: spread(times), more: times.length > MAX_HOURS }))
}

// De demain au dimanche de la quatrième semaine suivante : des semaines
// entières, en deux lectures si besoin (31 jours au plus chacune).
export function placesRanges(today = new Date()) {
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(today)
  const cursor = at(day)
  cursor.setUTCDate(cursor.getUTCDate() + 1)
  const last = at(monday(day))
  last.setUTCDate(last.getUTCDate() + WEEKS_AFTER * 7 + 6)
  const ranges = []
  for (let left = Math.round((last - cursor) / 86_400_000) + 1; left > 0; left -= MAX_RANGE) {
    ranges.push({ from: iso(cursor), days: Math.min(left, MAX_RANGE) })
    cursor.setUTCDate(cursor.getUTCDate() + MAX_RANGE)
  }
  return ranges
}

export const placesLink = (practitionerSlug = 'sebastien-seguin') => `https://mediumia.fr/rdv/${practitionerSlug}?src=places`

export const placesTitle = (week) => (week ? `Mes places, semaine du ${longDay(week)}` : 'Mes prochaines places')

export function placesText({ days, week = null, practitionerSlug }) {
  return [
    `${placesTitle(week)} ✨`,
    days.map(({ date, times }) => `• ${dayName(date)} : ${hours(times).join(', ')}`).join('\n'),
    ...(days.some((day) => day.more) ? ['D’autres horaires sont libres sur le site.'] : []),
    'Guidance ou libération, au cabinet ou en visio.',
    `Vous choisissez votre horaire ici :\n${placesLink(practitionerSlug)}`,
  ].join('\n\n')
}

export async function fetchPlaces({ practitionerSlug, signal, today = new Date(), fetchImpl = fetch }) {
  const read = async (url) => {
    const response = await fetchImpl(url, { signal, cache: 'no-store' })
    if (!response.ok) throw new Error('places_unavailable')
    return response.json()
  }
  const config = await read(`/api/rdv-config?practitioner=${encodeURIComponent(practitionerSlug)}`)
  const service = (config?.services || []).find((s) => s.booking_mode === 'instant' && Number(s.reservation_payment_cents) > 0)
  if (!service) throw new Error('places_unavailable')
  const parts = await Promise.all(placesRanges(today).map(({ from, days }) => read(`/api/rdv-availability?${new URLSearchParams({ practitioner: practitionerSlug, service_slug: service.slug, from, days: String(days), all: '1' })}`)))
  // L'agenda n'a pas répondu : on n'affiche jamais « complet » par défaut.
  if (parts.some((part) => part?.mode !== 'live' || !Array.isArray(part.free))) throw new Error('places_unavailable')
  return { days: Object.assign({}, ...parts.map((part) => part.days)), free: parts.flatMap((part) => part.free) }
}
