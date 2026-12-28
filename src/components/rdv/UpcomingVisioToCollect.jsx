import { useEffect, useMemo, useState } from 'react'
import Fold from './Fold.jsx'
import { alertBox, btn, help } from './gestionUi.js'
import { pendingVisioBookings } from '../../../lib/rdvUnpaidVisio.js'

const money = cents => new Intl.NumberFormat('fr-FR', { style: 'currency', currency: 'EUR' }).format(Number(cents || 0) / 100)

export default function UpcomingVisioToCollect({ practitionerId, session, bookings = [], services = [], requests = [], resendingBookingId, onResend }) {
  const [balances, setBalances] = useState(null)
  const [loadError, setLoadError] = useState(false)
  const [nonce, setNonce] = useState(0)
  const videoBookings = useMemo(() => bookings.filter(b => b.modality === 'video' && b.status === 'confirmed'), [bookings])
  const ids = videoBookings.map(b => b.id).join(',')

  useEffect(() => {
    const refresh = () => setNonce(v => v + 1)
    window.addEventListener('mediumia:finance-saved', refresh)
    window.addEventListener('focus', refresh)
    const whenVisible = () => { if (document.visibilityState === 'visible') refresh() }
    document.addEventListener('visibilitychange', whenVisible)
    return () => {
      window.removeEventListener('mediumia:finance-saved', refresh)
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', whenVisible)
    }
  }, [])

  useEffect(() => {
    if (!ids || !practitionerId || !session?.access_token) {
      setBalances({})
      setLoadError(false)
      return
    }
    let active = true
    setBalances(null)
    setLoadError(false)
    const bookingIds = ids.split(',')
    Promise.all(Array.from({ length: Math.ceil(bookingIds.length / 100) }, (_, i) => {
      const params = new URLSearchParams({
        action: 'booking-balances', practitioner_id: practitionerId,
        ids: bookingIds.slice(i * 100, (i + 1) * 100).join(','),
      })
      return fetch(`/api/rdv-admin?${params}`, {
        headers: { Authorization: `Bearer ${session.access_token}` },
        cache: 'no-store',
      }).then(async response => {
        const body = await response.json().catch(() => ({}))
        if (!response.ok) throw new Error(body.error || 'balances_unavailable')
        return body.balances || {}
      })
    })).then(groups => {
      if (!active) return
      const result = Object.assign({}, ...groups)
      // A missing balance is not proof of payment.
      if (bookingIds.some(id => !result[id] || result[id].total_cents <= 0)) throw new Error('balances_incomplete')
      setBalances(result)
    }).catch(() => {
      if (!active) return
      setLoadError(true)
      setBalances(null)
    })
    return () => { active = false }
  }, [ids, practitionerId, session?.access_token, nonce])

  const toCollect = balances ? pendingVisioBookings(videoBookings, balances) : []
  const serviceTitles = new Map(services.map(s => [s.id, s.title]))
  const channelLabels = { whatsapp: 'WhatsApp', facetime: 'FaceTime', a_preciser: 'canal à confirmer' }

  return (
    <Fold title="Visios des prochains jours à régler" count={balances ? toCollect.length : null} open={Boolean(loadError)}>
      <p className={help}>Les visios entièrement réglées quittent cette liste, mais restent dans l’agenda.</p>
      {loadError ? (
        <div role="alert" className={alertBox}>
          Impossible de vérifier les soldes pour le moment. Réactualise la page : aucun rendez-vous n’a été modifié.
        </div>
      ) : balances === null ? (
        <p role="status" className={help}>Vérification des paiements…</p>
      ) : toCollect.length === 0 ? (
        <p className={help}>Aucune visio des prochains jours avec un solde à régler.</p>
      ) : (
        <div>
          {toCollect.map(booking => {
            const date = new Date(booking.starts_at)
            const request = requests.find(r => r.confirmed_booking_id === booking.id && r.requested_modality === 'video')
            const channel = request ? channelLabels[request.video_channel] || 'canal à confirmer' : 'canal à confirmer'
            const balance = balances[booking.id]
            return (
              <div key={booking.id} className="flex flex-col items-start gap-3 border-t border-gold/20 py-4 sm:flex-row sm:items-center sm:justify-between">
                <div className="min-w-0">
                  <p className="font-georgia text-base font-semibold text-deep [overflow-wrap:anywhere]">{booking.customer_first_name} {booking.customer_last_name}</p>
                  <p className={help}>
                    {serviceTitles.get(booking.service_id) || 'Consultation'}
                    {' · '}{date.toLocaleDateString('fr-FR', { timeZone: 'Europe/Paris', day: 'numeric', month: 'long' })}
                    {' à '}{date.toLocaleTimeString('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit' })}
                    {' · Visio, '}{channel}
                  </p>
                  <p className="mt-1 font-georgia text-sm font-semibold text-amber-900">Reste à régler : {money(balance.remaining_cents)}</p>
                </div>
                <button type="button" onClick={() => onResend(booking)} disabled={resendingBookingId === booking.id}
                  className={`${btn} shrink-0`}>
                  {resendingBookingId === booking.id ? 'Envoi…' : 'Renvoyer la confirmation'}
                </button>
              </div>
            )
          })}
        </div>
      )}
    </Fold>
  )
}
