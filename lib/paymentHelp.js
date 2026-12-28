/* global process */
// Règlement qui n'est pas passé : un e-mail avec le RIB, une seule fois, et seulement
// si PayPal confirme que rien n'a été encaissé et que la personne n'a pas payé depuis.
import { getSupabaseAdmin, isSupabaseConfigured } from './supabaseAdmin.js'
import { emailQuestionEnv, paypalAccessToken, paypalRequest } from './emailQuestions.js'
import { bankDetails } from './rdvBankBooking.js'
import { productionOwnerEmail } from './mediumiaOwnerEmail.js'
import { titreSansTiret } from './sansTiretsLongs.js'
import { sendEmail, escapeHtml } from './transactionalEmail.js'

const SITE = 'https://mediumia.fr'
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-5][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i
const money = (cents) => `${(cents / 100).toFixed(2).replace('.', ',')} €`
const spaced = (iban) => iban.replace(/(.{4})/g, '$1 ').trim()
const when = (iso) => new Intl.DateTimeFormat('fr-FR', { dateStyle: 'full', timeStyle: 'short', timeZone: 'Europe/Paris' }).format(new Date(iso))

const RETRY = { rdv: '/rdv/sebastien-seguin', question: '/question', gift: '/cartes-cadeaux', chronosphere: '/chronosphere', formation: '/formation', parcours: '/formation/parcours', oracle: '/oracle' }
const BEFORE = {
  rdv: 'Votre créneau n’est pas réservé pour le moment. Avant de faire le virement, répondez à cet e-mail : nous vérifions avec vous que l’horaire est encore libre.',
  oracle: 'Avant de faire le virement, répondez à cet e-mail avec votre adresse de livraison et votre numéro de téléphone.',
}
const AFTER = {
  rdv: 'Votre rendez-vous est confirmé par e-mail dès réception du virement.',
  question: 'Vos questions sont conservées. Sébastien vous répond personnellement après réception du virement.',
  gift: 'Votre carte cadeau vous est envoyée après réception du virement.',
  chronosphere: 'Votre ChronoSphère est ouverte après réception du virement.',
  formation: 'Votre accès est ouvert après réception du virement.',
  parcours: 'La suite de votre parcours est ouverte après réception du virement.',
  oracle: 'Votre coffret est préparé après réception du virement.',
}

// Un bouton qui enregistre le rendez-vous sans rien ressaisir, tant que le virement a le temps d'arriver.
export const keepLink = (row, now = Date.now()) => (row.source === 'rdv' && row.id && Date.parse(row.starts_at) > now + 25 * 3_600_000
  ? `${SITE}${RETRY.rdv}#garder=${row.id}` : null)
const KEEP_BUTTON = 'Enregistrer mon rendez-vous'
// Séance en présence : pas de virement, le règlement se fait le jour même.
const atCabinet = (row) => row.source === 'rdv' && /en[ -]pr[ée]sence/i.test(`${row.label} ${row.service_slug || ''}`)
const button = (link, label) => `<p style="margin:26px 0"><a href="${escapeHtml(link)}" style="display:inline-block;padding:14px 26px;background:#d4af5a;color:#1A1535;font-weight:bold;text-decoration:none;border-radius:12px">${escapeHtml(label)}</a></p>`

export function buildPaymentHelpEmail(row, bank) {
  const keep = keepLink(row)
  if (atCabinet(row)) return buildOnSiteEmail(row, keep)
  const before = keep ? 'Votre rendez-vous n’est pas encore enregistré. Enregistrez-le d’abord en un clic, sans rien payer maintenant. Le virement peut suivre, avant la séance.' : BEFORE[row.source]
  const label = titreSansTiret(row.label)
  const hello = row.first_name ? `Bonjour ${row.first_name},` : 'Bonjour,'
  const about = `${label}${row.starts_at ? `, ${when(row.starts_at)}` : ''}`
  const intro = 'Votre règlement n’est pas passé et rien n’a été débité. Cela arrive souvent avec la sécurité des banques. Vous pouvez régler par virement si vous le souhaitez.'
  const details = [
    ['Commande', about], ['Montant', money(row.amount_cents)], ['Titulaire', bank.holder], ['IBAN', spaced(bank.iban)],
    ...(bank.bic ? [['BIC', bank.bic]] : []), ['Motif à indiquer', row.reference],
  ]
  const already = 'Vous avez réglé entre-temps, ou vous avez changé d’avis ? Ne tenez pas compte de ce message et ne payez pas une seconde fois.'
  const retry = `${SITE}${RETRY[row.source]}`
  return {
    subject: 'Votre règlement MediumIA n’est pas passé : le RIB pour régler par virement',
    text: [hello, intro, ...(before ? [before] : []), ...(keep ? [`${KEEP_BUTTON} : ${keep}`] : []), details.map(([k, v]) => `${k} : ${v}`).join('\n'), AFTER[row.source],
      `Vous préférez réessayer par carte ou PayPal : ${retry}`, already, 'Une question ? Répondez simplement à cet e-mail.', 'Sébastien · MediumIA'].join('\n\n'),
    html: '<!doctype html><html lang="fr"><meta charset="utf-8"><body style="font-family:Georgia,serif;color:#1A1535;max-width:620px;margin:auto;padding:24px;line-height:1.55">'
      + `<p>${escapeHtml(hello)}</p><p>${escapeHtml(intro)}</p>`
      + (before ? `<p><strong>${escapeHtml(before)}</strong></p>` : '')
      + (keep ? button(keep, KEEP_BUTTON) : '')
      + `<div style="padding:16px 18px;background:#fffdf8;border:1px solid #e1d2aa;border-radius:12px">${details.map(([k, v]) => `<p style="margin:6px 0">${escapeHtml(k)} : <strong>${escapeHtml(v)}</strong></p>`).join('')}</div>`
      + `<p>${escapeHtml(AFTER[row.source])}</p>`
      + `<p>Vous préférez réessayer ? <a href="${retry}" style="color:#8a6a1c">Reprendre par carte ou PayPal</a></p>`
      + `<p style="font-size:14px;color:#59516b">${escapeHtml(already)}</p><p>Une question ? Répondez simplement à cet e-mail.</p><p>Sébastien · MediumIA</p></body></html>`,
  }
}

// Règlement refusé pour une séance en présence : aucun RIB, tout se règle sur place.
function buildOnSiteEmail(row, keep) {
  const p = [
    row.first_name ? `Bonjour ${row.first_name},` : 'Bonjour,',
    `Le paiement par PayPal n’a pas fonctionné et rien n’a été débité, mais vous pouvez tout de même valider votre rendez-vous : ${titreSansTiret(row.label)}, ${when(row.starts_at)}.`,
    keep ? 'Enregistrez-le en un clic, sans rien payer maintenant. Le règlement se fera le jour même, par carte bancaire, espèces ou chèque.'
      : 'Votre séance est proche : répondez simplement « je confirme » à cet e-mail, nous vérifions l’horaire avec vous. Le règlement se fera le jour même, par carte bancaire, espèces ou chèque.',
    'Vous avez réservé entre-temps, ou changé d’avis ? Ne tenez pas compte de ce message.',
    'Une question ? Répondez simplement à cet e-mail.',
    'Sébastien · MediumIA',
  ]
  return {
    subject: 'Le paiement n’est pas passé : gardez votre rendez-vous',
    text: [...p.slice(0, 3), ...(keep ? [`${KEEP_BUTTON} : ${keep}`] : []), ...p.slice(3)].join('\n\n'),
    html: '<!doctype html><html lang="fr"><meta charset="utf-8"><body style="font-family:Georgia,serif;color:#1A1535;max-width:620px;margin:auto;padding:24px;line-height:1.55">'
      + p.slice(0, 3).map((t) => `<p>${escapeHtml(t)}</p>`).join('') + (keep ? button(keep, KEEP_BUTTON) : '')
      + `<p style="font-size:14px;color:#59516b">${escapeHtml(p[3])}</p>` + p.slice(4).map((t) => `<p>${escapeHtml(t)}</p>`).join('') + '</body></html>',
  }
}

// Réservation laissée au moment de payer : un rappel, sans RIB. Le lien rouvre la page sur la
// séance et l'horaire choisis, sans aucune donnée personnelle.
export function resumeLink(row) {
  const paris = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Europe/Paris', dateStyle: 'short', timeStyle: 'short' }).format(new Date(row.starts_at))
  return `${SITE}${RETRY.rdv}#reprise=${encodeURIComponent(row.service_slug)},${paris.slice(0, 10)},${paris.slice(11, 16)}`
}

export function buildUnfinishedEmail(row, now = Date.now()) {
  const link = resumeLink(row)
  const keep = keepLink(row, now)
  const byTransfer = Date.parse(row.starts_at) > now + 24 * 3_600_000
  const p = [
    row.first_name ? `Bonjour ${row.first_name},` : 'Bonjour,',
    `Vous avez choisi votre séance : ${titreSansTiret(row.label)}, ${when(row.starts_at)}. La réservation n’est pas allée jusqu’au bout : rien n’a été débité et l’horaire n’est pas gardé.`,
    keep
      ? `Enregistrez votre rendez-vous en un clic, sans rien payer maintenant : ${atCabinet(row) ? 'vous réglerez le jour même, par carte bancaire, espèces ou chèque' : 'un RIB vous sera transmis par e-mail pour faire un virement avant la séance'}. Si l’horaire n’est plus libre, vous verrez les prochaines places.`
      : 'Si votre horaire est encore libre, il sera déjà choisi. Sinon, vous verrez les prochaines places.',
    `${byTransfer && !keep && !atCabinet(row) ? 'PayPal ou la carte ne passe pas ? Au moment de payer, vous pouvez aussi choisir « Virement bancaire ». ' : ''}Un souci ou une question avant de réserver ? Répondez simplement à cet e-mail.`,
    'Vous avez réservé entre-temps, ou changé d’avis ? Ne tenez pas compte de ce message.',
    'Sébastien · MediumIA',
  ]
  return {
    subject: 'Votre rendez-vous n’est pas encore réservé',
    text: [p[0], p[1], ...(keep ? [p[2], `${KEEP_BUTTON} : ${keep}`, `Je préfère régler maintenant, par carte ou PayPal : ${link}`] : [`Reprendre ma réservation : ${link}`, p[2]]), ...p.slice(3)].join('\n\n'),
    html: '<!doctype html><html lang="fr"><meta charset="utf-8"><body style="font-family:Georgia,serif;color:#1A1535;max-width:620px;margin:auto;padding:24px;line-height:1.55">'
      + `<p>${escapeHtml(p[0])}</p><p>${escapeHtml(p[1])}</p>`
      + (keep
        ? `<p>${escapeHtml(p[2])}</p>${button(keep, KEEP_BUTTON)}<p><a href="${escapeHtml(link)}" style="color:#8a6a1c">Je préfère régler maintenant, par carte ou PayPal</a></p>`
        : `${button(link, 'Reprendre ma réservation')}<p>${escapeHtml(p[2])}</p>`)
      + `<p>${escapeHtml(p[3])}</p><p style="font-size:14px;color:#59516b">${escapeHtml(p[4])}</p><p>${escapeHtml(p[5])}</p></body></html>`,
  }
}

// Rendez-vous enregistré sans règlement : un seul rappel, avec le même RIB et le même motif.
export function buildTransferReminder(row, bank) {
  const p = [
    row.first_name ? `Bonjour ${row.first_name},` : 'Bonjour,',
    `Votre rendez-vous approche et il est bien enregistré : ${titreSansTiret(row.label)}, ${when(row.starts_at)}.`,
    'Il reste votre virement à faire avant la séance. Si votre banque le propose, choisissez « virement instantané » : il arrive en général en quelques secondes.',
    'Votre virement est déjà parti ? Ne tenez pas compte de ce message et ne payez pas une seconde fois.',
    'Un empêchement ou une question ? Répondez simplement à cet e-mail.',
    'Sébastien · MediumIA',
  ]
  const details = [['Montant', money(row.amount_cents)], ['Titulaire', bank.holder], ['IBAN', spaced(bank.iban)], ...(bank.bic ? [['BIC', bank.bic]] : []), ['Motif à indiquer', row.reference]]
  return {
    subject: 'Votre rendez-vous approche : il reste votre virement',
    text: [p[0], p[1], p[2], details.map(([k, v]) => `${k} : ${v}`).join('\n'), ...p.slice(3)].join('\n\n'),
    html: '<!doctype html><html lang="fr"><meta charset="utf-8"><body style="font-family:Georgia,serif;color:#1A1535;max-width:620px;margin:auto;padding:24px;line-height:1.55">'
      + p.slice(0, 3).map((t) => `<p>${escapeHtml(t)}</p>`).join('')
      + `<div style="padding:16px 18px;background:#fffdf8;border:1px solid #e1d2aa;border-radius:12px">${details.map(([k, v]) => `<p style="margin:6px 0">${escapeHtml(k)} : <strong>${escapeHtml(v)}</strong></p>`).join('')}</div>`
      + p.slice(3).map((t) => `<p>${escapeHtml(t)}</p>`).join('') + '</body></html>',
  }
}

export async function sendTransferReminders(db, { bank, send = sendEmail }) {
  const counts = {}
  const count = (key) => { counts[key] = (counts[key] || 0) + 1 }
  const { data: due, error } = await db.rpc('rdv_transfer_reminder_due')
  // Fonction absente ou illisible : les autres e-mails partent normalement.
  if (error) { console.error('[payment-help] transfer_reminder_unavailable'); return counts }
  for (const row of due || []) {
    const claim = await db.rpc('rdv_transfer_reminder_claim', { p_id: row.id })
    if (claim.error || claim.data !== true) { count('gone'); continue }
    const result = await send({ to: row.email, ...buildTransferReminder(row, bank), idempotencyKey: `rdv-transfer-reminder/${row.id}` }).catch(() => ({ status: 'error', uncertain: true }))
    if (result.status === 'sent') { count('sent'); continue }
    // Envoi incertain : jamais relancé.
    if (!result.uncertain) await db.rpc('rdv_transfer_reminder_release', { p_id: row.id })
    count(result.uncertain ? 'review' : 'pending')
  }
  return counts
}

function buildOwnerEmail(row) {
  if (row.reason === 'unfinished') {
    const lines = [`Un rappel vient d’être envoyé à ${row.first_name || 'une personne'} (${row.email}), qui s’est arrêtée au moment de payer.`,
      `Séance : ${titreSansTiret(row.label)}, ${when(row.starts_at)}`, 'Rien à faire de votre côté. L’horaire reste ouvert à tous, et cette personne peut l’enregistrer en un clic, sans payer tout de suite.']
    return { subject: '[MediumIA] Rappel envoyé : réservation non terminée', text: lines.join('\n'), html: lines.map((l) => `<p>${escapeHtml(l)}</p>`).join('') }
  }
  if (atCabinet(row)) {
    const lines = [`Le paiement de ${row.first_name || 'une personne'} (${row.email}) n’est pas passé. Un e-mail lui propose de garder son rendez-vous et de régler le jour même.`,
      `Séance : ${titreSansTiret(row.label)}, ${when(row.starts_at)}`, keepLink(row) ? 'Rien à faire de votre côté. Si la personne valide, le rendez-vous arrive dans votre agenda.' : 'La séance est dans moins de 25 h : l’e-mail demande de répondre pour confirmer. Surveillez sa réponse.']
    return { subject: '[MediumIA] Paiement non passé : rendez-vous proposé sans acompte', text: lines.join('\n'), html: lines.map((l) => `<p>${escapeHtml(l)}</p>`).join('') }
  }
  const lines = [
    `Le RIB vient d’être envoyé à ${row.first_name || 'une personne'} (${row.email}).`,
    `Commande : ${titreSansTiret(row.label)}${row.starts_at ? `, ${when(row.starts_at)}` : ''}`,
    `Montant : ${money(row.amount_cents)}`, `Motif du virement : ${row.reference}`,
    `Raison : ${row.reason === 'declined' ? 'carte refusée' : 'plusieurs essais sans réussite'}`,
    'Quand le virement est sur votre compte, cliquez sur « Virement reçu » dans votre espace, onglet Règlements : https://mediumia.fr/rdv',
  ]
  return { subject: `[MediumIA] RIB envoyé : ${money(row.amount_cents)}, motif ${row.reference}`, text: lines.join('\n'), html: lines.map((l) => `<p>${escapeHtml(l)}</p>`).join('') }
}

// 'unpaid' seulement si PayPal le confirme ; une commande inconnue de PayPal n'a jamais été payée.
export function orderOutcome({ ok, status, data }) {
  if (status === 404) return 'unpaid'
  if (!ok || !data?.status) return 'unknown'
  const captures = (data.purchase_units || []).flatMap((unit) => unit?.payments?.captures || [])
  if (captures.length && captures.every((c) => ['DECLINED', 'FAILED'].includes(c.status))) return 'unpaid'
  if (captures.length || data.status === 'COMPLETED') return 'paid'
  return ['CREATED', 'SAVED', 'APPROVED', 'PAYER_ACTION_REQUIRED', 'VOIDED'].includes(data.status) ? 'unpaid' : 'unknown'
}

export async function sendPaymentHelp(db, { lookup, bank, send = sendEmail, owner = null }) {
  const counts = {}
  const count = (key) => { counts[key] = (counts[key] || 0) + 1 }
  const { data: due, error } = await db.rpc('payment_help_due')
  if (error) throw new Error('payment_help_unavailable')
  for (const row of due || []) {
    const outcome = orderOutcome(await lookup(row.order_id))
    if (outcome === 'unknown') { count('unknown'); continue }
    if (outcome === 'paid') { await db.rpc('payment_help_finish', { p_id: row.id, p_status: 'paid' }); count('paid'); continue }
    const claim = await db.rpc('payment_help_claim', { p_id: row.id })
    if (claim.error || claim.data !== 'sending') { count(claim.data || 'claim_failed'); continue }
    const result = await send({ to: row.email, ...(row.reason === 'unfinished' ? buildUnfinishedEmail(row) : buildPaymentHelpEmail(row, bank)), idempotencyKey: `payment-help/${row.id}` }).catch(() => ({ status: 'error', uncertain: true }))
    // Envoi incertain : jamais relancé. Refus franc de la messagerie : repris au passage suivant.
    const state = result.status === 'sent' ? 'sent' : result.uncertain ? 'review' : 'pending'
    const saved = await db.rpc('payment_help_finish', { p_id: row.id, p_status: state })
    if (saved.error) console.error('[payment-help] finish_failed')
    count(state)
    if (state === 'sent' && owner) {
      const told = await send({ to: owner, ...buildOwnerEmail(row), idempotencyKey: `payment-help-owner/${row.id}` }).catch(() => ({ status: 'error' }))
      if (told.status !== 'sent') console.error('[payment-help] owner_failed')
    }
  }
  return counts
}

export async function handlePaymentHelp(req, res) {
  if (req.method !== 'POST') return res.status(405).json({ error: 'method_not_allowed' })
  // Jamais d'e-mail depuis un site de test.
  const bank = bankDetails()
  if (process.env.VERCEL_ENV !== 'production' || process.env.MEDIUMIA_ISOLATED_TEST === 'true' || !isSupabaseConfigured() || !bank.holder || !/^FR[0-9A-Z]{25}$/.test(bank.iban)) return res.status(404).json({ error: 'not_found' })
  const tick = String(req.body?.tick || '')
  if (!UUID_RE.test(tick)) return res.status(401).json({ error: 'unauthorized' })
  try {
    const db = getSupabaseAdmin()
    const used = await db.rpc('payment_help_use_tick', { p_id: tick })
    if (used.error || used.data !== true) return res.status(401).json({ error: 'unauthorized' })
    const env = emailQuestionEnv()
    const access = await paypalAccessToken(env)
    const lookup = (orderId) => paypalRequest(env, access, 'GET', `/v2/checkout/orders/${encodeURIComponent(orderId)}`)
    const counts = await sendPaymentHelp(db, { lookup, bank, owner: productionOwnerEmail() })
    return res.status(200).json({ ok: true, counts, reminders: await sendTransferReminders(db, { bank }) })
  } catch (error) {
    console.error('[payment-help] failed:', error?.message || 'unknown')
    return res.status(503).json({ error: 'payment_help_unavailable' })
  }
}
