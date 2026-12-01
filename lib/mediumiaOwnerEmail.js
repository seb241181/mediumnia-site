/* global process */
// La destination propriétaire n'est jamais propagée au bac à sable.
// BOOKING_NOTIFICATION_EMAIL est la référence centrale côté serveur Production.
const EMAIL = /^[^\s@<>]+@[^\s@<>]+\.[^\s@<>]+$/
export function productionOwnerEmail(env = process.env) {
  if (env.VERCEL_ENV !== 'production' || env.MEDIUMIA_ISOLATED_TEST === 'true') return null
  const address = String(env.BOOKING_NOTIFICATION_EMAIL || '').trim()
  return EMAIL.test(address) ? address : null
}
export function ownerNotificationRecipient(configured, env = process.env) {
  return productionOwnerEmail(env) || configured
}
// Ne jamais activer une alerte désactivée simplement en changeant sa destination.
export function existingAlertRecipient(configured, env = process.env) {
  return configured ? ownerNotificationRecipient(configured, env) : configured
}
// Un Reply-To explicite vers un client ou un tiers reste inchangé.
export function mediumiaReplyTo(replyTo, to, env = process.env) {
  const owner = productionOwnerEmail(env)
  if (!owner) return replyTo
  const aliases = ['contact@mediumia.fr', 'accompagnement.medium@gmail.com']
  if (replyTo) return typeof replyTo === 'string' && aliases.includes(replyTo.trim().toLowerCase()) ? owner : replyTo
  const recipients = [].concat(to || []).map(x => String(x).trim().toLowerCase())
  return recipients.includes(owner.toLowerCase()) ? replyTo : owner
}
