import { useCallback, useEffect, useState } from 'react'
import { EMAIL_PROVIDERS } from '../../../lib/campaignOptions.js'
import { DEFAULT_WORKSHOP, FIRST_NEWSLETTER, NEWSLETTER_PAGES, buildNewsletterEmail, cleanNewsletter, cleanWorkshop } from '../../../lib/newsletterMessage.js'

// Les nouvelles de MediumIA : qui est intéressé par les ateliers, et l'envoi d'une
// annonce aux abonnés. Rien ne part sans un essai puis une confirmation.

const MOMENTS = [['week', 'En semaine'], ['weekend', 'Le week-end'], ['any', 'Peu importe']]
const ERRORS = {
  subject_invalid: 'L’objet doit contenir entre 3 et 120 caractères.',
  message_invalid: 'Le message doit contenir entre 10 et 4 000 caractères.',
  button_invalid: 'Le texte du bouton doit contenir entre 2 et 60 caractères.',
  themes_invalid: 'Gardez entre 1 et 8 intitulés, de 60 caractères au plus.',
  places_invalid: 'Le nombre de places doit être compris entre 1 et 500.',
  address_invalid: 'L’adresse doit contenir entre 3 et 200 caractères.',
  too_soon: 'Une nouvelle est déjà partie il y a moins de 24 heures.',
  no_subscriber: 'Aucun abonné pour le moment.',
  production_only: 'Les envois sont bloqués sur le site de test.',
  provider_invalid: 'Choisissez Resend ou Brevo.',
  daily_limit_invalid: 'La limite doit être comprise entre 0 et 5 000.',
  brevo_not_configured: 'Brevo n’est pas encore configuré sur le serveur : ajoutez la clé avant de le choisir.',
  unsubscribes_unavailable: 'Les désinscriptions Brevo n’ont pas pu être relues. Rien n’est parti. Réessayez dans quelques minutes.',
  test_failed: 'L’essai n’est pas parti. Réessayez dans un instant.',
}
const field = 'w-full rounded-xl border border-gold/35 bg-white px-3 py-2.5 font-georgia text-base text-deep focus:border-gold focus:outline-none'
const label = 'mb-1 block font-georgia text-sm font-semibold text-deep'
const btn = 'inline-flex min-h-11 items-center justify-center rounded-lg border border-gold/40 bg-white px-4 py-2 font-georgia text-sm text-deep hover:bg-cream disabled:opacity-50'
const btnMain = 'inline-flex min-h-11 items-center justify-center rounded-lg bg-gold px-4 py-2 font-georgia text-sm font-semibold text-deep hover:opacity-90 disabled:opacity-50'
const people = (n) => `${n.toLocaleString('fr-FR')} personne${n > 1 ? 's' : ''}`
const day = (iso) => new Date(iso).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', timeZone: 'Europe/Paris' })
const DEMO = {
  subscribers: 38,
  workshop: DEFAULT_WORKSHOP,
  settings: { provider: 'resend', dailyLimit: 50 },
  brevoReady: false,
  interests: [['Claire', ['Développer ma médiumnité', 'Pratiquer avec les cartes'], 'weekend', '59140'], ['Marc', ['Écouter mon intuition'], 'week', '62500'], ['Sophie', ['Je me laisse surprendre'], 'any', null]].map(([first_name, themes, moment, postal_code], i) => (
    { first_name, themes, moment, postal_code, email: `essai${i + 1}@exemple.fr`, created_at: '2027-01-04T10:00:00Z' })),
  newsletters: [],
}

// Réglages publics de la page : ils s'affichent dès l'enregistrement.
function WorkshopSettings({ workshop, save }) {
  const [form, setForm] = useState({ themes: workshop.themes, places: workshop.places ?? '', address: workshop.address || '' })
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState(null)
  const change = (patch) => { setNotice(null); setForm((current) => ({ ...current, ...patch })) }
  async function submit(event) {
    event.preventDefault()
    const { workshop: next, error } = cleanWorkshop(form)
    if (error) { setNotice({ bad: true, text: ERRORS[error] }); return }
    setBusy(true); setNotice(null)
    try {
      await save(next)
      setForm({ ...next, places: next.places ?? '' })
      setNotice({ text: 'Enregistré : la page est à jour.' })
    } catch (error) { setNotice({ bad: true, text: ERRORS[error.message] || 'L’enregistrement n’a pas abouti. Réessayez dans un instant.' }) }
    setBusy(false)
  }
  return (
    <form onSubmit={submit} noValidate className="space-y-4 border-t border-gold/20 p-4">
      <fieldset>
        <legend className={label}>Intitulés proposés</legend>
        <div className="space-y-2">
          {form.themes.map((theme, i) => (
            <div key={i} className="flex gap-2">
              <input aria-label={`Intitulé ${i + 1}`} className={field} maxLength={60} value={theme} onChange={(event) => change({ themes: form.themes.map((t, j) => (j === i ? event.target.value : t)) })} />
              <button type="button" className={btn} aria-label={`Retirer l’intitulé ${i + 1}`} disabled={form.themes.length < 2} onClick={() => change({ themes: form.themes.filter((_, j) => j !== i) })}>Retirer</button>
            </div>
          ))}
        </div>
        {form.themes.length < 8 && <button type="button" className={`${btn} mt-2`} onClick={() => change({ themes: [...form.themes, ''] })}>+ Ajouter un intitulé</button>}
      </fieldset>
      <div><label className={label} htmlFor="atelier-places">Nombre de places</label><input id="atelier-places" type="number" inputMode="numeric" min={1} max={500} className={`${field} max-w-32`} value={form.places} onChange={(event) => change({ places: event.target.value })} /></div>
      <div><label className={label} htmlFor="atelier-lieu">Adresse du lieu</label><input id="atelier-lieu" className={field} maxLength={200} placeholder="Nom de la salle, rue, code postal, ville" value={form.address} onChange={(event) => change({ address: event.target.value })} /></div>
      <p className="font-georgia text-xs leading-relaxed text-mist">Laissé vide, le nombre de places ou le lieu n’apparaît pas sur la page.</p>
      <button type="submit" className={btnMain} disabled={busy}>{busy ? 'Enregistrement…' : 'Enregistrer'}</button>
      {notice && <p role={notice.bad ? 'alert' : 'status'} className={`font-georgia text-sm ${notice.bad ? 'text-red-800' : 'text-emerald-800'}`}>{notice.text}</p>}
    </form>
  )
}

// Messagerie des nouvelles et limite sur 24 heures. Les rendez-vous ne sont pas concernés.
function SendSettings({ settings, brevoReady, save }) {
  const [form, setForm] = useState(settings)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState(null)
  const change = (patch) => { setNotice(null); setForm((current) => ({ ...current, ...patch })) }
  async function submit(event) {
    event.preventDefault()
    setBusy(true); setNotice(null)
    try { await save(form); setNotice({ text: 'Enregistré.' }) } catch (error) { setNotice({ bad: true, text: ERRORS[error.message] || 'L’enregistrement n’a pas abouti. Réessayez dans un instant.' }) }
    setBusy(false)
  }
  return (
    <form onSubmit={submit} noValidate className="space-y-4 border-t border-gold/20 p-4">
      <div>
        <label className={label} htmlFor="nouvelles-messagerie">Messagerie des nouvelles</label>
        <select id="nouvelles-messagerie" className={field} value={form.provider} onChange={(event) => change({ provider: event.target.value })}>
          <option value="resend">Resend, le même compte que les rendez-vous</option>
          <option value="brevo" disabled={!brevoReady}>{brevoReady ? 'Brevo, réservé aux envois promotionnels' : 'Brevo, pas encore configuré'}</option>
        </select>
      </div>
      <div><label className={label} htmlFor="nouvelles-limite">E-mails par 24 heures</label><input id="nouvelles-limite" type="number" inputMode="numeric" min={0} max={5000} className={`${field} max-w-32`} value={form.dailyLimit} onChange={(event) => change({ dailyLimit: event.target.value })} /></div>
      <p className="font-georgia text-xs leading-relaxed text-mist">{form.provider === 'brevo'
        ? `Offre gratuite Brevo : ${EMAIL_PROVIDERS.brevo.free} e-mails par jour, partagés avec les cadeaux de campagne. « Sent with Brevo » apparaît en bas des messages.`
        : `Offre gratuite Resend : ${EMAIL_PROVIDERS.resend.free} e-mails par jour, partagés avec les rendez-vous. Restez à 50 au plus.`}</p>
      <button type="submit" className={btnMain} disabled={busy}>{busy ? 'Enregistrement…' : 'Enregistrer'}</button>
      {notice && <p role={notice.bad ? 'alert' : 'status'} className={`font-georgia text-sm ${notice.bad ? 'text-red-800' : 'text-emerald-800'}`}>{notice.text}</p>}
    </form>
  )
}

function result(counts) {
  const parts = [`${counts.sent} envoyé${counts.sent > 1 ? 's' : ''} sur ${counts.total}`]
  if (counts.skipped) parts.push(`${counts.skipped} non envoyé${counts.skipped > 1 ? 's' : ''} (désinscrit)`)
  if (counts.failed) parts.push(`${counts.failed} en échec`)
  if (counts.review) parts.push(`${counts.review} à vérifier`)
  return parts.join(' · ')
}

export default function NewsletterPanel({ session, demoMode = false }) {
  const token = session?.access_token
  const [data, setData] = useState(demoMode ? DEMO : null)
  const [failed, setFailed] = useState(false)
  const [form, setForm] = useState(FIRST_NEWSLETTER)
  const [tested, setTested] = useState('')
  const [asking, setAsking] = useState(false)
  const [busy, setBusy] = useState('')
  const [notice, setNotice] = useState(null)
  const [copied, setCopied] = useState(false)

  const call = useCallback(async (body) => {
    const response = await fetch('/api/rdv-admin?action=nouvelles', {
      method: body ? 'POST' : 'GET', cache: 'no-store',
      headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
    const json = await response.json().catch(() => ({}))
    if (!response.ok) throw new Error(json.error || 'unavailable')
    return json
  }, [token])

  const load = useCallback(async () => {
    if (demoMode || !token) return
    try { setData(await call()); setFailed(false) } catch (error) { setFailed(error.message === 'pilotage_forbidden' ? 'hidden' : 'error') }
  }, [call, demoMode, token])
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load() }, [load])

  const set = (key) => (event) => { setAsking(false); setNotice(null); setForm((current) => ({ ...current, [key]: event.target.value })) }
  const checked = cleanNewsletter(form)
  const version = JSON.stringify(form)
  const say = (error) => setNotice({ bad: true, text: ERRORS[error.message] || 'L’opération n’a pas abouti. Réessayez dans un instant.' })

  async function test() {
    if (checked.error) { setNotice({ bad: true, text: ERRORS[checked.error] }); return }
    setBusy('test'); setNotice(null)
    try {
      if (!demoMode) await call({ op: 'test', ...checked.news })
      setTested(version)
      setNotice({ text: 'L’essai est parti dans votre boîte. Lisez-le, puis envoyez-le aux abonnés.' })
    } catch (error) { say(error) }
    setBusy('')
  }

  // Par petits groupes, jusqu'au dernier. Fermer la page n'envoie rien en double.
  async function deliver(id, first) {
    setBusy('send'); setAsking(false); setNotice({ text: 'Envoi en cours, gardez cette page ouverte…' })
    try {
      let step = await call(first ? { op: 'start', id, ...checked.news } : { op: 'continue', id })
      while (step.counts.queued && !step.paused) {
        setNotice({ text: `Envoi en cours : ${step.counts.sent} sur ${step.counts.total}. Gardez cette page ouverte…` })
        step = await call({ op: 'continue', id })
      }
      setNotice({ text: step.counts.queued ? `${result(step.counts)}. La limite du jour est atteinte : cliquez sur « Continuer l’envoi » demain.` : `C’est parti : ${result(step.counts)}.` })
      if (first) setTested('')
    } catch (error) { say(error) }
    setBusy('')
    load()
  }

  async function copyLink() {
    try { await navigator.clipboard.writeText('https://mediumia.fr/ateliers'); setCopied(true) } catch { setCopied(false) }
  }

  // Réservé à l'administration : invisible pour un autre praticien.
  if (failed === 'hidden') return null
  const interests = data?.interests || []
  const workshop = data?.workshop || DEFAULT_WORKSHOP
  // Un intitulé modifié depuis garde ses réponses, sous son ancien nom.
  const former = [...new Set(interests.flatMap((p) => p.themes))].filter((theme) => !workshop.themes.includes(theme))
  async function saveSettings(next) {
    const saved = demoMode ? { settings: next } : await call({ op: 'settings', ...next })
    setData((current) => ({ ...current, settings: saved.settings }))
  }
  async function saveWorkshop(next) {
    if (!demoMode) await call({ op: 'workshop', ...next })
    setData((current) => ({ ...current, workshop: next }))
  }
  const count = (test) => interests.filter(test).length
  return (
    <section className="rounded-2xl border border-gold/40 bg-white/80 p-5 sm:p-6" aria-labelledby="nouvelles-titre" data-nouvelles="v1">
      <p className="font-georgia text-xs uppercase tracking-widest text-gold">Les nouvelles de MediumIA</p>
      <h3 id="nouvelles-titre" className="mt-1 font-georgia text-2xl font-medium text-deep">Ateliers 2027 : {data ? `${people(interests.length)} intéressée${interests.length > 1 ? 's' : ''}${workshop.places ? ` pour ${workshop.places} place${workshop.places > 1 ? 's' : ''}` : ''}` : '…'}</h3>
      {failed && <p role="alert" className="mt-2 font-georgia text-sm text-red-800">La liste n’a pas pu être lue. <button type="button" className="min-h-11 underline" onClick={load}>Réessayer</button></p>}
      {interests.length > 0 && (
        <>
          <ul className="mt-3 font-georgia text-sm leading-relaxed text-deep">
            {[...workshop.themes, ...former].map((theme) => <li key={theme}>{theme}{former.includes(theme) ? ' (ancien intitulé)' : ''} : <strong>{count((p) => p.themes.includes(theme))}</strong></li>)}
          </ul>
          <p className="mt-2 font-georgia text-sm leading-relaxed text-deep">
            {MOMENTS.map(([key, name]) => `${name} : ${count((p) => p.moment === key)}`).join(' · ')}
          </p>
          <details className="mt-3 rounded-xl border border-gold/25 bg-white">
            <summary className="gestion-fold flex min-h-11 cursor-pointer items-center justify-between gap-3 px-4 py-2 font-georgia text-sm font-semibold text-deep">Voir la liste</summary>
            <ul className="border-t border-gold/20 px-4">
              {interests.map((p) => (
                <li key={p.email} className="border-b border-gold/15 py-3 font-georgia text-sm text-deep last:border-b-0">
                  <strong>{p.first_name}</strong> · <a href={`mailto:${p.email}`} className="break-all underline decoration-gold/50">{p.email}</a>
                  <span className="block text-xs text-mist">{[p.themes.join(', '), MOMENTS.find(([key]) => key === p.moment)?.[1], p.postal_code, day(p.created_at)].filter(Boolean).join(' · ')}</span>
                </li>
              ))}
            </ul>
          </details>
        </>
      )}
      <button type="button" className={`${btn} mt-3`} onClick={copyLink}>{copied ? 'Lien copié ✓' : 'Copier le lien pour mes réseaux'}</button>

      {data && (
        <details className="mt-4 rounded-xl border border-gold/35 bg-white">
          <summary className="gestion-fold flex min-h-11 cursor-pointer items-center justify-between gap-3 px-4 py-2 font-georgia text-base text-deep">Régler l’atelier : intitulés, places, lieu</summary>
          <WorkshopSettings workshop={workshop} save={saveWorkshop} />
        </details>
      )}
      {data?.settings && (
        <details className="mt-3 rounded-xl border border-gold/35 bg-white">
          <summary className="gestion-fold flex min-h-11 cursor-pointer items-center justify-between gap-3 px-4 py-2 font-georgia text-base text-deep">Régler l’envoi : messagerie, limite</summary>
          <SendSettings settings={data.settings} brevoReady={data.brevoReady === true} save={saveSettings} />
        </details>
      )}
      <details className="mt-3 rounded-xl border border-gold/35 bg-white">
        <summary className="gestion-fold flex min-h-11 cursor-pointer items-center justify-between gap-3 px-4 py-2 font-georgia text-base text-deep">Écrire aux abonnés{data ? ` (${data.subscribers})` : ''}</summary>
        <div className="space-y-4 border-t border-gold/20 p-4">
          <div><label className={label} htmlFor="nouvelle-objet">Objet</label><input id="nouvelle-objet" className={field} maxLength={120} value={form.subject} onChange={set('subject')} /></div>
          <div><label className={label} htmlFor="nouvelle-message">Message</label><textarea id="nouvelle-message" className={field} rows={12} maxLength={4000} value={form.message} onChange={set('message')} /></div>
          <div className="grid gap-4 sm:grid-cols-2">
            <div><label className={label} htmlFor="nouvelle-bouton">Texte du bouton</label><input id="nouvelle-bouton" className={field} maxLength={60} value={form.buttonLabel} onChange={set('buttonLabel')} /></div>
            <div><label className={label} htmlFor="nouvelle-page">Le bouton ouvre</label><select id="nouvelle-page" className={field} value={form.buttonPath} onChange={set('buttonPath')}>{NEWSLETTER_PAGES.map(([path, name]) => <option key={path} value={path}>{name}</option>)}</select></div>
          </div>
          <details className="rounded-xl border border-gold/25">
            <summary className="gestion-fold flex min-h-11 cursor-pointer items-center justify-between gap-3 px-4 py-2 font-georgia text-sm font-semibold text-deep">Voir l’aperçu</summary>
            <iframe title="Aperçu de l’e-mail" sandbox="" className="h-[620px] w-full border-t border-gold/20" srcDoc={buildNewsletterEmail(form, '#').html} />
          </details>
          <div className="flex flex-wrap gap-2">
            <button type="button" className={btn} disabled={Boolean(busy)} onClick={test}>{busy === 'test' ? 'Envoi de l’essai…' : '1. M’envoyer un essai'}</button>
            <button type="button" className={btnMain} disabled={Boolean(busy) || tested !== version || !data?.subscribers} onClick={() => setAsking(true)}>2. Envoyer aux {data?.subscribers || 0} abonnés</button>
          </div>
          {asking && (
            <div className="flex flex-wrap items-center gap-2 rounded-xl bg-cream p-3">
              <p className="font-georgia text-sm text-deep">Envoyer maintenant à {people(data.subscribers)} ? L’envoi ne s’annule pas.</p>
              <button type="button" className={btnMain} disabled={demoMode} onClick={() => deliver(crypto.randomUUID(), true)}>Oui, envoyer</button>
              <button type="button" className={btn} onClick={() => setAsking(false)}>Non</button>
            </div>
          )}
          {notice && <p role={notice.bad ? 'alert' : 'status'} className={`font-georgia text-sm ${notice.bad ? 'text-red-800' : 'text-emerald-800'}`}>{notice.text}</p>}
        </div>
      </details>

      {(data?.newsletters || []).length > 0 && (
        <ul className="mt-4 font-georgia text-sm text-deep">
          {data.newsletters.map((letter) => (
            <li key={letter.id} className="border-t border-gold/15 py-3">
              <strong>{letter.subject}</strong><span className="block text-xs text-mist">{day(letter.created_at)} · {result(letter.counts)}</span>
              {letter.counts.queued > 0 && <button type="button" className={`${btn} mt-2`} disabled={Boolean(busy)} onClick={() => deliver(letter.id, false)}>Continuer l’envoi ({letter.counts.queued})</button>}
            </li>
          ))}
        </ul>
      )}
    </section>
  )
}
