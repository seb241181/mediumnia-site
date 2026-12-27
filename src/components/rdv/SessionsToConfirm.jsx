import { useState } from 'react'
import { setSessionOutcome } from '../../lib/sessionOutcome.js'
import ReadyReply from './ReadyReply.jsx'

// Séances passées à confirmer, en haut de la page « Aujourd'hui ». Une séance
// confirmée reste affichée avec « Annuler » jusqu'au prochain chargement complet.
const when = (iso) => new Date(iso).toLocaleString('fr-FR', { timeZone: 'Europe/Paris', weekday: 'long', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })
const btn = 'inline-flex min-h-11 items-center justify-center rounded-lg border border-gold/35 bg-white px-4 py-2 font-georgia text-sm text-deep hover:bg-cream disabled:opacity-50'
const btnMain = 'inline-flex min-h-11 items-center justify-center rounded-lg bg-gold px-4 py-2 font-georgia text-sm font-semibold text-deep hover:opacity-90 disabled:opacity-50'

export default function SessionsToConfirm({ rows = [], practitionerId, practitionerSlug, token, demo = false, onGo = () => {}, onChanged = () => {} }) {
  const [done, setDone] = useState([])
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const doneIds = new Set(done.map((r) => r.id))
  const waiting = rows.filter((r) => !doneIds.has(r.id))
  if (!waiting.length && !done.length) return null

  async function apply(list, outcome) {
    if (busy) return
    setBusy(true)
    setFailed(false)
    setAsking(false)
    let errors = 0
    // Une par une : une séance qui a bougé n'empêche pas les autres.
    for (const row of list) {
      try {
        if (!demo) await setSessionOutcome({ row, outcome, practitionerId, token })
        setDone((current) => (outcome === 'completed' ? [...current.filter((r) => r.id !== row.id), row] : current.filter((r) => r.id !== row.id)))
      } catch { errors += 1 }
    }
    setFailed(errors > 0)
    setBusy(false)
    onChanged()
  }

  const all = [...waiting, ...done].sort((a, b) => Date.parse(a.starts_at) - Date.parse(b.starts_at))
  const n = waiting.length
  return (
    <section className="rounded-2xl border border-gold bg-white p-4 sm:p-5" aria-labelledby="sec-confirm" data-sessions-to-confirm="v1">
      <h3 id="sec-confirm" className="font-georgia text-xl font-medium text-deep">
        {n > 1 ? `${n} séances à confirmer` : n === 1 ? 'Une séance à confirmer' : 'Séances confirmées ✓'}
      </h3>
      <p className="mt-1 font-georgia text-sm text-mist">
        {n ? `${n > 1 ? 'Ont-elles bien eu lieu' : 'A-t-elle bien eu lieu'} ? Si oui, le client reçoit votre demande d’avis Google le matin suivant, une seule fois.` : 'La demande d’avis Google partira le matin suivant.'}
      </p>
      <ul className="mt-2">
        {all.map((row) => (
          <li key={row.id} className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2 border-t border-gold/15 py-3 first:border-t-0">
            <div className="min-w-0">
              <p className="font-georgia text-base text-deep">{row.name}</p>
              <p className="font-georgia text-xs text-mist">{[when(row.starts_at), row.service_title].filter(Boolean).join(' · ')}</p>
            </div>
            {doneIds.has(row.id)
              ? <p className="flex items-center gap-3 font-georgia text-sm text-emerald-800">Confirmée ✓ <button type="button" className="min-h-11 text-deep underline decoration-gold/50 underline-offset-4" disabled={busy} onClick={() => apply([row], 'pending')}>Annuler</button></p>
              : (
                <div className="flex flex-wrap gap-2">
                  <button type="button" className={btnMain} disabled={busy} onClick={() => apply([row], 'completed')}>Elle a eu lieu</button>
                  <button type="button" className={btn} disabled={busy} onClick={() => onGo('agenda')}>Pas venu</button>
                </div>
              )}
            {doneIds.has(row.id) && <ReadyReply request={{ booking_id: row.id, first_name: demo ? row.name.split(' ')[0] : null, phone: demo ? '0600000001' : null }} practitionerId={practitionerId} practitionerSlug={practitionerSlug} session={{ access_token: token }} demo={demo} archive={false} />}
          </li>
        ))}
      </ul>
      {n > 1 && (asking
        ? (
          <div className="mt-2 flex flex-wrap items-center gap-2 border-t border-gold/15 pt-3">
            <p className="font-georgia text-sm text-deep">Ces {n} séances ont toutes eu lieu ?</p>
            <button type="button" className={btnMain} disabled={busy} onClick={() => apply(waiting, 'completed')}>Oui, toutes</button>
            <button type="button" className={btn} onClick={() => setAsking(false)}>Non</button>
          </div>
        )
        : <button type="button" className={`${btn} mt-2`} disabled={busy} onClick={() => setAsking(true)}>{busy ? 'Enregistrement…' : `Tout confirmer (${n})`}</button>)}
      {failed && <p role="alert" className="mt-3 font-georgia text-sm text-red-800">Une séance n’a pas pu être confirmée. Actualisez la page et réessayez.</p>}
    </section>
  )
}
