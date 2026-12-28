// Prochaines places affichées sur l'accueil : trois jours, deux heures chacun.
// Lecture seule, même source que le calendrier de réservation.
import { nextSlotRanges } from './rdvNextSlots.js'
import { fetchNearbyFree } from './rdvNearbyDays.js'

// Toutes les séances durent une heure : une place libre pour celle-ci l'est
// pour les autres. L'agenda la revérifie avec la séance vraiment choisie.
export const HOME_SERVICE = 'guidance-de-chemin-de-vie-en-presence'
const HOME_DAYS = 3

// La première et la dernière heure : un choix le matin, un choix plus tard.
export function homePlaces(free = [], wanted = HOME_DAYS) {
  const days = new Map()
  for (const { date, time } of free) days.set(date, [...(days.get(date) || []), time])
  return [...days].sort(([a], [b]) => a.localeCompare(b)).slice(0, wanted).map(([date, times]) => {
    const sorted = [...times].sort()
    return { date, times: [...new Set([sorted[0], sorted.at(-1)])] }
  })
}

export async function fetchHomePlaces({ practitionerSlug, horizonDays = 42, today = new Date(), signal, fetchImpl = fetch }) {
  const free = []
  for (const range of nextSlotRanges(today, horizonDays)) {
    free.push(...await fetchNearbyFree({ practitionerSlug, serviceSlug: HOME_SERVICE, ...range, signal, fetchImpl }))
    if (homePlaces(free).length >= HOME_DAYS) break
  }
  return homePlaces(free)
}

// Lien de l'accueil : #place=<date>,<heure>. La séance reste à choisir.
export const placeHash = ({ date, time }) => `#place=${date},${time}`

export function parsePlace(hash, today = new Date()) {
  const [date, time] = (new URLSearchParams(String(hash || '').replace(/^#/, '')).get('place') || '').split(',')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date || '') || !/^([01]\d|2[0-3]):[0-5]\d$/.test(time || '')) return null
  const day = new Date(`${date}T12:00:00Z`)
  if (Number.isNaN(day.getTime()) || day.toISOString().slice(0, 10) !== date || day < today) return null
  return { date, time }
}
