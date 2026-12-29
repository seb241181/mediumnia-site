// « Rappels de demain » : petit message proposé, relu et envoyé à la main.
import { SIGNATURE, safeFirstName } from './rdvReadyReplies.js'
import { CABINET_ADDRESS } from './cabinetAddress.js'

const paris = (iso, options) => new Intl.DateTimeFormat('fr-FR', { timeZone: 'Europe/Paris', ...options }).format(new Date(iso))
export const reminderDay = (iso) => paris(iso, { weekday: 'long', day: 'numeric', month: 'long' })
export const reminderHour = (iso) => paris(iso, { hour: '2-digit', minute: '2-digit' }).replace(/^0/, '').replace(':', ' h ').replace(/ h 00$/, ' h')

const CHANNELS = { whatsapp: ' sur WhatsApp', facetime: ' sur FaceTime' }

// Le lieu n'est annoncé que s'il est certain.
export function reminderPlace(row, practitionerSlug = 'sebastien-seguin') {
  if (row.modality === 'video') return `en visio${CHANNELS[row.video_channel] || ''}`
  if (row.modality === 'home') return 'à votre domicile'
  if (row.modality === 'in-person') return practitionerSlug === 'sebastien-seguin' ? `au cabinet, ${CABINET_ADDRESS.line1} à ${CABINET_ADDRESS.city.replace(/^\d+ /, '')}` : 'au cabinet'
  return ''
}

export function sessionReminder(row, { tomorrow = true, practitionerSlug } = {}) {
  const name = safeFirstName(row.first_name)
  const day = `${tomorrow ? 'demain, ' : ''}${reminderDay(row.starts_at)}`
  const place = reminderPlace(row, practitionerSlug)
  return `Bonjour${name ? ` ${name}` : ''}, petit rappel de votre rendez-vous avec Sébastien ${day}, à ${reminderHour(row.starts_at)}${place ? `, ${place}` : ''}.\n\nSi vous avez un empêchement, prévenez-moi dès que possible en répondant ici.\n\n${SIGNATURE}`
}
