import { useEffect, useMemo, useRef, useState } from 'react'
import { byWeek, daysToShow, fetchPlaces, longDay, placesLink, placesText, shortDay } from '../../lib/placesLibres.js'
import { canvasToFile, drawPlacesImage } from '../../lib/placesShareImage.js'

// « Places à remplir » : où sont les places libres, et une image prête à
// partager. Rien n'est publié automatiquement.

const btn = 'inline-flex min-h-11 items-center justify-center rounded-lg border border-gold/35 bg-white px-3 py-2 font-georgia text-sm text-deep hover:bg-cream disabled:opacity-40'
const btnMain = 'inline-flex min-h-11 items-center justify-center rounded-lg bg-deep px-4 py-2 font-georgia text-sm font-semibold text-gold hover:opacity-90 disabled:opacity-40'
const plural = (n) => `${n} place${n > 1 ? 's' : ''} libre${n > 1 ? 's' : ''}`

export default function PlacesLibres({ practitionerSlug, today, demoPlaces = null }) {
  const [places, setPlaces] = useState(demoPlaces)
  const [failed, setFailed] = useState(false)
  const [reload, setReload] = useState(0)
  const [week, setWeek] = useState(null)
  const [open, setOpen] = useState(false)
  const [image, setImage] = useState(null)
  const [edited, setEdited] = useState(null)
  const [note, setNote] = useState('')
  const panel = useRef(null)

  useEffect(() => {
    if (demoPlaces || !practitionerSlug) return undefined
    const controller = new AbortController()
    fetchPlaces({ practitionerSlug, signal: controller.signal })
      .then((body) => { setPlaces(body); setFailed(false) })
      .catch(() => { if (!controller.signal.aborted) { setPlaces(null); setFailed(true) } })
    return () => controller.abort()
  }, [practitionerSlug, demoPlaces, reload])

  const weeks = useMemo(() => byWeek(places?.days, places?.free), [places])
  const days = useMemo(() => daysToShow(places?.free, week), [places, week])
  const text = edited ?? placesText({ days, week, practitionerSlug })

  useEffect(() => {
    if (!open || !days.length) return undefined
    let active = true
    let url = null
    drawPlacesImage(document.createElement('canvas'), { days, week, today })
      .then(canvasToFile)
      .then((file) => { if (active) { url = URL.createObjectURL(file); setImage({ file, url }) } })
      .catch(() => { if (active) setNote('L’image n’a pas pu être créée. Le texte reste utilisable.') })
    return () => { active = false; setImage(null); if (url) URL.revokeObjectURL(url) }
  }, [open, days, week, today])

  useEffect(() => { if (open) panel.current?.scrollIntoView({ block: 'start', behavior: 'smooth' }) }, [open])

  const choose = (value) => { setWeek(value); setEdited(null); setNote('') }
  // Les places sont relues à l'ouverture : l'image part toujours de l'agenda du moment.
  const prepare = () => { setEdited(null); setNote(''); setOpen(true); if (!demoPlaces) setReload((n) => n + 1) }

  async function copy(value, done) {
    try { await navigator.clipboard.writeText(value); setNote(done) } catch { setNote('La copie n’a pas marché : sélectionnez le texte à la main.') }
  }

  async function share() {
    if (navigator.canShare?.({ files: [image.file] })) {
      try { await navigator.share({ files: [image.file] }) } catch { /* partage annulé */ }
      return
    }
    const link = Object.assign(document.createElement('a'), { href: image.url, download: image.file.name })
    document.body.appendChild(link)
    link.click()
    link.remove()
    setNote('Image enregistrée sur votre appareil.')
  }

  if (failed) {
    return <p role="alert" className="font-georgia text-sm text-red-800">L’agenda ne répond pas. <button type="button" className="min-h-11 underline" onClick={() => { setFailed(false); setReload((n) => n + 1) }}>Réessayer</button></p>
  }
  if (!places) return <p className="font-georgia text-sm text-mist">Lecture de l’agenda…</p>

  const total = places.free.length
  const until = longDay(Object.keys(places.days).sort().at(-1))
  return (
    <div>
      <p className="mb-3 font-georgia text-sm text-mist">{total ? `${plural(total)} jusqu’au ${until}. Touchez une semaine pour ne montrer qu’elle.` : `Aucune place libre jusqu’au ${until}.`}</p>
      <ul className="space-y-1.5">
        {weeks.map((w) => (
          <li key={w.monday}>
            <button type="button" aria-pressed={week === w.monday} disabled={!w.places} onClick={() => choose(week === w.monday ? null : w.monday)}
              className={`flex min-h-11 w-full items-center justify-between gap-3 rounded-xl border px-3 py-2 text-left font-georgia text-sm ${week === w.monday ? 'border-deep bg-deep text-gold' : 'border-gold/25 bg-white text-deep disabled:bg-cream disabled:text-mist'}`}>
              <span>Semaine du {shortDay(w.monday)}</span>
              <span className="font-semibold">{w.places ? plural(w.places) : 'aucune place'}</span>
            </button>
          </li>
        ))}
      </ul>
      {total > 0 && !open && <button type="button" className={`${btnMain} mt-3 w-full`} onClick={prepare}>Préparer mon image à partager</button>}
      {total > 0 && open && (
        <div ref={panel} className="mt-4 scroll-mt-4 rounded-2xl border border-gold/30 bg-cream p-3">
          <div className="flex items-center justify-between gap-2">
            <p className="font-georgia text-base text-deep">{week ? `Semaine du ${shortDay(week)}` : 'Prochaines places'}</p>
            <button type="button" className={btn} onClick={() => setOpen(false)}>Fermer</button>
          </div>
          {image
            ? <img src={image.url} alt={`Image à partager. ${text.split('\n\n').slice(0, 2).join(' ')}`} className="mx-auto mt-3 block aspect-[9/16] w-full max-w-[260px] rounded-xl border border-gold/25" />
            : <div className="mx-auto mt-3 aspect-[9/16] w-full max-w-[260px] rounded-xl bg-white" />}
          <button type="button" className={`${btnMain} mt-3 w-full`} disabled={!image} onClick={share}>Partager l’image</button>
          <label className="mt-3 block font-georgia text-sm text-deep">
            Texte à coller, modifiable
            <textarea value={text} rows={9} onChange={(event) => setEdited(event.target.value)} className="mt-1 block w-full min-w-0 rounded-lg border border-gold/35 bg-white px-3 py-2.5 font-georgia text-base text-deep" />
          </label>
          <div className="mt-2 grid grid-cols-2 gap-2">
            <button type="button" className={btn} onClick={() => copy(text, 'Texte copié ✓')}>Copier le texte</button>
            <button type="button" className={btn} onClick={() => copy(placesLink(practitionerSlug), 'Lien copié ✓')}>Copier le lien</button>
          </div>
          <p role="status" className="mt-2 min-h-5 font-georgia text-sm text-emerald-800">{note}</p>
          <p className="font-georgia text-xs text-mist">Rien n’est publié tout seul. Si une place part entre-temps, le lien montre toujours les places à jour.</p>
        </div>
      )}
    </div>
  )
}
