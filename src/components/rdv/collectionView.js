// Textes et calculs de l'écran « Rendez-vous à encaisser » (sans React, testés seuls).
export const money = cents => new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(Number(cents || 0) / 100)
export const dateTime = value => value ? new Date(value).toLocaleString('fr-FR', { timeZone: 'Europe/Paris', weekday: 'short', day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'Date inconnue'
export const day = value => value ? new Date(value).toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris', day: 'numeric', month: 'long', year: 'numeric' }) : ''
export const METHOD_LABELS = { cash: 'espèces', check: 'chèque', card: 'carte', transfer: 'virement', paypal: 'PayPal', gift_card: 'carte cadeau', other: 'autre' }
export const ORIGIN_LABELS = { mediumia: 'MediumIA', google: 'Google Agenda', reservio: 'Reservio', manual: 'Secrétariat' }

export const TABS = [
  { id: 'due', icon: '🔴', label: 'À encaisser' },
  { id: 'partial', icon: '🟠', label: 'Partiellement réglés' },
  { id: 'verify', icon: '⚠️', label: 'À vérifier' },
  { id: 'history', icon: '🟢', label: 'Réglés' },
]
export const firstTab = counts => TABS.find(tab => counts?.[tab.id] > 0)?.id || 'due'

const DECISION_LABELS = { offered: 'Séance offerte', not_done: 'Séance non effectuée', not_appointment: 'Pas un rendez-vous', settled_elsewhere: 'Déjà comptabilisé ailleurs' }
export const IGNORED_LABELS = { cancelled: 'annulé', provisional: 'virement en attente', unavailable: 'créneau bloqué', all_day: 'journée entière', untitled: 'sans titre', free: 'marqué « libre »', personal: 'personnel', long_block: 'plus de 4 heures' }
export const ACTION_LABELS = { offered: 'Offerte', not_done: 'Non effectuée', settled_elsewhere: 'Déjà comptabilisé ailleurs', not_appointment: 'Pas un rendez-vous' }

export function amountLabel(row) {
  if (row.status === 'closed') return DECISION_LABELS[row.decision] || 'Clos'
  if (row.status === 'settled') return money(row.paid_cents)
  if (row.remaining_cents !== null && row.remaining_cents !== undefined) return row.remaining_cents > 0 ? money(row.remaining_cents) : money(row.paid_cents)
  return 'Montant à préciser'
}

export function noteLines(row) {
  if (row.status === 'closed') return []
  const notes = new Set(row.notes || [])
  const lines = []
  if (notes.has('payment_noted') && row.noted_payment) {
    lines.push(`Noté dans l’agenda : ${row.noted_payment.parts.map(part => `${money(part.cents)} ${METHOD_LABELS[part.method]}`).join(' + ')}. Absent du registre.`)
  }
  if (row.possible_entries?.length) lines.push('Un règlement déjà saisi pourrait correspondre :')
  if (notes.has('refunded')) lines.push('Un règlement a été remboursé : vérifie s’il reste quelque chose à encaisser.')
  if (notes.has('stated_price_higher')) lines.push('Le tarif écrit dans l’agenda est plus élevé que le règlement enregistré.')
  if (notes.has('cheque_bounced')) lines.push('Chèque impayé : la recette est enregistrée, mais l’argent n’est pas arrivé. À régulariser dans le suivi des chèques.')
  if (notes.has('online_payment_running')) lines.push('Paiement PayPal en cours de vérification : n’encaisse pas une deuxième fois.')
  if (notes.has('same_slot_booking')) lines.push('Un rendez-vous MediumIA existe à la même heure : vérifie que ce n’est pas le même.')
  if (notes.has('event_missing')) lines.push('L’événement a disparu de Google Agenda, mais un solde restait dû.')
  if (notes.has('before_ledger')) lines.push('Avant l’ouverture du registre : l’absence de règlement ne prouve rien.')
  if (notes.has('unclear_event') && !lines.length) lines.push('Rendez-vous client ou événement personnel ? À toi de dire.')
  if (notes.has('price_unknown') && row.usual_cents) lines.push(`Tarif habituel : ${money(row.usual_cents)}, à confirmer.`)
  return lines
}

export function paymentLines(row) {
  return (row.payments || []).map(payment => {
    const base = `${money(payment.gross_cents)} ${METHOD_LABELS[payment.payment_method] || ''} · ${day(payment.occurred_at)}`
    if (payment.payment_method !== 'check') return base
    const cheque = payment.cheque
    if (!cheque) return `${base} · chèque reçu, remise non suivie`
    if (cheque.status === 'deposited') return `${base} · remis en banque le ${day(cheque.deposited_on)}`
    if (cheque.status === 'bounced') return `${base} · impayé`
    return `${base} · chèque reçu, à remettre en banque${cheque.deposit_planned_on ? ` le ${day(cheque.deposit_planned_on)}` : ''}`
  })
}

const euros = cents => cents === null || cents === undefined ? '' : (cents / 100).toFixed(2).replace('.', ',')
export const toCents = value => {
  const text = String(value ?? '').trim().replace(/\s|€/g, '').replace(',', '.')
  if (!/^\d{1,6}(\.\d{1,2})?$/.test(text)) return null
  return Math.round(Number(text) * 100)
}

// Valeurs de départ. Un tarif habituel n'est jamais rempli d'office : il est proposé.
export function initialForm(row) {
  const noted = row.paid_cents === 0 ? row.noted_payment : null
  const total = row.total_cents ?? noted?.total_cents ?? null
  const first = noted?.parts?.[0]
  return {
    customer_name: row.customer_name || '', service_id: row.service_id || '',
    total: euros(total), travel: row.travel_cents ? euros(row.travel_cents) : '',
    amount: first ? euros(first.cents) : total !== null ? euros(Math.max(0, total - row.paid_cents)) : '',
    method: first?.method && first.method !== 'other' ? first.method : 'cash',
  }
}

export function checkForm(form, row) {
  const total = toCents(form.total)
  const travel = form.travel ? toCents(form.travel) : 0
  const amount = toCents(form.amount)
  if (row.event_id && !form.service_id) return { error: 'Choisis la prestation : elle fixe la TVA.' }
  if (!total) return { error: 'Indique le tarif total convenu, déplacement compris.' }
  if (travel === null || travel > total) return { error: 'Les frais de déplacement ne peuvent pas dépasser le tarif total.' }
  if (total < row.paid_cents) return { error: `Le tarif total est inférieur à ce qui est déjà encaissé (${money(row.paid_cents)}).` }
  if (!amount) return { error: 'Indique le montant reçu.' }
  const remaining = total - row.paid_cents
  if (amount > remaining) return { error: `Le montant dépasse le reste à payer (${money(remaining)}).` }
  return { total, travel, amount, remaining, left: remaining - amount }
}

export const ERROR_LABELS = {
  preview_manual_write_disabled: 'Cette version de test ne peut pas écrire dans la vraie comptabilité.',
  booking_deja_regle: 'Ce rendez-vous est déjà entièrement réglé.',
  booking_non_confirmed: 'Ce rendez-vous n’est plus confirmé.',
  solde_modifie: 'Un autre encaissement vient d’être enregistré sur ce rendez-vous. Vérifie le nouveau solde.',
  montant_superieur_au_solde: 'Le montant dépasse le reste à payer.',
  total_inferieur_au_regle: 'Le tarif total est inférieur à ce qui est déjà encaissé.',
  dossier_clos: 'Ce rendez-vous est clos. Rouvre-le depuis « Réglés » avant d’encaisser.',
  evenement_deja_lie: 'Cet événement est maintenant rattaché à un rendez-vous MediumIA. Actualise la liste.',
  virement_en_attente: 'Un virement est en attente pour ce créneau : valide-le dans « Rendez-vous ».',
  paiement_en_ligne_en_cours: 'Un paiement en ligne est en cours : n’encaisse pas une deuxième fois.',
  tarif_modifiable_apres_seance: 'Le tarif d’un rendez-vous à venir se change depuis l’agenda.',
  seance_deja_confirmee: 'Cette séance a été confirmée comme effectuée.',
  deja_un_reglement: 'Un règlement existe déjà : ce n’est pas un événement personnel.',
  ecriture_deja_rapprochee: 'Ce règlement est déjà rattaché à un autre rendez-vous.',
  idempotency_conflict: 'Cet encaissement a déjà été envoyé avec un autre montant. Actualise la liste.',
  migration_pending: 'La mise à jour de la base n’est pas encore installée.',
}
export const errorLabel = code => ERROR_LABELS[code] || 'Enregistrement impossible pour le moment. Réessaie : rien ne sera compté deux fois.'

// Même saisie = même identifiant : une reprise réseau rejoue, elle n'ajoute rien.
export function stableRequestId(ref, signature, create = () => crypto.randomUUID()) {
  if (ref.current?.signature !== signature) ref.current = { signature, id: create() }
  return ref.current.id
}

export function filterRows(rows, search) {
  const fold = text => String(text || '').normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase()
  const needle = fold(search).trim()
  return needle ? rows.filter(row => fold(`${row.customer_name} ${row.title} ${row.service_title}`).includes(needle)) : rows
}
