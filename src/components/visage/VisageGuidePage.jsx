import { useEffect, useRef, useState } from 'react'
import '../../styles/visage-guide.css'
import { APAISER, ETAPES, QUESTIONS, etapesPour, lieuxDe, portraitExemple, recitPortrait, teinte } from '../../lib/visageGuide.js'
import { PARADIS } from '../../lib/paradisInterieur.js'
import { AccueilParadis, BilanParadis } from './Paradis.jsx'
import Decor from './Decor.jsx'
import { Apaiser, Avant, Soin } from './Protections.jsx'
import { creerVisage, garderImage } from './creation.js'
import { creerSeance, prechargerVoix } from './seance.js'
import { BOUTON, LIEN } from './styles.js'


function Accueil({ onCommencer, onFin, onTexte, onParadis, onBack }) {
  return (
    <main className="mx-auto max-w-md px-6 pb-16 pt-6">
      <button type="button" onClick={onBack} className={LIEN}>Retour au site</button>
      <div className="vg-astre mx-auto mt-2" aria-hidden="true"><span /></div>
      <h1 className="mt-3 text-center font-georgia text-[1.6rem] font-medium leading-tight text-deep sm:text-3xl">Le Visage de votre Guide</h1>
      <p className="mt-3 text-center font-georgia text-lg leading-relaxed text-mist [text-wrap:balance]">Fermez les yeux. Laissez venir une présence. À la fin, vous découvrez son visage.</p>
      <ul className="mt-4 space-y-1.5 rounded-2xl border border-gold/30 bg-white px-5 py-4 font-georgia text-base leading-snug text-deep">
        <li><span className="text-gold" aria-hidden="true">✦ </span>Au calme, avec des écouteurs si possible.</li>
        <li><span className="text-gold" aria-hidden="true">✦ </span>Une réponse résonne en vous ? <strong>Touchez l’écran, n’importe où.</strong></li>
        <li><span className="text-gold" aria-hidden="true">✦ </span>Rien ne vient ? La voix continue.</li>
        <li><span className="text-gold" aria-hidden="true">✦ </span>Vous percevez d’autres détails ? <strong>Vous les ajouterez à la fin.</strong></li>
      </ul>
      <button type="button" onClick={onCommencer} className={`${BOUTON} mt-5`}>Commencer la séance</button>
      <p className="mt-3 text-center font-georgia text-sm text-mist">Environ 10 minutes. Montez un peu le son.</p>
      <p className="mt-8 text-center font-georgia text-xs leading-relaxed text-mist/90">Une expérience pour explorer vos ressentis. Le portrait est une image symbolique créée par intelligence artificielle : ni une preuve, ni une prédiction. À ne pas faire en conduisant, ni pendant une période difficile.</p>
      <p className="mt-8 text-center"><button type="button" onClick={onFin} className={LIEN}>Essai : aller directement à la fin</button></p>
      <p className="mt-4 text-center"><button type="button" onClick={onTexte} className={LIEN}>Lire le texte de la séance</button></p>
      <p className="mt-4 text-center"><button type="button" onClick={onParadis} className={LIEN}>Écouter « Mon paradis intérieur »</button></p>
    </main>
  )
}

// Le texte complet, phrase par phrase : pour le relire, puis pour l'enregistrer.
function Texte({ onRetour, etapes, titre }) {
  const lignes = (e) => (e.type === 'recit' ? e.phrases : [...e.intro, ...e.options.filter((o) => o.dire).map((o) => [o.dire])]).map(([p]) => p)
  return (
    <main className="mx-auto max-w-xl px-6 pb-16 pt-6">
      <button type="button" onClick={onRetour} className={LIEN}>Retour</button>
      <h1 className="mt-5 text-center font-georgia text-3xl font-medium text-deep">{titre}</h1>
      {[...etapes, APAISER].map((e) => (
        <section key={e.id} className="mt-9">
          <h2 className="font-georgia text-base font-bold text-[#8a6a1f]">{e.nom || e.titre}</h2>
          {lignes(e).map((p) => <p key={p} className="mt-3 font-georgia text-xl leading-relaxed text-deep">{p.replace(/ ([?!:;])/g, '\u00a0$1')}</p>)}
        </section>
      ))}
    </main>
  )
}

function Seance({ etape, enPause, onToucher, onPause, onReprendre, onApaiser }) {
  const [ondes, setOndes] = useState([])
  const maintien = useRef(0)

  const zone = useRef(null)
  // Toute la surface compte, même un toucher bref sur le texte « pause ».
  const toucher = (e) => {
    const oui = onToucher()
    const r = zone.current.getBoundingClientRect()
    const onde = { id: Date.now(), oui, x: (e.clientX || r.width / 2) - r.left, y: (e.clientY || r.height / 2) - r.top }
    setOndes((o) => [...o.slice(-2), onde])
  }
  const tenir = () => { maintien.current = setTimeout(() => onPause(), 700) }
  const lacher = () => clearTimeout(maintien.current)
  // Doigt laissé appuyé, n'importe où : retour au calme.
  const appuyer = () => { lacher(); maintien.current = setTimeout(onApaiser, 1900) }
  useEffect(() => () => clearTimeout(maintien.current), [])
  const debut = !etape || etape.id === 'accueil'

  return (
    <div ref={zone} className={`vg-seance ${debut ? '' : 'vg-tamise'}`}>
      <button type="button" onClick={toucher} disabled={enPause} onPointerDown={appuyer} onPointerUp={lacher} onPointerLeave={lacher} onPointerCancel={lacher} onContextMenu={(e) => e.preventDefault()} className="vg-toucher" aria-label="Touchez quand la réponse résonne en vous">
        <span className="vg-astre" aria-hidden="true"><span /></span>
        <span className="mt-10 block px-8 font-georgia text-xl leading-relaxed text-deep [text-wrap:balance]">{debut ? 'Fermez les yeux et suivez la voix' : 'Touchez n’importe où quand la réponse résonne en vous'}</span>
        <span className="mt-4 block px-8 font-georgia text-sm text-deep/75 [text-wrap:balance]">Laissez le doigt appuyé pour arrêter en douceur</span>
        {ondes.map((o) => <span key={o.id} aria-hidden="true" className={`vg-onde ${o.oui ? 'vg-onde-oui' : ''}`} style={{ left: o.x, top: o.y }} />)}
      </button>
      <button type="button" disabled={enPause} onClick={(e) => { if (e.detail) toucher(e) }} onPointerDown={tenir} onPointerUp={lacher} onPointerLeave={lacher} onPointerCancel={lacher} onContextMenu={(e) => e.preventDefault()}
        onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') onPause() }}
        className="vg-pause font-georgia text-xs text-deep/75">Rester appuyé pour faire une pause</button>
      {enPause && (
        <div role="dialog" aria-label="Séance en pause" className="absolute inset-0 z-10 flex flex-col items-center justify-center gap-4 bg-cream px-8 text-center">
          <p className="font-georgia text-2xl text-deep">Séance en pause</p>
          <button type="button" autoFocus onClick={onReprendre} className={`${BOUTON} max-w-xs`}>Reprendre</button>
          <button type="button" onClick={onApaiser} className={LIEN}>Arrêter en douceur</button>
        </div>
      )}
    </div>
  )
}

function Resume({ reponses, setReponses, detail, setDetail, onDecouvrir, onSoin }) {
  const visibles = QUESTIONS.filter((q) => etapesPour(reponses).includes(q))
  const vide = visibles.every((q) => !reponses[q.id]?.length)
  return (
    <main className="mx-auto max-w-md px-6 pb-16 pt-10">
      <h1 className="text-center font-georgia text-3xl font-medium text-deep">Ce que vous avez ressenti</h1>
      <p className="mt-3 text-center font-georgia text-base leading-relaxed text-mist">{vide ? 'Rien n’est venu cette fois, et c’est juste aussi. Vous pouvez compléter ici.' : 'Tout est juste ? Sinon, touchez une ligne pour la changer.'}</p>
      <div className="mt-6 divide-y divide-gold/20 rounded-2xl border border-gold/30 bg-white">
        {visibles.map((q) => q.plusieurs ? (
          <fieldset key={q.id} className="px-4 py-3 font-georgia">
            <legend className="float-left w-full text-sm text-mist">{q.titre} <span className="text-mist/80">(deux au maximum)</span></legend>
            <div className="flex w-full flex-wrap gap-2 pt-2">
              {q.options.map((o) => {
                const pris = reponses[q.id] || []; const actif = pris.includes(o.valeur)
                return <button key={o.valeur} type="button" aria-pressed={actif} onClick={() => setReponses((r) => ({ ...r, [q.id]: actif ? pris.filter((v) => v !== o.valeur) : [...pris, o.valeur].slice(-q.plusieurs) }))}
                  className={`rounded-full border px-4 py-2.5 text-base transition ${actif ? 'border-gold bg-gold/20 text-deep' : 'border-gold/30 text-mist'}`}>{o.nom}</button>
              })}
            </div>
          </fieldset>
        ) : (
          <label key={q.id} className="flex items-center justify-between gap-3 px-4 py-1 font-georgia">
            <span className="shrink-0 text-sm text-mist">{q.titre}</span>
            <select value={reponses[q.id] || ''} onChange={(e) => setReponses((r) => ({ ...r, [q.id]: e.target.value || undefined }))}
              className="vg-choix min-w-0 rounded-lg bg-transparent py-3 text-right font-georgia text-base text-deep focus:outline-none focus-visible:ring-2 focus-visible:ring-gold">
              <option value="">Je ne sais pas</option>
              {q.options.map((o) => <option key={o.valeur} value={o.valeur}>{o.nom}</option>)}
            </select>
          </label>
        ))}
      </div>
      <label className="mt-6 block font-georgia text-lg text-deep">Vous avez perçu autre chose ?
        <span className="mt-1 block text-base leading-relaxed text-mist">Ajoutez ici tous vos détails. Vous pouvez aussi les dicter avec le micro du clavier.</span>
        <textarea value={detail} maxLength={400} rows={4} onChange={(e) => setDetail(e.target.value)} placeholder="Un objet, un bijou, un parfum, une matière…"
          className="mt-2 w-full resize-none rounded-xl border border-gold/40 bg-white px-4 py-3 font-georgia text-base leading-relaxed text-deep placeholder:text-mist/60 focus:outline-none focus-visible:ring-2 focus-visible:ring-gold" />
      </label>
      <button type="button" onClick={onDecouvrir} className={`${BOUTON} mt-7`}>{portraitExemple(reponses) === 'lumiere' ? 'Découvrir cette lumière' : 'Découvrir son visage'}</button>
      <p className="mt-3 text-center font-georgia text-xs leading-relaxed text-mist">Vos ressentis sont transmis à une intelligence artificielle, uniquement pour créer cette image.</p>
      <p className="mt-6 text-center"><button type="button" onClick={onSoin} className={LIEN}>Une image difficile est venue ?</button></p>
    </main>
  )
}

// Pendant la création : des mots calmes qui avancent, sans compte à rebours.
const ATTENTE = [[0, 'Respirez…'], [13, 'Sa présence se rapproche…'], [30, 'Ses traits apparaissent…'], [52, 'Encore un instant…']]

function Portrait({ reponses, detail, visage, leve, onRefaire, onModifier, onReessayer }) {
  const [secondes, setSecondes] = useState(0)
  useEffect(() => {
    if (leve || visage.etat === 'echec') return undefined
    const debut = Date.now(); const t = setInterval(() => setSecondes(Math.floor((Date.now() - debut) / 1000)), 1000)
    return () => { clearInterval(t); setSecondes(0) }
  }, [leve, visage.etat])
  const creee = visage.etat === 'pret'
  const exemple = portraitExemple(reponses)
  const lumiere = exemple === 'lumiere'
  const phrases = recitPortrait(reponses)
  const alt = `${creee ? 'Image créée à partir de vos ressentis' : 'Image d’exemple'}. ${phrases.join(' ')}`
  const titre = visage.etat === 'echec' ? 'Un petit contretemps' : leve ? (lumiere ? 'Voici sa lumière' : 'Voici son visage') : ATTENTE.findLast(([s]) => secondes >= s)[1]
  return (
    <main className="mx-auto max-w-md px-6 pb-16 pt-8">
      <h1 className="relative z-[1] text-center font-georgia text-3xl font-medium text-deep" aria-live="polite">{titre}</h1>
      <div className="relative mt-5" style={{ '--vg-t': teinte(reponses.couleur)[1] }}>
      <div className="vg-lueur" aria-hidden="true" />
      <div className={`vg-cadre mx-auto ${leve ? 'vg-leve' : ''}`}>
        <div className="vg-tableau">
          {creee ? <img src={visage.src} alt={alt} className="h-full w-full object-cover" /> : (
            <>
              <Decor couleur={reponses.couleur} lieux={lieuxDe(reponses)} cote={reponses.cote} lumiere={lumiere} />
              {!lumiere && <img src={`/images/visage-guide/${exemple}.webp`} alt={alt} className="vg-visage" />}
              {lumiere && <span className="sr-only">{alt}</span>}
            </>
          )}
        </div>
        <div className="vg-voile" aria-hidden="true"><i /><i /><i /></div>
      </div>
      </div>
      {visage.etat === 'attente' && <p className="relative mt-7 text-center font-georgia text-base leading-relaxed text-mist">La création prend environ une minute.<br />Gardez cette page ouverte.</p>}
      {visage.etat === 'echec' && (
        <div className="relative mt-7 text-center">
          <p className="font-georgia text-lg leading-relaxed text-deep">L’image n’a pas pu être créée. Vos ressentis sont bien gardés.</p>
          <button type="button" onClick={onReessayer} className={`${BOUTON} mt-5`}>Réessayer</button>
          <button type="button" onClick={onModifier} className={`${LIEN} mt-5`}>Modifier mes ressentis</button>
        </div>
      )}
      <div className={`vg-recit relative ${leve ? 'vg-visible' : ''}`} aria-hidden={!leve} hidden={!leve}>
        <div className="mt-7 space-y-2 text-center font-georgia text-lg leading-relaxed text-deep">
          {phrases.map((p) => <p key={p}>{p}</p>)}
          {detail.trim() && <p>Vous avez aussi noté : « {detail.trim()} ».</p>}
        </div>
        <p className="mt-6 text-center font-georgia text-xs leading-relaxed text-mist">{creee ? 'Image symbolique créée par intelligence artificielle à partir de vos ressentis. Ce n’est ni une preuve, ni la photo d’une vraie personne.' : visage.etat === 'complet' ? 'Démonstration : les 20 visages d’essai ont été créés. Voici une image d’exemple.' : 'Démonstration : voici une image d’exemple.'}</p>
        <div className="mt-7 flex flex-col items-center gap-4">
          {creee && <button type="button" onClick={() => garderImage(visage.src)} className={BOUTON}>Enregistrer l’image</button>}
          <button type="button" onClick={onRefaire} className={creee ? LIEN : BOUTON}>Refaire la séance</button>
          <button type="button" onClick={onModifier} className={LIEN}>Modifier mes ressentis</button>
        </div>
      </div>
    </main>
  )
}

export default function VisageGuidePage({ onBack }) {
  const [nom, setNom] = useState(() => (/[?&]seance=paradis\b/.test(window.location.search) ? 'paradis' : 'visage'))
  const accueil = nom === 'paradis' ? 'paradis' : 'accueil'
  const [vue, setVue] = useState(accueil)
  const [etape, setEtape] = useState(null)
  const [enPause, setEnPause] = useState(false)
  const [reponses, setReponses] = useState({})
  const [detail, setDetail] = useState('')
  const [visage, setVisage] = useState({ etat: 'attente' })
  const creation = useRef({ tour: 0, signature: '' })
  const seance = useRef(null)

  useEffect(() => {
    const titre = document.title
    document.title = 'Le Visage de votre Guide · MediumIA'
    const robots = document.createElement('meta'); robots.name = 'robots'; robots.content = 'noindex'
    document.head.appendChild(robots)
    const cache = () => { if (document.hidden) seance.current?.couperFond() }
    document.addEventListener('visibilitychange', cache)
    return () => { document.title = titre; robots.remove(); document.removeEventListener('visibilitychange', cache); seance.current?.arreter() }
  }, [])
  useEffect(() => { prechargerVoix(nom) }, [nom])
  useEffect(() => { window.scrollTo({ top: 0, behavior: 'instant' }) }, [vue])

  // Une même demande donne une seule image : revenir en arrière ne la refait pas.
  const creer = async (signature) => {
    const tour = creation.current.tour + 1
    creation.current = { tour, signature }
    setVisage({ etat: 'attente' })
    const perime = () => creation.current.tour !== tour
    const resultat = await creerVisage({ id: crypto.randomUUID(), reponses, detail, arrete: perime })
    if (perime()) return
    if (resultat.src) { const i = new Image(); i.src = resultat.src; await i.decode?.().catch(() => {}) }
    if (!perime()) setVisage(resultat)
  }
  const decouvrir = () => {
    const signature = JSON.stringify([reponses, detail.trim()])
    setVue('portrait')
    if (creation.current.signature !== signature || visage.etat === 'echec') creer(signature)
  }

  // Après le paradis, la nappe s'éteint d'elle-même.
  useEffect(() => {
    if (vue !== 'bilan') return undefined
    const silence = setTimeout(() => seance.current?.couperFond(), 40000)
    return () => clearTimeout(silence)
  }, [vue])

  // Le voile se lève quand le visage est prêt, après au moins cinq secondes de calme.
  const [calme, setCalme] = useState(false)
  useEffect(() => {
    if (vue !== 'portrait') return undefined
    const t = setTimeout(() => setCalme(true), 5200)
    return () => { clearTimeout(t); setCalme(false) }
  }, [vue])
  const leve = vue === 'portrait' && calme && !['attente', 'echec'].includes(visage.etat)
  useEffect(() => {
    if (!leve) return undefined
    const silence = setTimeout(() => seance.current?.couperFond(), 40000)
    return () => clearTimeout(silence)
  }, [leve])
  // L'écran reste allumé pendant la création.
  useEffect(() => {
    if (vue !== 'portrait' || visage.etat !== 'attente') return undefined
    let verrou = null; let fini = false
    navigator.wakeLock?.request('screen').then((v) => { if (fini) v.release(); else verrou = v }).catch(() => {})
    return () => { fini = true; verrou?.release().catch(() => {}) }
  }, [vue, visage.etat])

  // Le son part dans ce toucher : sur iPhone, il serait refusé un instant plus tard.
  const commencer = () => {
    seance.current?.arreter()
    setReponses({}); setDetail(''); setEtape(null); setEnPause(false)
    seance.current = creerSeance({ nom, onEtape: setEtape, onPause: setEnPause, onFin: (r) => { setReponses(r); setVue(nom === 'paradis' ? 'bilan' : 'resume') }, onApaise: finir })
    seance.current.commencer()
    setVue('seance')
  }
  const finir = () => { seance.current?.arreter(); setVue('soin') }
  const retour = () => { seance.current?.arreter(); setVue(accueil) }
  const choisir = (n) => { setNom(n); setVue(n === 'paradis' ? 'paradis' : 'accueil') }
  const allerFin = () => { setDetail(''); setReponses({ lieu: ['foret', 'mer'], cote: 'droite', forme: 'homme', age: 'jeune', vetement: 'tunique', cheveux: 'longs-bruns', barbe: 'longue', yeux: 'marron', regard: ['force'], couleur: 'dore' }); setVue('resume') }

  if (vue === 'seance' && etape?.id === 'apaiser') return <Apaiser enPause={enPause} onEcouter={() => seance.current.reprendre()} onContinuer={finir} onReprendre={() => seance.current.reprendreSeance()} />
  if (vue === 'seance') return <Seance etape={etape} enPause={enPause} onApaiser={() => seance.current.apaiser()} onToucher={() => seance.current.toucher()} onPause={() => seance.current.pause()} onReprendre={() => seance.current.reprendre()} />
  return (
    <div className={`min-h-screen bg-cream overflow-x-clip ${['accueil', 'paradis'].includes(vue) ? 'vg-accueil' : 'vg-calme'}`}>
      {vue === 'accueil' && <Accueil onBack={onBack} onCommencer={() => setVue('avant')} onFin={allerFin} onTexte={() => setVue('texte')} onParadis={() => choisir('paradis')} />}
      {vue === 'paradis' && <AccueilParadis onCommencer={() => setVue('avant')} onTexte={() => setVue('texte')} onRetour={() => choisir('visage')} />}
      {vue === 'avant' && <Avant onCommencer={commencer} onSoin={() => setVue('patience')} onRetour={() => setVue(accueil)} />}
      {vue === 'patience' && <Soin onRetour={() => setVue(accueil)} />}
      {vue === 'soin' && <Soin apres onRetour={() => setVue(accueil)} />}
      {vue === 'bilan' && <BilanParadis reponses={reponses} onRefaire={retour} onSoin={finir} />}
      {vue === 'texte' && <Texte titre={nom === 'paradis' ? 'Mon paradis intérieur' : 'Le texte de la séance'} etapes={nom === 'paradis' ? PARADIS : ETAPES} onRetour={() => setVue(accueil)} />}
      {vue === 'resume' && <Resume reponses={reponses} setReponses={setReponses} detail={detail} setDetail={setDetail} onDecouvrir={decouvrir} onSoin={finir} />}
      {vue === 'portrait' && <Portrait reponses={reponses} detail={detail} visage={visage} leve={leve} onRefaire={retour} onModifier={() => setVue('resume')} onReessayer={() => creer(creation.current.signature)} />}
    </div>
  )
}
