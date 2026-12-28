// Données fictives de la page « Aujourd'hui » pour l'aperçu sans connexion
// (/rdv?pilotage_demo=1, préversions uniquement). Aucune donnée réelle.

function isoAt(dayOffset, hh, mm = 0) {
  const d = new Date()
  d.setDate(d.getDate() + dayOffset)
  const day = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(d)
  // Heure de Paris approximée (aperçu seulement).
  return new Date(`${day}T${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:00+01:00`).toISOString()
}

// Places fictives : la semaine en cours pleine, puis de plus en plus de place.
function demoPlaces(today) {
  const days = {}
  const free = []
  for (let i = 1; i <= 27; i += 1) {
    const d = new Date(`${today}T12:00:00Z`)
    d.setUTCDate(d.getUTCDate() + i)
    const date = d.toISOString().slice(0, 10)
    const times = i < 8 || [0, 6].includes(d.getUTCDay()) ? [] : ['08:00', '09:30', '13:30', '15:00'].slice(0, 1 + (i % 4))
    days[date] = times.length > 0
    free.push(...times.map((time) => ({ date, time })))
  }
  return { days, free }
}

export function makeSecretariatDemo() {
  const today = new Intl.DateTimeFormat('en-CA', { timeZone: 'Europe/Paris' }).format(new Date())
  const days = Array.from({ length: 7 }, (_, i) => {
    const d = new Date(`${today}T12:00:00Z`)
    d.setUTCDate(d.getUTCDate() + i)
    return d.toISOString().slice(0, 10)
  })
  const counts = [4, 2, 0, 0, 5, 3, 1]
  return {
    today,
    generated_at: new Date().toISOString(),
    summary: { today_count: 4, next_at: isoAt(0, 14), todo_count: 4 },
    today_bookings: [
      { id: 'd1', starts_at: isoAt(0, 9), ends_at: isoAt(0, 10), name: 'Claire M.', phone: '+33600000001', service_title: 'Guidance', duration_min: 60, modality: 'in-person', total_cents: 8000, paid_cents: 8000, remaining_cents: 0, session_outcome: 'completed', past: true, started: true },
      { id: 'd2', starts_at: isoAt(0, 14), ends_at: isoAt(0, 15), name: 'Nadia L.', phone: '+33600000002', service_title: 'Guidance', duration_min: 60, modality: 'in-person', total_cents: 8000, paid_cents: 2000, remaining_cents: 6000, session_outcome: 'pending', past: false },
      { id: 'd3', starts_at: isoAt(0, 15, 30), ends_at: isoAt(0, 16, 30), name: 'Thomas R.', phone: '+33600000003', service_title: 'Guidance', duration_min: 60, modality: 'video', video_channel: 'whatsapp', total_cents: 8000, paid_cents: 8000, remaining_cents: 0, session_outcome: 'pending', past: false },
      { id: 'd4', starts_at: isoAt(0, 17), ends_at: isoAt(0, 17, 30), name: 'Julie B.', phone: '+33600000004', service_title: 'Guidance courte', duration_min: 30, modality: 'phone', total_cents: 5000, paid_cents: 2000, remaining_cents: 3000, session_outcome: 'pending', past: false },
    ],
    to_confirm: [
      { id: 'c1', starts_at: isoAt(-2, 13, 30), ends_at: isoAt(-2, 14, 30), name: 'Hélène P.', service_title: 'Guidance' },
      { id: 'c2', starts_at: isoAt(-1, 9, 30), ends_at: isoAt(-1, 10, 30), name: 'Karim S.', service_title: 'Guidance' },
      { id: 'c3', starts_at: isoAt(-1, 11), ends_at: isoAt(-1, 12), name: 'Lucie T.', service_title: 'Libération' },
    ],
    todo: [
      { kind: 'request_unbooked', id: 'q4', at: isoAt(0, 8, 12), title: 'Pense avoir rendez-vous : Laura V.', detail: 'Aucune réservation à son nom sur le site. Regardez l’agenda avant de répondre.', message: 'Bonjour, j’ai pris un rdv avec vous le 13 et je n’ai pas reçu de confirmation.', first_name: 'Laura', phone: '+33600000009' },
      { kind: 'request_followup', id: 'q2', at: isoAt(-5, 10), title: 'Sans nouvelle depuis 5 jours : Inès K.', detail: 'Est-il possible d’avoir un rendez-vous en visio ?', first_name: 'Inès', phone: '+33600000007' },
      { kind: 'request_booked', id: 'q3', at: isoAt(-3, 9), title: 'Message de Paul G.', detail: 'A déjà rendez-vous jeudi 7 janvier à 11:00.', message: 'Bonjour, c’est bien à 11 h jeudi ?', first_name: 'Paul', phone: '+33600000008' },
      { kind: 'request', id: 'q1', first_name: 'Sophie', at: isoAt(-1, 21, 14), title: 'Demande de rendez-vous : Sophie D.', detail: 'Mardi après-midi de préférence', phone: '+33600000005' },
      { kind: 'email_question', title: 'Une guidance par e-mail à rédiger', due_at: isoAt(2, 18) },
      { kind: 'unfinished_payment', at: isoAt(-1, 18, 12), title: 'Paiement non terminé : Marc V.', detail: 'La date choisie approche et rien n’est réservé sur le site. Cette personne croit peut-être avoir rendez-vous : regardez l’agenda, puis appelez.', phone: '+33600000006', starts_at: isoAt(4, 10), attempts: 2 },
      { kind: 'review', title: 'Un avis client à valider' },
    ],
    demo_places: demoPlaces(today),
    week: days.map((day, i) => ({ day, count: counts[i], open: i !== 2 && i !== 3, max: 5, places_left: i === 2 || i === 3 ? null : Math.max(0, 5 - counts[i]), full: counts[i] >= 5 })),
    money: { month: today.slice(0, 7), collected_cents: 124000, refunded_cents: 2000, to_collect_week_cents: 31000, to_collect_today_cents: 9000, to_collect_today_count: 2 },
    online_payments: { paid: 16, left_without_paying: 2, card_declined: 1, technical_errors: 0, last_technical_error_at: null, status: 'ok' },
    site: { viewed_service: 162, chose_slot: 41, booked: 16 },
  }
}
