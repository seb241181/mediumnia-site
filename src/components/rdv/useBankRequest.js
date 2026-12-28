import { useEffect, useState } from 'react'

const MESSAGES = {
  bank_too_close: 'Votre séance est dans moins de 24 h : le virement n’est plus possible en ligne.',
  payment_in_progress: 'Votre paiement PayPal est en cours de vérification. Ne payez pas une seconde fois : attendez quelques minutes, puis contactez le secrétariat si besoin.',
  bank_request_rate_limited: 'Trop de tentatives. Réessayez plus tard ou contactez MediumIA.',
  checkout_context_changed: 'Ce formulaire a changé. Revenez au choix du créneau et recommencez.',
}

// Réservation réglée par virement : même demande pour le bouton « Virement bancaire »
// et pour « Enregistrer mon rendez-vous quand même ». Le serveur revalide tout.
export default function useBankRequest({ practitionerSlug, service, dateStr, time, customer, getCheckoutId, paymentChoice, consentsReady, offerToken, onBankPending, onUnavailable }) {
  const [config, setConfig] = useState({ enabled: false, minLeadHours: 24, instantUnderHours: 96 })
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [openedAt] = useState(() => Date.now())
  useEffect(() => {
    let active = true
    fetch('/api/rdv-config?bankBookingAction=config')
      .then(r => (r.ok ? r.json() : { enabled: false }))
      .then(v => { if (active) setConfig(v) })
      .catch(() => {})
    return () => { active = false }
  }, [])
  const startsAt = dateStr && time ? new Date(dateStr + 'T' + time + ':00') : null
  const hoursLeft = startsAt && Number.isFinite(startsAt.getTime()) ? (startsAt.getTime() - openedAt) / 3600000 : 0
  const enoughTime = hoursLeft > (config.minLeadHours || 24)
  const instant = hoursLeft < (config.instantUnderHours || 96)

  // onSite : séance en présence, réglée le jour même.
  async function submit({ onSite = false, afterFailure = false } = {}) {
    if (busy || !consentsReady) return
    setBusy(true); setError('')
    try {
      const response = await fetch('/api/rdv-config?bankBookingAction=create', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          practitioner_slug: practitionerSlug, service_slug: service.slug, date: dateStr, time,
          customer, client_checkout_id: getCheckoutId(),
          payment_choice: paymentChoice, termsAccepted: true, earlyPerformance: true, on_site: onSite === true, after_failure: afterFailure === true,
        }),
      })
      const data = await response.json()
      if (!response.ok || !data.pending) {
        if (data.error === 'slot_unavailable') onUnavailable?.({ code: 'slot_held' })
        else setError(MESSAGES[data.error] || (onSite === true ? 'Le rendez-vous n’a pas pu être enregistré. Réessayez dans un instant ou contactez le secrétariat.' : 'Le virement ne peut pas être préparé actuellement. Contactez le secrétariat avant tout règlement.'))
        return
      }
      onBankPending?.({ ...data, afterFailure })
    } catch { setError('Connexion indisponible. Ne payez pas à nouveau. Contactez le secrétariat.') }
    finally { setBusy(false) }
  }
  return { enabled: config.enabled && !offerToken, startsAt, enoughTime, instant, busy, error, submit }
}
