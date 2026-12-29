import { Fragment, useEffect, useState } from 'react'
import { smsWithText, whatsappWithText } from '../../lib/rdvReadyReplies.js'
import { reminderDay, reminderHour, sessionReminder } from '../../lib/rdvSessionReminder.js'
import { titreSansTiret } from '../../lib/titreSansTiret.js'
import { btn, btnMain, field, foldTitle } from './gestionUi.js'

// « Rappels de demain », en haut de la page « Aujourd'hui ». D'abord les
// personnes que le site ne prévient pas (rendez-vous Google ou saisis à la
// main), puis, repliées, celles qui ont déjà reçu un e-mail. Le message
// s'ouvre dans le téléphone : rien ne part sans un appui sur « Envoyer ».
const WHERE = { video: 'visio', 'in-person': 'au cabinet', home: 'à domicile' }

function Reminder({ row, tomorrow, practitionerSlug, busy, onMark }) {
  const [text, setText] = useState(() => sessionReminder(row, { tomorrow, practitionerSlug }))
  const [open, setOpen] = useState(false)
  const sms = smsWithText(row.phone, text)
  const whatsapp = whatsappWithText(row.phone, text)
  const google = row.origin === 'google'
  const about = google
    ? (row.title !== row.name ? `Dans Google : ${row.title.replace(/\s+[—–]\s+/g, ', ')}` : 'Noté seulement dans Google')
    : [row.title && titreSansTiret(row.title), row.modality && !/visio|présence|distance/i.test(row.title || '') ? WHERE[row.modality] : null].filter(Boolean).join(' · ')
  return (
    <li className="border-t border-gold/15 py-3 first:border-t-0">
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1 basis-48">
          <p className="break-words font-georgia text-base text-deep"><strong className="whitespace-nowrap font-semibold">{reminderHour(row.starts_at)}</strong> · {row.name}</p>
          {about && <p className="break-words font-georgia text-xs text-mist">{about}</p>}
          {row.bounced && <p className="font-georgia text-xs text-amber-900">Son adresse e-mail ne marche pas.</p>}
          {!sms && !row.done && <p className="font-georgia text-xs text-amber-900">{row.several_phones ? 'Plusieurs numéros dans Google : regardez l’agenda.' : 'Pas de numéro noté : regardez l’agenda.'}</p>}
        </div>
        {row.done
          ? <p className="flex items-center gap-3 font-georgia text-sm text-emerald-800">Rappel fait ✓ <button type="button" className="min-h-11 text-deep underline decoration-gold/50 underline-offset-4" disabled={busy} onClick={() => onMark(row, false)}>Annuler</button></p>
          : (
            <div className="flex flex-wrap gap-2">
              {sms && <a href={sms} className={btnMain} onClick={() => onMark(row, true)}>SMS</a>}
              {whatsapp && <a href={whatsapp} target="_blank" rel="noreferrer" className={btn} onClick={() => onMark(row, true)}>WhatsApp</a>}
              {sms && <a href={`tel:${String(row.phone).replace(/[^+\d]/g, '')}`} className={btn}>Appeler</a>}
              <button type="button" className={btn} disabled={busy} onClick={() => onMark(row, true)}>Fait</button>
            </div>
          )}
      </div>
      {sms && !row.done && (
        <>
          <button type="button" className="-mb-3 min-h-11 font-georgia text-sm text-mist underline decoration-gold/50 underline-offset-4" aria-expanded={open} onClick={() => setOpen((value) => !value)}>{open ? 'Refermer le message' : 'Voir ou modifier le message'}</button>
          {open && <textarea aria-label={`Message pour ${row.name}`} className={`${field} mt-4`} rows={10} value={text} onChange={(event) => setText(event.target.value)} />}
        </>
      )}
    </li>
  )
}

export default function SessionReminders({ practitionerId, token, refresh = 0, demo = null }) {
  const [data, setData] = useState(demo)
  const [failed, setFailed] = useState(false)
  const [busy, setBusy] = useState(false)
  const [notSaved, setNotSaved] = useState(false)

  useEffect(() => {
    if (demo || !token || !practitionerId) return undefined
    let active = true
    fetch(`/api/rdv-admin?${new URLSearchParams({ action: 'session-reminders', practitioner_id: practitionerId })}`, { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' })
      .then((response) => (response.ok ? response.json() : Promise.reject(new Error('reminders_unavailable'))))
      .then((body) => { if (active) { setData(body); setFailed(false) } })
      .catch(() => { if (active) setFailed(true) })
    return () => { active = false }
  }, [demo, token, practitionerId, refresh])

  const show = (row, done) => setData((current) => ({ ...current, days: current.days.map((day) => ({ ...day, rows: day.rows.map((r) => (r.ref === row.ref && r.starts_at === row.starts_at ? { ...r, done } : r)) })) }))

  async function mark(row, done) {
    show(row, done)
    if (demo) return
    setBusy(true)
    setNotSaved(false)
    try {
      // keepalive : l'enregistrement aboutit même si le téléphone passe dans Messages.
      const response = await fetch('/api/rdv-admin?action=session-reminders', {
        method: 'POST', keepalive: true, headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
        body: JSON.stringify({ practitioner_id: practitionerId, ref: row.ref, starts_at: row.starts_at, done }),
      })
      if (!response.ok) throw new Error('reminder_not_saved')
    } catch {
      show(row, !done)
      setNotSaved(true)
    } finally { setBusy(false) }
  }

  if (!data) return failed ? <p role="alert" className="font-georgia text-sm text-red-800">Les rappels de demain ne se chargent pas. Appuyez sur « Actualiser ».</p> : null
  const incomplete = data.google === 'not_connected' ? null : data.google !== 'ready'
  if (!data.days?.length && !incomplete) return null

  const rows = (data.days || []).flatMap((day) => day.rows.map((row) => ({ ...row, tomorrow: day.tomorrow })))
  const first = rows.filter((row) => !row.emailed)
  const emailed = rows.filter((row) => row.emailed)
  const left = first.filter((row) => !row.done).length
  const oneDay = data.days?.length === 1 ? data.days[0] : null
  const heading = (items, i) => !oneDay && (i === 0 || reminderDay(items[i].starts_at) !== reminderDay(items[i - 1].starts_at))
  const list = (items) => (
    <ul>
      {items.map((row, i) => (
        <Fragment key={`${row.ref} ${row.starts_at}`}>
          {heading(items, i) && <li className="pt-3 font-georgia text-sm font-semibold text-deep first-letter:uppercase">{reminderDay(row.starts_at)}</li>}
          <Reminder row={row} tomorrow={row.tomorrow} practitionerSlug={data.practitioner_slug} busy={busy} onMark={mark} />
        </Fragment>
      ))}
    </ul>
  )

  return (
    <section className="rounded-2xl border border-gold bg-white p-4 sm:p-5" aria-labelledby="sec-reminders" data-session-reminders="v1">
      <h3 id="sec-reminders" className="font-georgia text-xl font-medium text-deep">{oneDay ? (oneDay.tomorrow ? 'Rappels de demain' : `Rappels de ${reminderDay(oneDay.rows[0].starts_at)}`) : 'Rappels des prochains jours'}</h3>
      <p className="mt-1 font-georgia text-sm text-mist">
        {left > 1 ? `${left} personnes n’ont reçu aucun rappel. Le message est prêt, vous l’envoyez.` : left === 1 ? 'Une personne n’a reçu aucun rappel. Le message est prêt, vous l’envoyez.' : 'Tout le monde est prévenu ✓'}
      </p>
      {incomplete && <p role="alert" className="mt-2 font-georgia text-sm text-amber-900">Google Agenda ne répond pas : il manque peut-être des rendez-vous. Actualisez dans un instant.</p>}
      {first.length > 0 && <div className="mt-2">{list(first)}</div>}
      {emailed.length > 0 && (
        <details className="mt-2 border-t border-gold/25 pt-1">
          <summary className={foldTitle}><span className="text-base">Déjà prévenus par e-mail <span className="text-mist">({emailed.length})</span></span></summary>
          {list(emailed)}
        </details>
      )}
      {notSaved && <p role="alert" className="mt-3 font-georgia text-sm text-red-800">Le rappel n’a pas pu être noté. Réessayez.</p>}
    </section>
  )
}
