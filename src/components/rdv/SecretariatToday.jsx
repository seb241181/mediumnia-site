import FollowupSms from './FollowupSms.jsx'
import OracleSalesGuard from './OracleSalesGuard.jsx'
import PlacesLibres from './PlacesLibres.jsx'
import ReadyReply from './ReadyReply.jsx'
import SessionReminders from './SessionReminders.jsx'
import SessionsToConfirm from './SessionsToConfirm.jsx'
import { foldTitle } from './gestionUi.js'
import { useEffect, useState } from 'react'

// Page « Aujourd'hui » du pilotage : la journée, ce qui attend une réponse, la
// caisse et l'état des paiements en ligne, en un coup d'œil. Lecture seule :
// chaque bouton mène à l'écran existant qui fait l'action (caisse, demandes…).

const REFRESH_MS = 5 * 60 * 1000

const money = (cents) => (Number(cents || 0) / 100).toLocaleString('fr-FR', {
  style: 'currency', currency: 'EUR', minimumFractionDigits: Number(cents || 0) % 100 ? 2 : 0,
})
const hour = (iso) => new Date(iso).toLocaleTimeString('fr-FR', { timeZone: 'Europe/Paris', hour: '2-digit', minute: '2-digit' })
const dayLong = (day) => new Date(`${day}T12:00:00Z`).toLocaleDateString('fr-FR', { weekday: 'long', day: 'numeric', month: 'long', timeZone: 'Europe/Paris' })
const dayShort = (day) => new Date(`${day}T12:00:00Z`).toLocaleDateString('fr-FR', { weekday: 'short', day: 'numeric', timeZone: 'Europe/Paris' })
const when = (iso) => new Date(iso).toLocaleString('fr-FR', { timeZone: 'Europe/Paris', weekday: 'short', day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })
const telHref = (phone) => `tel:${String(phone || '').replace(/[^+0-9]/g, '')}`
const capitalize = (text) => (text ? text.charAt(0).toUpperCase() + text.slice(1) : text)

const MODALITY = { 'in-person': 'cabinet', in_person: 'cabinet', cabinet: 'cabinet', video: 'visio', visio: 'visio', phone: 'téléphone', telephone: 'téléphone' }
const CHANNEL = { whatsapp: 'WhatsApp', zoom: 'Zoom', messenger: 'Messenger' }


const btn = 'inline-flex min-h-10 items-center justify-center whitespace-nowrap rounded-lg border border-gold/35 bg-white px-3 py-2 font-georgia text-sm text-deep hover:bg-cream'
const btnMain = 'inline-flex min-h-10 items-center justify-center whitespace-nowrap rounded-lg bg-deep px-3 py-2 font-georgia text-sm font-semibold text-gold hover:opacity-90'
const card = 'rounded-2xl border border-gold/25 bg-white/80 p-4 sm:p-5'

function Pill({ tone = 'grey', children }) {
  const tones = {
    ok: 'bg-emerald-50 text-emerald-800',
    warn: 'bg-amber-50 text-amber-900',
    grey: 'bg-cream text-mist',
  }
  return <span className={`mt-1 inline-block rounded-full px-2.5 py-0.5 font-georgia text-xs ${tones[tone]}`}>{children}</span>
}

function Tile({ label, value, detail, tone }) {
  const tones = {
    todo: 'border-gold shadow-[inset_0_0_0_2px_rgba(201,168,76,.18)]',
    ok: 'border-emerald-200 bg-emerald-50',
    check: 'border-amber-300 bg-amber-50',
  }
  return (
    <div className={`rounded-2xl border border-gold/25 bg-white/80 p-3 sm:p-4 ${tones[tone] || ''}`}>
      <p className="font-georgia text-[11px] uppercase tracking-[0.12em] text-mist">{label}</p>
      <p className={`mt-1 font-georgia ${tone === 'ok' || tone === 'check' ? 'text-lg sm:text-xl' : 'text-2xl sm:text-3xl'} ${tone === 'ok' ? 'text-emerald-800' : tone === 'check' ? 'text-amber-900' : 'text-deep'}`}>{value}</p>
      {detail && <p className="mt-0.5 font-georgia text-xs text-mist">{detail}</p>}
    </div>
  )
}

function paymentPill(row) {
  if (row.remaining_cents > 0) {
    return <Pill tone="warn">{row.paid_cents > 0 ? `${money(row.paid_cents)} reçus · ` : ''}reste {money(row.remaining_cents)} à encaisser</Pill>
  }
  if (row.total_cents > 0) return <Pill tone="ok">Réglé</Pill>
  return null
}

function TodayRow({ row, listed, onGo, next }) {
  const modality = MODALITY[row.modality] || row.modality
  const channel = CHANNEL[row.video_channel] || row.video_channel
  const toConfirm = row.past && row.session_outcome === 'pending'
  return (
    <li className={`grid grid-cols-[3.5rem_1fr] gap-x-3 gap-y-2 border-t border-gold/15 py-3 first:border-t-0 sm:grid-cols-[3.5rem_1fr_auto] ${row.past && !toConfirm && row.remaining_cents === 0 ? '[&>:not(.col-span-full)]:opacity-60' : ''}`}>
      <p className="font-georgia text-lg text-deep">{hour(row.starts_at)}</p>
      <div className="min-w-0">
        <p className="font-georgia text-base text-deep">{row.name}</p>
        <p className="font-georgia text-xs text-mist">
          {[row.service_title, row.duration_min ? `${row.duration_min} min` : null, modality, modality === 'visio' && channel ? channel : null].filter(Boolean).join(' · ')}
        </p>
        <div className="flex flex-wrap gap-1">
          {paymentPill(row)}
          {toConfirm && <Pill tone="warn">Séance à confirmer</Pill>}
          {row.session_outcome === 'completed' && <Pill tone="ok">Séance confirmée</Pill>}
        </div>
      </div>
      <div className="col-span-2 flex flex-wrap items-start gap-2 self-start sm:col-span-1 sm:justify-end">
        {row.phone && <a href={telHref(row.phone)} className={btn}>Appeler</a>}
        {toConfirm && !listed && <button type="button" className={btn} onClick={() => onGo('agenda')}>Confirmer</button>}
        {row.remaining_cents > 0 && <button type="button" className={btnMain} onClick={() => onGo('encaisser', { bookingId: row.id })}>Encaisser</button>}
      </div>
      {/* Dès le début de la séance : la suite se propose tant que la personne est là. */}
      {row.started && !['no_show', 'cancelled'].includes(row.session_outcome) && (
        <div className="col-span-full"><ReadyReply request={{ booking_id: row.id, first_name: row.name.split(' ')[0], phone: row.phone, email: row.email }} archive={false} {...next} /></div>
      )}
    </li>
  )
}

const REQUESTS = ['request', 'request_followup', 'request_booked', 'request_unbooked']

function TodoRow({ item, onGo, reply }) {
  const icons = { payment_review: '!', request: '✉', request_followup: '↻', request_booked: '✉', request_unbooked: '!', email_question: '✍', bank_review: '€', unfinished_payment: '☎', email_delivery: '@', waitlist: '⏳', offer_unanswered: '⏳', review: '★' }
  const urgent = ['payment_review', 'request_unbooked'].includes(item.kind)
  const detail = REQUESTS.includes(item.kind)
    ? [item.at && item.kind !== 'request_followup' ? `Reçue ${when(item.at)}` : null, item.detail].filter(Boolean).join(' · ')
    : item.kind === 'unfinished_payment'
      ? [item.starts_at ? `Créneau choisi : ${when(item.starts_at)}` : null, item.detail, item.attempts > 1 ? `${item.attempts} essais` : null].filter(Boolean).join(' · ')
      : item.kind === 'offer_unanswered'
        ? [when(item.starts_at), item.detail].join(' · ')
      : item.kind === 'email_question' && item.due_at
        ? `La plus ancienne : réponse promise avant ${when(item.due_at)}`
        : item.detail
  return (
    <li className="grid grid-cols-[2rem_1fr] gap-x-3 gap-y-2 border-t border-gold/15 py-3 first:border-t-0">
      <span aria-hidden="true" className={`grid h-8 w-8 place-items-center rounded-full font-georgia text-sm ${urgent ? 'bg-red-50 text-red-800' : 'bg-cream text-deep'}`}>{icons[item.kind] || '•'}</span>
      <div className="min-w-0">
        <p className={`font-georgia text-[15px] ${urgent ? 'font-semibold text-red-900' : 'text-deep'}`}>{item.title}</p>
        {detail && <p className="font-georgia text-xs leading-relaxed text-mist [overflow-wrap:anywhere]">{detail}</p>}
        {item.message && <p className="mt-1 font-georgia text-xs italic leading-relaxed text-mist [overflow-wrap:anywhere]">{item.message}</p>}
      </div>
      <div className="col-start-2 min-w-0 flex flex-wrap items-start gap-2">
        {item.phone && <a href={telHref(item.phone)} className={btn}>Appeler</a>}
        {item.phone && item.kind === 'request_booked' && <a href={telHref(item.phone).replace('tel:', 'sms:')} className={btn}>Message</a>}
        {REQUESTS.includes(item.kind) && <button type="button" className={btn} onClick={() => onGo('demandes', { requestId: item.id })}>Voir la demande</button>}
        {REQUESTS.includes(item.kind) && <ReadyReply request={item} initialKind={item.kind === 'request_followup' ? 'relance' : 'places'} reply={item.kind !== 'request_booked'} {...reply} />}
        {item.group_id && <ReadyReply request={item} reply={false} archive={false} {...reply} />}
        {item.kind === 'offer_unanswered' && !item.group_id && <button type="button" className={btnMain} onClick={() => onGo('proposer')}>Voir</button>}
        {item.kind === 'waitlist' && <button type="button" className={btnMain} onClick={() => onGo('demandes', { category: 'waitlist' })}>Voir la liste</button>}
        {item.kind === 'payment_review' && <button type="button" className={btnMain} onClick={() => onGo('demandes', { category: 'unfinished' })}>Vérifier</button>}
        {item.kind === 'bank_review' && <button type="button" className={btnMain} onClick={() => onGo('virements')}>Voir le virement</button>}
        {item.kind === 'email_question' && <button type="button" className={btnMain} onClick={() => onGo('email')}>Ouvrir</button>}
        {item.kind === 'unfinished_payment' && item.phone && <FollowupSms key={item.id || item.title} phone={item.phone} kind={item.kind} />}
        {item.kind === 'review' && <a href="/avis/moderation" className={btnMain}>Valider</a>}
      </div>
    </li>
  )
}

export default function SecretariatToday({ session, practitionerId, ownerFirstName, onGo = () => {}, demoData = null }) {
  const [data, setData] = useState(demoData)
  const [error, setError] = useState(false)
  const [reload, setReload] = useState(0)
  const token = session?.access_token

  useEffect(() => {
    if (demoData || !token || !practitionerId) return undefined
    let active = true
    const params = new URLSearchParams({ action: 'secretariat-today', practitioner_id: practitionerId })
    fetch(`/api/rdv-admin?${params}`, { headers: { Authorization: `Bearer ${token}` }, cache: 'no-store' })
      .then((r) => (r.ok ? r.json() : Promise.reject(new Error('secretariat_unavailable'))))
      .then((body) => { if (active) { setData(body); setError(false) } })
      .catch(() => { if (active) setError(true) })
    const timer = window.setInterval(() => setReload((n) => n + 1), REFRESH_MS)
    return () => { active = false; window.clearInterval(timer) }
  }, [token, practitionerId, reload, demoData])

  if (!data) {
    return (
      <>
      {!demoData && <OracleSalesGuard session={session} />}
      <section className={card} aria-busy={!error}>
        {error
          ? <p role="alert" className="font-georgia text-sm text-red-800">Le secrétariat ne répond pas. <button type="button" className="underline" onClick={() => setReload((n) => n + 1)}>Réessayer</button></p>
          : <p className="font-georgia text-sm text-mist">Préparation de votre journée…</p>}
      </section>
      </>
    )
  }

  const { summary, today_bookings: today, todo: everything, week, money: cash, online_payments: online, site, to_confirm: toConfirm = [] } = data
  // Personnes déjà relancées ou répondues : à part, pour ne pas les mêler à ce qui attend une réponse.
  const followups = everything.filter((item) => item.kind === 'request_followup')
  const toDoNow = everything.filter((item) => item.kind !== 'request_followup')
  const nextHour = summary.next_at ? hour(summary.next_at) : null
  const paymentsOk = online.status === 'ok'

  return (
    <div className="space-y-5" data-secretariat-today="v1">
      {!demoData && <OracleSalesGuard session={session} />}
      <div className="flex flex-wrap items-end justify-between gap-3">
        <div>
          <h2 className="font-georgia text-2xl font-medium text-deep sm:text-3xl">Bonjour{ownerFirstName ? ` ${ownerFirstName}` : ''}</h2>
          <p className="font-georgia text-base text-mist">{capitalize(dayLong(data.today))} · voici votre journée.</p>
        </div>
        <button type="button" className={btn} onClick={() => setReload((n) => n + 1)}>
          Actualiser · {hour(data.generated_at)}
        </button>
      </div>

      <SessionsToConfirm rows={toConfirm} practitionerId={practitionerId} practitionerSlug={data.practitioner_slug} token={token} demo={Boolean(demoData)} onGo={onGo} onChanged={() => { if (!demoData) setReload((n) => n + 1) }} />

      {(!demoData || demoData.demo_reminders) && <SessionReminders practitionerId={practitionerId} token={token} refresh={reload} demo={demoData?.demo_reminders || null} />}

      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        <Tile label="Rendez-vous" value={summary.today_count} detail={summary.today_count ? (nextHour ? `aujourd’hui · prochain à ${nextHour}` : 'aujourd’hui · tous passés') : 'aucun aujourd’hui'} />
        <Tile label="À faire" value={summary.todo_count} detail={summary.todo_count ? 'demandes, relances, vérifications' : 'rien en attente'} tone={summary.todo_count ? 'todo' : undefined} />
        <Tile label="À encaisser" value={money(cash.to_collect_week_cents)} detail={cash.to_collect_today_count ? `dont ${money(cash.to_collect_today_cents)} aujourd’hui` : 'sur les 7 prochains jours'} />
        <Tile
          label="Paiements en ligne"
          value={paymentsOk ? '✓ Tout fonctionne' : `${online.technical_errors} erreur${online.technical_errors > 1 ? 's' : ''} à vérifier`}
          detail={`${online.paid} payé${online.paid > 1 ? 's' : ''} en 7 jours`}
          tone={paymentsOk ? 'ok' : 'check'}
        />
      </div>

      <div className="grid gap-5 md:grid-cols-[1.25fr_1fr]">
        <div className="contents min-w-0 md:block md:space-y-5">
          <section className={`${card} order-1 md:order-none`} aria-labelledby="sec-today">
            <h3 id="sec-today" className="font-georgia text-xl font-medium text-deep">Aujourd’hui</h3>
            <p className="mb-2 font-georgia text-xs text-mist">Dans l’ordre de la journée. Un clic pour appeler, encaisser ou confirmer la séance.</p>
            {today.length
              ? <ul>{today.map((row) => <TodayRow key={row.id} row={row} next={{ practitionerId, practitionerSlug: data.practitioner_slug, session, demo: Boolean(demoData) }} listed={toConfirm.some((r) => r.id === row.id)} onGo={onGo} />)}</ul>
              : <p className="py-3 font-georgia text-sm text-mist">Aucun rendez-vous aujourd’hui.</p>}
          </section>

          <section className={`${card} order-3 md:order-none`} aria-labelledby="sec-week">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 id="sec-week" className="font-georgia text-xl font-medium text-deep">Les 7 prochains jours</h3>
              <a href="/rdv?vue=agenda" className="font-georgia text-sm text-deep underline decoration-gold/50 underline-offset-4">Ouvrir l’agenda</a>
            </div>
            <p className="mb-3 font-georgia text-xs text-mist">Rendez-vous pris{week[0]?.max != null ? `, sur ${week[0].max} maximum par jour` : ''}.</p>
            <ol className="grid grid-cols-4 gap-1.5 lg:grid-cols-7">
              {week.map((d, i) => (
                <li key={d.day} className={`rounded-xl border px-0.5 py-2 text-center ${i === 0 ? 'border-deep' : 'border-gold/25'}`}>
                  <p className="font-georgia text-[11px] text-mist">{dayShort(d.day)}</p>
                  <p className="font-georgia text-xl text-deep">{d.count}</p>
                  <p className={`gestion-serre font-georgia ${!d.open ? 'text-mist' : d.full ? 'text-amber-800' : 'text-emerald-700'}`}>
                    {!d.open ? 'fermé' : d.full ? 'complet' : d.places_left != null ? `${d.places_left} place${d.places_left > 1 ? 's' : ''}` : 'ouvert'}
                  </p>
                </li>
              ))}
            </ol>
          </section>

          <section className={`${card} order-3 md:order-none`} aria-labelledby="sec-places">
            <h3 id="sec-places" className="font-georgia text-xl font-medium text-deep">Places à remplir</h3>
            <PlacesLibres practitionerSlug={data.practitioner_slug || 'sebastien-seguin'} today={data.today} demoPlaces={data.demo_places || null} />
          </section>
        </div>

        <div className="contents min-w-0 md:block md:space-y-5">
          <section className={`${card} order-2 md:order-none`} aria-labelledby="sec-todo">
            <h3 id="sec-todo" className="font-georgia text-xl font-medium text-deep">À faire</h3>
            <p className="mb-2 font-georgia text-xs text-mist">Ce qui attend une réponse de votre part, le plus urgent en premier.</p>
            {toDoNow.length
              ? <ul>{toDoNow.map((item, i) => <TodoRow key={`${item.kind}-${item.id || i}`} item={item} onGo={onGo} reply={{ practitionerId, practitionerSlug: data.practitioner_slug, session, demo: Boolean(demoData), onDone: () => { if (!demoData) setReload((n) => n + 1) } }} />)}</ul>
              : <p className="py-3 font-georgia text-sm text-emerald-800">Tout est à jour. ✓</p>}
            {followups.length > 0 && (
              <details className="mt-2 border-t border-gold/25 pt-1">
                <summary className={foldTitle}><span className="text-base">À relancer : pas de nouvelle depuis votre réponse <span className="text-mist">({followups.length})</span></span></summary>
                <ul>{followups.map((item, i) => <TodoRow key={`${item.kind}-${item.id || i}`} item={item} onGo={onGo} reply={{ practitionerId, practitionerSlug: data.practitioner_slug, session, demo: Boolean(demoData), onDone: () => { if (!demoData) setReload((n) => n + 1) } }} />)}</ul>
              </details>
            )}
          </section>

          <section className={`${card} order-4 md:order-none`} aria-labelledby="sec-cash">
            <div className="flex flex-wrap items-baseline justify-between gap-2">
              <h3 id="sec-cash" className="font-georgia text-xl font-medium text-deep">Caisse</h3>
              <button type="button" className="font-georgia text-sm text-deep underline decoration-gold/50 underline-offset-4" onClick={() => onGo('encaisser')}>Ouvrir la caisse</button>
            </div>
            <p className="mb-3 font-georgia text-xs text-mist">{capitalize(new Date(`${cash.month}-15T12:00:00Z`).toLocaleDateString('fr-FR', { month: 'long', year: 'numeric' }))}, jusqu’à aujourd’hui.</p>
            <div className="grid grid-cols-3 gap-2">
              <div className="rounded-xl bg-cream p-2.5"><p className="font-georgia text-[11px] text-mist">Encaissé</p><p className="font-georgia text-lg text-deep">{money(cash.collected_cents)}</p></div>
              <div className="rounded-xl bg-cream p-2.5"><p className="font-georgia text-[11px] text-mist">À encaisser (7 j)</p><p className="font-georgia text-lg text-deep">{money(cash.to_collect_week_cents)}</p></div>
              <div className="rounded-xl bg-cream p-2.5"><p className="font-georgia text-[11px] text-mist">Remboursé</p><p className="font-georgia text-lg text-deep">{money(cash.refunded_cents)}</p></div>
            </div>
          </section>

          <section className={`${card} order-5 md:order-none`} aria-labelledby="sec-site">
            <h3 id="sec-site" className="font-georgia text-xl font-medium text-deep">Le site cette semaine</h3>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              {[[site.viewed_service, 'ont regardé une prestation'], [site.chose_slot, 'ont choisi un créneau'], [site.booked, 'ont réservé']].map(([value, label], i) => (
                <div key={label} className="flex items-center gap-2">
                  {i > 0 && <span aria-hidden="true" className="text-gold">→</span>}
                  <div className="min-w-[5.5rem] rounded-xl bg-cream px-3 py-2 text-center">
                    <p className="font-georgia text-xl text-deep">{value}</p>
                    <p className="font-georgia text-[11px] text-mist">{label}</p>
                  </div>
                </div>
              ))}
            </div>
            <p className={`mt-3 rounded-xl px-3 py-2 font-georgia text-sm ${paymentsOk ? 'bg-emerald-50 text-emerald-800' : 'bg-amber-50 text-amber-900'}`}>
              Paiements en ligne : {online.paid} réussi{online.paid > 1 ? 's' : ''}
              {' · '}{online.left_without_paying} client{online.left_without_paying > 1 ? 's' : ''} sans confirmation enregistrée (paiement à vérifier)
              {online.card_declined ? ` · ${online.card_declined} carte${online.card_declined > 1 ? 's' : ''} refusée${online.card_declined > 1 ? 's' : ''} par la banque` : ''}
              {' · '}{paymentsOk ? 'aucune erreur technique.' : `${online.technical_errors} erreur${online.technical_errors > 1 ? 's' : ''} technique${online.technical_errors > 1 ? 's' : ''}, la dernière ${when(online.last_technical_error_at)}.`}
            </p>
          </section>
        </div>
      </div>
    </div>
  )
}
