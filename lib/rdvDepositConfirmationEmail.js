import { titreSansTiret } from './sansTiretsLongs.js'
import { RDV_TERMS_URL } from './rdvCancellationTerms.js'
import { escapeHtml } from './transactionalEmail.js'
import { VISIO_PENDING_NOTE, visioContactNote } from './visioChannel.js'
import { accountSpaceEmailBlock } from './rdvContactMode.js'
import { cabinetAddressEmailHtml, cabinetAddressEmailText, isCabinetAppointment } from './cabinetAddress.js'

function formatDate(startsAt, timezone = 'Europe/Paris') {
  const value = new Date(startsAt)
  const date = new Intl.DateTimeFormat('fr-FR', {
    weekday: 'long', day: 'numeric', month: 'long', year: 'numeric', timeZone: timezone,
  }).format(value)
  const time = new Intl.DateTimeFormat('fr-FR', {
    hour: '2-digit', minute: '2-digit', timeZone: timezone,
  }).format(value)
  return { date: date.charAt(0).toUpperCase() + date.slice(1), time }
}

function money(cents) {
  return `${(cents / 100).toFixed(2).replace('.', ',')} €`
}

export function buildRdvDepositConfirmation({
  firstName,
  serviceTitle,
  startsAt,
  timezone = 'Europe/Paris',
  servicePriceCents,
  depositCents,
  cancelUrl,
  // « Visio — … » (WhatsApp, FaceTime ou canal à confirmer) ; jamais de lien Meet.
  visio = null,
  balanceReminderEnabled = false,
  // Numéro donné à la réservation et adresse de l'espace client (facultatifs).
  phone = null,
  accountUrl = null,
  // Slug du praticien et modalité : utilisés pour décider d'afficher
  // l'adresse du cabinet (consultation en présence chez Sébastien).
  practitionerSlug = null,
  modality = null,
}) {
  const showCabinet = isCabinetAppointment({ practitionerSlug, modality })
  const contactNote = visioContactNote(visio, phone)
  const account = accountSpaceEmailBlock(accountUrl)
  const when = formatDate(startsAt, timezone)
  const paidInFull = depositCents >= servicePriceCents
  // Séance en présence enregistrée sans acompte : tout est réglé sur place.
  const onSite = Number(depositCents) === 0 && servicePriceCents > 0
  const balanceCents = Math.max(0, servicePriceCents - depositCents)
  const subject = 'MediumIA : votre rendez-vous est confirmé'
  const paymentIntro = onSite ? 'Votre rendez-vous est bien enregistré. Vous n’avez rien à payer maintenant : le règlement se fait le jour même, par carte bancaire, espèces ou chèque.' : paidInFull
    ? 'Votre prestation a bien été réglée intégralement. Votre créneau est maintenant confirmé.'
    : 'Vos arrhes de réservation ont bien été réglées. Votre créneau est maintenant confirmé.'
  const paymentLabel = paidInFull ? 'Réglé intégralement' : 'Arrhes réglées'
  const cancellationNote = onSite ? 'À moins de 48 heures, l’annulation en ligne n’est plus possible : prévenez Sébastien au plus vite en répondant à cet e-mail.' : paidInFull
    ? 'À moins de 48 heures, l’annulation automatique est bloquée. Le traitement d’un paiement intégral dépend des conditions de réservation acceptées et des droits légaux applicables.'
    : 'À moins de 48 heures, l’annulation automatique est bloquée. Le traitement des arrhes dépend des conditions de réservation acceptées et des droits légaux applicables.'
  const balanceReminderHtml = !paidInFull && balanceReminderEnabled && balanceCents > 0
    ? `<div style="margin:18px 0;padding:15px 17px;border:1px solid #DEC77F;background:#FFF9E9;border-radius:10px;font-size:13px;line-height:1.65;color:#4A3F6B;"><strong>Solde à régler avant la séance :</strong> ${money(balanceCents)}.<br>MediumIA vous enverra un rappel avec un lien de paiement sécurisé environ 72 heures avant le rendez-vous. Le lien de paiement reste normalement utilisable jusqu’à 12 heures avant la séance. Si vous avez déjà effectué un virement, ne payez pas une deuxième fois : signalez-le à Sébastien afin qu’il soit rapproché.</div>`
    : ''
  const balanceReminderText = !paidInFull && balanceReminderEnabled && balanceCents > 0
    ? `MediumIA vous enverra un rappel avec un lien de paiement sécurisé environ 72 heures avant le rendez-vous. Le lien de paiement reste normalement utilisable jusqu’à 12 heures avant la séance. Si vous avez déjà effectué un virement, ne payez pas une deuxième fois : signalez-le à Sébastien afin qu’il soit rapproché.`
    : null

  const html = `<!doctype html><html lang="fr"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>${subject}</title></head>
<body style="margin:0;background:#FAFAF7;font-family:Georgia,serif;color:#1A1535;">
<div style="max-width:580px;margin:0 auto;padding:40px 24px;">
  <p style="font-size:20px;font-weight:700;letter-spacing:.12em;color:#C9A84C;margin:0 0 26px;">✦ MEDIUMIA</p>
  <h1 style="font-size:24px;margin:0 0 18px;">Votre rendez-vous est confirmé</h1>
  <p style="font-size:15px;line-height:1.7;">Bonjour ${escapeHtml(firstName)},</p>
  <p style="font-size:15px;line-height:1.7;">${escapeHtml(paymentIntro)}</p>
  <div style="background:#F0EDE8;border-radius:12px;padding:20px 24px;margin:22px 0;">
    <p style="margin:0 0 10px;font-size:15px;font-weight:bold;">${escapeHtml(titreSansTiret(serviceTitle))}</p>
    <p style="margin:4px 0;font-size:14px;color:#4A3F6B;"><strong>Date :</strong> ${escapeHtml(when.date)}</p>
    <p style="margin:4px 0;font-size:14px;color:#4A3F6B;"><strong>Heure :</strong> ${escapeHtml(when.time)}</p>
    ${visio ? `<p style="margin:4px 0;font-size:14px;color:#4A3F6B;"><strong>Modalité :</strong> ${escapeHtml(titreSansTiret(visio))}</p>` : ''}
    <p style="margin:14px 0 4px;font-size:14px;color:#4A3F6B;"><strong>Prix total :</strong> ${money(servicePriceCents)}</p>
    ${onSite ? '' : `<p style="margin:4px 0;font-size:14px;color:#4A3F6B;"><strong>${paymentLabel} :</strong> ${money(depositCents)}</p>`}
    <p style="margin:4px 0;font-size:14px;color:#4A3F6B;"><strong>${onSite ? 'À régler le jour même' : 'Solde restant'} :</strong> ${money(balanceCents)}</p>
  </div>
  ${balanceReminderHtml}
  ${showCabinet ? cabinetAddressEmailHtml() : ''}
  ${visio && visio.endsWith('canal à confirmer') ? `<p style="font-size:14px;line-height:1.7;color:#4A3F6B;">${escapeHtml(VISIO_PENDING_NOTE)}</p>` : ''}
  ${contactNote ? `<p style="font-size:14px;line-height:1.7;color:#4A3F6B;">${escapeHtml(contactNote)}</p>` : ''}
  ${account.html}
  <p style="font-size:14px;line-height:1.7;color:#4A3F6B;">Un empêchement ? Vous pouvez changer la date ou annuler vous-même jusqu’à 48 heures avant le rendez-vous.</p>
  <p style="margin:20px 0 12px;"><a href="${escapeHtml(cancelUrl)}" style="display:inline-block;border:1px solid #C9A84C;color:#1A1535;text-decoration:none;padding:12px 18px;border-radius:9px;font-weight:bold;">Changer la date ou annuler</a></p>
  <p style="font-size:13px;line-height:1.6;"><a href="${RDV_TERMS_URL}" style="color:#9A6D17;">Lire les conditions de réservation et d’annulation</a></p>
  <p style="font-size:12px;line-height:1.6;color:#756B89;">${escapeHtml(cancellationNote)}</p>
  <p style="font-size:15px;line-height:1.7;margin-top:30px;">À bientôt,<br><strong>Sébastien</strong><br>MediumIA</p>
</div></body></html>`

  const text = [
    `Bonjour ${firstName},`, '',
    'Votre rendez-vous est confirmé.',
    paymentIntro, '',
    `Prestation : ${titreSansTiret(serviceTitle)}`,
    `Date : ${when.date}`,
    `Heure : ${when.time}`,
    ...(visio ? [`Modalité : ${titreSansTiret(visio)}`] : []),
    `Prix total : ${money(servicePriceCents)}`,
    ...(onSite ? [] : [`${paymentLabel} : ${money(depositCents)}`]),
    `${onSite ? 'À régler le jour même' : 'Solde restant'} : ${money(balanceCents)}`, '',
    ...(balanceReminderText ? [balanceReminderText, ''] : []),
    ...(showCabinet ? [cabinetAddressEmailText(), ''] : []),
    ...(visio && visio.endsWith('canal à confirmer') ? [VISIO_PENDING_NOTE, ''] : []),
    ...(contactNote ? [contactNote, ''] : []),
    ...account.text,
    'Un empêchement ? Vous pouvez changer la date ou annuler vous-même jusqu’à 48 heures avant le rendez-vous :',
    cancelUrl, '',
    cancellationNote, 'Conditions de réservation et d’annulation : '+RDV_TERMS_URL, '',
    'À bientôt,', 'Sébastien', 'MediumIA',
  ].join('\n')

  return { subject, html, text }
}
