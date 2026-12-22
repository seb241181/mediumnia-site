import { useState, useEffect, useRef } from 'react'
import LegalFooter from './LegalFooter'
import FormationCreditNotice from './FormationCreditNotice'
import PayPalGuestNotice from './PayPalGuestNotice.jsx'
import ParcoursOffer from './ParcoursOffer'
import { money, parcoursFaqAnswer, useParcoursOffer } from '../lib/parcoursOffer.js'
import { formationCheckoutHeaders } from '../lib/formationCredit.js'
import TrialChat from './TrialChat'
import SiteNav from './SiteNav'
import PageRail from './PageRail'
import { FormationReviewsBlock } from './ReviewsPage'
import { RENCONTRES_CYCLE_1 } from '../../lib/formationRencontres.js'
import '../styles/formation-page.css'

const NIVEAUX = [
  { num: '01', titre: 'Les Fondations', modules: 'Modules 1 à 6', texte: "Poser l'intention juste. Recevoir avant d'interpréter. Découvrir votre canal dominant. Comprendre ce qu'est vraiment un oracle. Développer le discernement vibratoire. Entrer en contact avec vos guides." },
  { num: '02', titre: 'La Technique du Canal', modules: 'Modules 7 à 13', texte: "Le contact avec les défunts. La consécration d'un oracle. L'art de la canalisation consciente. L'ouverture et la fermeture du canal. Les trois sources d'information intérieure. Le canal intérieur. Les codes vibratoires." },
  { num: '03', titre: 'Maîtrise et Autonomie', modules: 'Modules 14 à 20', texte: "La gestion des émotions du médium. La lecture des signes et synchronicités. La conscience du canal. L'approfondissement de la relation avec vos guides. L'art de filtrer les informations. Le contact avancé avec les défunts. La médiumnité mature." },
  { num: '04', titre: "L'Art du Médium Maître", modules: 'Modules 21 à 25', texte: "La canalisation créative. La réception instantanée. La canalisation en séance. La lecture médiumnique structurée. Et le module final : accompagner les vivants." },
]

const INCLUS = [
  { icon: '◇', titre: '25 modules PDF · 269 pages', texte: "25 modules complets répartis en 4 niveaux, plus une introduction et un lexique. Écrits dans un langage clair, profond et accessible. Chaque module contient des explications, des exercices pratiques, des questions de réflexion et une citation centrale." },
  { icon: '◌', titre: '84 exercices guidés', texte: "Chaque exercice est accompagné d'étapes claires et d'une question de carnet. Du plus simple au plus avancé, ils construisent progressivement votre pratique." },
  { icon: '✦', titre: 'Assistant MediumIA · facultatif', texte: "L'assistant est un outil complémentaire, pas le cœur de la formation. Formé sur les 25 modules, il peut répondre à vos questions et vous aider à relire vos ressentis si vous souhaitez l'utiliser. Vous pouvez suivre le parcours sans lui." },
  { icon: '◈', titre: 'Carnet de pratique intégré', texte: "Intégré dans l'application, il vous permet de noter vos ressentis, vos perceptions, vos questions après chaque exercice. Avec le temps, il devient votre outil de discernement le plus précieux." },
  { icon: '◉', titre: "12 mois d'accès", texte: "Après confirmation du paiement, votre accès à l'application et à MediumIA est activé pour 12 mois. Les modules PDF téléchargés restent à vous pour votre usage personnel." },
]

const POINTS = [
  { titre: 'Pas de mystère inutile', texte: "Tout est expliqué clairement. Pas de jargon obscur, pas de rituels imposés. Vous comprenez ce que vous faites et pourquoi." },
  { titre: 'Le cœur au centre', texte: "Ce parcours place le cœur comme véritable centre de la pratique médiumnique. Le cœur est votre émetteur-récepteur. Le cerveau n'est qu'un processeur." },
  { titre: 'La souveraineté comme protection', texte: "Votre souveraineté intérieure est votre première et meilleure protection. Vous apprenez à la poser à chaque pratique — sans peur ni rituels compliqués." },
  { titre: "L'autonomie comme objectif", texte: "L'objectif n'est pas de vous rendre dépendant d'un enseignant ou d'un oracle. L'objectif est que vous trouviez votre propre voix et que vous appreniez à lui faire confiance." },
  { titre: "Un assistant facultatif, formé sur la méthode", texte: "MediumIA n'est pas la formation et ne me remplace pas. C'est un outil facultatif, formé sur le contenu de mes 25 modules et la vision du parcours, disponible uniquement si vous souhaitez vous en servir." },
]

// Les trois autres points sont déjà présentés en haut de page (« Ce qui rend
// cette méthode particulière ») : on ne les répète pas dans « Mon approche ».
const POINTS_APPROCHE = [POINTS[2], POINTS[4]]

// Once the parcours is open, this answer describes it (closed: unchanged).
const FAQ_PAY_QUESTION = 'Puis-je payer en plusieurs fois ?'
const FAQ = [
  { q: 'Faut-il déjà avoir des capacités médiumniques ?', r: "Non, et c'est même tout le sens de cet accompagnement. La médiumnité n'est pas un don réservé à quelques élus. Le parcours est conçu pour les débutants comme pour celles et ceux qui pratiquent déjà et veulent structurer ce qu'ils ressentent." },
  { q: 'Combien de temps dure le parcours ?', r: "Il n'y a pas de durée imposée. Certains traversent un module par semaine, d'autres prennent le temps de vivre chaque exercice sur plusieurs jours. Vous disposez de 12 mois d'accès à l'application pour cheminer librement, et les modules téléchargés restent à vous pour toujours." },
  { q: 'Est-ce que MediumIA remplace un vrai accompagnement humain ?', r: "Non. Le cœur du parcours, ce sont mes 25 modules, les 84 exercices et la méthode que je vous transmets. L'assistant MediumIA est facultatif : vous pouvez suivre toute la formation sans l'utiliser. Si vous le souhaitez, il reste disponible comme outil complémentaire pour travailler les exercices et relire vos ressentis." },
  { q: 'Est-ce que ce parcours est lié à une religion ?', r: "Non. MediumIA n'est rattachée à aucune religion ni à aucun dogme. L'approche est laïque, fondée sur l'expérience directe, le discernement et le respect de votre liberté. Quelles que soient vos croyances, vous restez souverain de votre chemin." },
  { q: "Puis-je suivre ce parcours depuis l'étranger ?", r: "Oui. L'application, l'assistant intégré et les modules PDF sont accessibles en ligne. Après confirmation du paiement, votre accès est activé sur l'adresse e-mail utilisée avec PayPal." },
  { q: FAQ_PAY_QUESTION, r: "Oui. La Formation MediumIA est à 597 € TTC. Paiement en plusieurs fois disponible avec PayPal selon éligibilité." },
  { q: 'Les rencontres en visio sont-elles comprises dans la formation ?', r: "Oui. Le premier cycle de cinq rencontres pédagogiques en visio, le samedi de 10 h à 12 h (heure de Paris), de janvier à mai 2027, est prévu sans supplément pour les élèves ayant acquis la formation complète (597 €), en une fois ou au terme du parcours progressif. La Découverte à 29 € seule n'y donne pas accès. Vous y participez selon votre progression : un thème pour lequel vous n'êtes pas encore prêt pourra être retrouvé lors d'une prochaine programmation. Les réservations sont ouvertes, en petits groupes de 5 places : le bouton « Réserver ma place » se trouve dans la partie Visios 2027 de cette page." },
]

const RENCONTRES_INFOS = [
  { titre: 'À votre rythme', texte: "Vous avancez dans les modules à votre rythme. Chaque rencontre correspond à une étape du parcours : vous participez à celles qui correspondent à vos acquis. Si vous n'êtes pas encore prêt pour un thème, vous le retrouverez lors d'une prochaine programmation." },
  { titre: 'Réservation', texte: "Vous réservez en ligne avec l'e-mail de votre espace élève. Chaque rencontre se déroule en petit groupe : 5 places au lancement. Vous pouvez annuler jusqu'à 24 heures avant ; une absence non prévenue compte comme une participation. Le lien privé de la visio est envoyé uniquement aux participants inscrits." },
  { titre: 'Prochains cycles', texte: "Les cinq thèmes seront reprogrammés lors de prochains cycles, pour les élèves qui commencent plus tard ou qui manquent une rencontre. Les nouvelles dates seront annoncées sur cette page." },
]

const POUR_QUI = [
  "Vous ressentez quelque chose depuis longtemps, sans savoir le nommer.",
  "Vous pratiquez déjà et cherchez à structurer ce que vous vivez.",
  "Vous voulez apprendre dans la clarté — sans mystère inutile.",
  "Vous cherchez l'autonomie, pas la dépendance à un enseignant.",
]

// Indicateur des blocs <details> : « + » fermé, « − » ouvert (jamais « × »).
function DetailsMark({ className = '' }) {
  return (
    <span className={`details-mark shrink-0 select-none ${className}`} aria-hidden="true">
      <span className="details-mark__closed">+</span>
      <span className="details-mark__open">−</span>
    </span>
  )
}

// Indicateur des accordéons pilotés en JavaScript.
function AccordionMark({ open }) {
  return <span className="text-gold/70 text-xl shrink-0 select-none" aria-hidden="true">{open ? '−' : '+'}</span>
}

function NiveauxAccordion() {
  const [open, setOpen] = useState(null)
  return (
    <div className="space-y-3">
      {NIVEAUX.map((n, i) => (
        <div key={i} className="border-2 border-gold/25 rounded-xl overflow-hidden bg-white/50 hover:border-gold/50 transition-colors">
          <button type="button" onClick={() => setOpen(open === i ? null : i)} aria-expanded={open === i} aria-controls={`niveau-${i}`} className="flex w-full items-center gap-5 px-6 py-5 text-left">
            <span className="font-georgia text-gold text-sm tracking-widest shrink-0">{n.num}</span>
            <span className="flex-1">
              <span className="block font-georgia text-deep font-medium">{n.titre}</span>
              <span className="block font-georgia text-mist text-xs mt-0.5">{n.modules}</span>
            </span>
            <AccordionMark open={open === i} />
          </button>
          {open === i && (
            <div id={`niveau-${i}`} className="px-6 pb-5 border-t border-gold/10">
              <p className="font-georgia text-deep text-sm leading-relaxed pt-4">{n.texte}</p>
            </div>
          )}
        </div>
      ))}
    </div>
  )
}

function FAQAccordion() {
  const [open, setOpen] = useState(null)
  const offer = useParcoursOffer()
  const items = offer ? FAQ.map((item) => (item.q === FAQ_PAY_QUESTION ? { ...item, r: parcoursFaqAnswer(offer) } : item)) : FAQ
  return (
    <div className="space-y-2">
      {items.map((item, i) => (
        <div key={i} className="border-2 border-gold/20 rounded-xl overflow-hidden bg-white/50 hover:border-gold/40 transition-colors">
          <button type="button" onClick={() => setOpen(open === i ? null : i)} aria-expanded={open === i} aria-controls={`faq-${i}`} className="flex w-full items-center gap-5 px-6 py-5 text-left">
            <span className="flex-1 font-georgia text-deep font-medium text-base">{item.q}</span>
            <AccordionMark open={open === i} />
          </button>
          {open === i && (
            <div id={`faq-${i}`} className="px-6 pb-5 border-t border-gold/10">
              <p className="font-georgia text-mist text-base leading-relaxed pt-4">{item.r}</p>
            </div>
          )}
        </div>
      ))}
    </div>
  )
}

const HERO_APPORTS = [
  'Ma méthode : 25 modules, 269 pages et 84 exercices guidés',
  'Commencez par la Découverte à 29 € : introduction + Module 1 complet',
  'Assistant MediumIA facultatif : un outil en plus si vous souhaitez l’utiliser',
]

const FORMATION_SECTIONS = [
  { id: 'programme', label: 'Programme' },
  { id: 'temoignages-formation', label: 'Avis élèves' },
  { id: 'formation-apercu-reel', label: 'Aperçu' },
  { id: 'offre', label: 'Tarif' },
  { id: 'rencontres', label: 'Visios 2027' },
  { id: 'essayer', label: 'Essayer' },
  { id: 'formateur', label: 'À propos' },
  { id: 'faq', label: 'FAQ' },
]

// Téléphone, tablette et petits écrans : barre d'ancres sous le menu, avec le prix.
// Sur grand écran, le sommaire latéral (PageRail) prend le relais.
function FormationSectionBar() {
  const go = (id) => (event) => {
    event.preventDefault()
    document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })
  }
  return (
    <nav aria-label="Sections de la page Formation" className="formation-section-bar min-[1360px]:hidden">
      <div className="max-w-6xl mx-auto flex items-center gap-3 px-4">
        <ul className="flex flex-1 gap-1.5 overflow-x-auto py-2 [scrollbar-width:none]">
          {FORMATION_SECTIONS.map((item) => (
            <li key={item.id} className="shrink-0"><a href={`#${item.id}`} onClick={go(item.id)} className="block rounded-full border border-gold/30 bg-white/80 px-3 py-1.5 font-georgia text-xs text-deep">{item.label}</a></li>
          ))}
        </ul>
        <a href="#offre" onClick={go('offre')} className="shrink-0 rounded-lg bg-deep px-3 py-2 font-georgia text-xs font-bold text-gold">Rejoindre</a>
      </div>
    </nav>
  )
}

function loadPayPalSdk(clientId) {
  if (window.paypal?.Buttons) return Promise.resolve()
  return new Promise((resolve, reject) => {
    const existing = document.getElementById('mediumia-paypal-sdk')
    if (existing) {
      existing.addEventListener('load', resolve, { once: true })
      existing.addEventListener('error', () => reject(new Error('paypal_sdk_load_failed')), { once: true })
      return
    }
    const script = document.createElement('script')
    script.id = 'mediumia-paypal-sdk'
    script.src = `https://www.paypal.com/sdk/js?client-id=${encodeURIComponent(clientId)}&currency=EUR&intent=capture&components=buttons&enable-funding=paylater`
    script.onload = resolve
    script.onerror = () => reject(new Error('paypal_sdk_load_failed'))
    document.head.appendChild(script)
  })
}

function FormationCheckout() {
  const [config, setConfig] = useState(null)
  const [availability, setAvailability] = useState('loading')
  const [termsAccepted, setTermsAccepted] = useState(false)
  const [immediateAccessAccepted, setImmediateAccessAccepted] = useState(false)
  const [status, setStatus] = useState('')
  const [success, setSuccess] = useState(false)
  const containerRef = useRef(null)

  useEffect(() => {
    let cancelled = false
    fetch('/api/rdv-config?paypalAction=config', { cache: 'no-store' })
      .then(async (res) => {
        if (res.status === 404) return null
        const data = await res.json().catch(() => ({}))
        if (!res.ok) throw new Error(data.error || 'paypal_unavailable')
        return data
      })
      .then((data) => {
        if (cancelled) return
        if (!data) {
          setAvailability('disabled')
          return
        }
        setConfig(data)
        setAvailability('ready')
      })
      .catch(() => {
        if (!cancelled) setAvailability('error')
      })
    return () => { cancelled = true }
  }, [])

  useEffect(() => {
    if (!config || !termsAccepted || !immediateAccessAccepted || success) return
    let cancelled = false
    const node = containerRef.current
    if (!node) return
    node.innerHTML = ''

    loadPayPalSdk(config.clientId)
      .then(() => {
        if (cancelled || !window.paypal?.Buttons) return
        return window.paypal.Buttons({
          createOrder: async () => {
            setStatus('Création sécurisée de la commande…')
            const res = await fetch('/api/rdv-config?paypalAction=create', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json', ...(await formationCheckoutHeaders()) },
              body: JSON.stringify({ termsAccepted: true, immediateAccessAccepted: true }),
            })
            const data = await res.json().catch(() => ({}))
            if (!res.ok || !data.id) throw new Error(data.error || 'paypal_create_order_failed')
            return data.id
          },
          onApprove: async (data) => {
            setStatus('Paiement confirmé par PayPal. Activation de votre accès…')
            const res = await fetch('/api/rdv-config?paypalAction=capture', {
              method: 'POST',
              headers: { 'Content-Type': 'application/json' },
              body: JSON.stringify({ orderId: data.orderID }),
            })
            const result = await res.json().catch(() => ({}))
            if (!res.ok || result.access?.status !== 'provisioned') throw new Error(result.error || 'access_provision_failed')
            setSuccess(true)
            setStatus(`Accès activé jusqu'au ${new Date(result.access.accessExpiresAt).toLocaleDateString('fr-FR')}.`)
            node.innerHTML = ''
          },
          onCancel: () => setStatus('Paiement annulé. Aucun accès n’a été activé.'),
          onError: (err) => setStatus(/price_changed|discovery_credit_unavailable|session_expired/.test(String(err?.message || '')) ? 'Le montant à régler a changé depuis l’affichage de la page (vérification de votre Découverte). Rechargez la page avant de payer : rien n’a été débité.' : 'Le paiement n’a pas pu aboutir. Vous pouvez réessayer sans être débité deux fois.'),
        }).render(node)
      })
      .catch(() => setStatus('PayPal est momentanément indisponible. Réessayez dans quelques instants.'))

    return () => {
      cancelled = true
      if (node) node.innerHTML = ''
    }
  }, [config, termsAccepted, immediateAccessAccepted, success])

  if (availability === 'loading') {
    return <p className="font-georgia text-sm text-mist text-center">Chargement du paiement sécurisé…</p>
  }

  if (availability === 'disabled') {
    return (
      <div className="text-center">
        <button disabled className="font-georgia inline-block px-10 py-4 rounded-lg bg-deep/20 text-deep/40 font-bold text-lg cursor-not-allowed w-full md:w-auto">
          Paiement bientôt disponible
        </button>
      </div>
    )
  }

  if (availability === 'error') {
    return <p className="font-georgia text-sm text-mist text-center">Le paiement est temporairement indisponible.</p>
  }

  return (
    <div className="max-w-lg mx-auto">
      {config?.env === 'sandbox' && (
        <div className="mb-5 rounded-xl border border-gold/40 bg-gold/10 px-4 py-3 text-center">
          <p className="font-georgia text-xs font-bold tracking-wider uppercase text-deep">Preview Sandbox — aucun argent réel</p>
          <p className="font-georgia text-xs text-mist mt-1">Le bouton PayPal ci-dessous utilisera un montant fictif de 1,00 €.</p>
        </div>
      )}

      {!success && <PayPalGuestNotice className="mb-5 text-left" />}
      {!success && (
        <div className="space-y-4 text-left mb-5">
          <label className="consent-row">
            <input type="checkbox" checked={termsAccepted} onChange={(e) => setTermsAccepted(e.target.checked)} className="consent-check" />
            <span className="font-georgia text-sm text-mist leading-relaxed">
              J’ai lu et j’accepte les <a href="/cgv-formation.html" target="_blank" rel="noopener noreferrer" className="text-gold underline">conditions générales de vente de l’accompagnement MediumIA</a>.
            </span>
          </label>
          <label className="consent-row">
            <input type="checkbox" checked={immediateAccessAccepted} onChange={(e) => setImmediateAccessAccepted(e.target.checked)} className="consent-check" />
            <span className="font-georgia text-sm text-mist leading-relaxed">
              Je demande la fourniture immédiate des contenus numériques et reconnais qu’après le début de leur exécution, je perds mon droit de rétractation pour ces contenus numériques.
            </span>
          </label>
        </div>
      )}

      {success ? (
        <div className="rounded-2xl border-2 border-gold/40 bg-white p-6 text-center">
          <p className="text-gold text-3xl mb-3">✦</p>
          <p className="font-georgia text-deep font-bold text-lg mb-2">Votre accès MediumIA est activé.</p>
          <p className="font-georgia text-sm text-mist mb-5">{status}</p>
          <a href="https://espace.mediumia.fr" className="font-georgia inline-block px-7 py-3 rounded-lg bg-deep text-gold font-bold">Accéder à mon espace élève →</a>
        </div>
      ) : (
        <>
          <div ref={containerRef} className={termsAccepted && immediateAccessAccepted ? 'min-h-[48px]' : 'hidden'} />
          {(!termsAccepted || !immediateAccessAccepted) && (
            <p className="font-georgia text-xs text-mist text-center italic">Cochez les deux cases ci-dessus pour afficher PayPal et, si disponible, le paiement par carte bancaire sans compte.</p>
          )}
          {status && <p className="font-georgia text-xs text-mist text-center mt-3">{status}</p>}
        </>
      )}
    </div>
  )
}

export default function FormationPage({ onBack, onNavigate }) {
  const offer = useParcoursOffer()

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'auto' })
  }, [])

  const goTo = (id) => document.getElementById(id)?.scrollIntoView({ behavior: 'smooth', block: 'start' })

  return (
    <div className="cosmic-page cosmic-page--formation bg-cream min-h-screen text-deep">
      <SiteNav current="formation" onHome={onBack} onOpenFormation={() => window.scrollTo({ top: 0, behavior: 'smooth' })} />
      <PageRail items={FORMATION_SECTIONS} cta={{ label: 'Rejoindre la formation', target: 'offre' }} />
      <FormationSectionBar />

      <main className="formation-main">
        {/* ── Premier écran : quoi, pour qui, ce que ça apporte, prix, comment rejoindre ── */}
        <section id="formation-top" data-formation-positioning="human-first-v1" className="px-6 pt-6 pb-14 md:pt-12 md:pb-20">
          <div className="max-w-6xl mx-auto grid gap-8 lg:grid-cols-[minmax(0,1.35fr)_minmax(0,1fr)] lg:items-center">
            <div>
              <p className="font-georgia text-gold tracking-[0.24em] text-xs uppercase mb-4">Formation MediumIA · en ligne</p>
              <h1 className="font-georgia font-medium text-4xl md:text-6xl leading-[1.08] mb-5">Développer sa médiumnité, pas à pas</h1>
              <p className="font-georgia text-lg md:text-xl text-deep/85 leading-relaxed mb-4">J’ai conçu et écrit cette méthode à partir de plus de douze ans de pratique. Je l’ai structurée en 25 modules et 4 niveaux pour vous aider à comprendre et développer votre médiumnité dans la clarté.</p>
              <p className="font-georgia text-sm text-mist leading-relaxed mb-4"><strong className="text-deep">L’intelligence artificielle n’est pas la formation.</strong> L’assistant MediumIA est un outil facultatif, disponible en complément si vous souhaitez l’utiliser.</p>
              <p className="font-georgia text-base text-mist leading-relaxed mb-6"><strong className="text-deep">Pour qui :</strong> les personnes sensibles qui veulent comprendre ce qu’elles perçoivent, qu’elles débutent ou pratiquent déjà.</p>
              <ul className="font-georgia text-base text-deep space-y-2">
                {HERO_APPORTS.map((item) => (
                  <li key={item} className="flex gap-3 items-start"><span className="text-gold shrink-0" aria-hidden="true">✓</span><span>{item}</span></li>
                ))}
              </ul>
            </div>
            <aside className="rounded-2xl border-2 border-gold/55 bg-white/90 p-6 md:p-8 shadow-[0_18px_50px_rgba(26,21,53,0.08)]" aria-label="Tarifs de la Formation MediumIA">
              {offer ? (
                <>
                  <p className="font-georgia text-xs uppercase tracking-[0.18em] text-gold mb-3">Commencer sans s’engager</p>
                  <div className="rounded-2xl border border-gold/35 bg-gold/10 p-5 mb-4">
                    <p className="font-georgia text-deep leading-none"><span className="text-5xl font-medium">{money(offer.discoveryCents)}</span></p>
                    <p className="font-georgia text-sm font-bold text-deep mt-2">pour découvrir réellement ma méthode</p>
                    <p className="font-georgia text-sm text-mist mt-3">Introduction + Module 1 complet + exercices. Puis, seulement si vous souhaitez continuer : {money(offer.stepCents)} par mois.</p>
                    <p className="font-georgia text-xs text-mist mt-2">Vos {money(offer.discoveryCents)} comptent dans le total · arrêt et reprise possibles</p>
                  </div>
                  <p className="font-georgia text-sm text-mist mb-6">Le parcours complet reste plafonné à <strong className="text-deep">{money(offer.capCents)} TTC</strong>.</p>
                </>
              ) : (
                <>
                  <p className="font-georgia text-xs uppercase tracking-[0.18em] text-mist mb-2">Formation complète</p>
                  <p className="font-georgia text-deep"><span className="text-5xl font-medium">597 €</span> <span className="text-lg text-mist">TTC</span></p>
                  <p className="font-georgia text-sm text-mist mt-2 mb-6">Paiement sécurisé par carte bancaire ou PayPal.</p>
                </>
              )}
              <div className="flex flex-col gap-3">
                <button onClick={() => goTo('offre')} className="font-georgia px-7 py-4 rounded-lg bg-deep text-gold font-bold">Commencer par la Découverte à {offer ? money(offer.discoveryCents) : '29 €'} →</button>
                <button onClick={() => goTo('programme')} className="font-georgia px-7 py-3.5 rounded-lg border-2 border-gold/50 text-deep font-bold hover:border-gold transition-colors">Explorer le programme</button>
              </div>
              <p className="font-georgia text-xs text-mist mt-5">Je suis Sébastien Seguin, médium depuis plus de douze ans. Vous gardez vos PDF pour votre usage personnel et disposez de 12 mois d’accès à l’application.</p>
            </aside>
          </div>
        </section>

        <section id="offre" data-formation-ux="progressive-first" className="px-6 py-14 scroll-mt-40">
          <div className="max-w-4xl mx-auto text-center">
            <p className="font-georgia text-gold tracking-[0.24em] text-xs uppercase mb-4">D’abord la méthode</p>
            <h2 className="font-georgia font-medium text-3xl md:text-4xl leading-tight mb-3">Commencez par 29 € — continuez seulement si elle vous convient</h2>
            <p className="font-georgia text-mist text-base leading-relaxed max-w-2xl mx-auto mb-4">Vous découvrez d’abord un vrai morceau de ma méthode. L’assistant IA est facultatif : votre achat porte d’abord sur le contenu, les exercices et la progression.</p>

            <ParcoursOffer />

            <div className="max-w-2xl mx-auto mt-5 rounded-2xl border-2 border-gold/45 bg-white/85 p-6 md:p-8 text-left shadow-[0_16px_46px_rgba(26,21,53,0.07)]">
              <div className="text-center mb-6">
                <p className="font-georgia text-[11px] text-gold tracking-[0.2em] uppercase mb-2">Première étape</p>
                <h3 className="font-georgia text-2xl md:text-3xl font-medium text-deep">Découverte · ma méthode</h3>
                <p className="font-georgia text-4xl text-deep font-medium mt-3">29 €</p>
                <p className="font-georgia text-sm text-mist mt-2">Un vrai module complet pour décider sur pièce, sans vous engager sur les 597 €.</p>
              </div>
              <details className="group mb-5 rounded-xl border border-gold/20 bg-cream/60">
                <summary className="flex cursor-pointer list-none items-center gap-3 px-4 py-3 font-georgia text-sm font-bold text-deep [&::-webkit-details-marker]:hidden">
                  <span className="flex-1">Voir ce que contient la Découverte</span>
                  <DetailsMark className="text-gold text-xl" />
                </summary>
                <ul className="border-t border-gold/15 px-4 py-4 font-georgia text-sm text-deep/85 space-y-2">
                  {['Introduction complète','Module 1 — L’Intention comme Porte','Exercices du Module 1','Carnet de pratique intégré','Assistant MediumIA facultatif pendant 30 jours','PDF Découverte personnel'].map((item) => (
                    <li key={item} className="flex gap-3 items-start"><span className="text-gold shrink-0">✓</span><span>{item}</span></li>
                  ))}
                </ul>
              </details>
              <p className="rounded-xl border border-gold/30 bg-gold/10 px-4 py-3 text-center font-georgia text-sm font-semibold leading-relaxed text-deep mb-3">
                Vos 29 € comptent dans le total de 597 € et sont déduits si vous choisissez ensuite le paiement complet.
              </p>
              <p className="font-georgia text-xs text-mist text-center mb-6">Vous pouvez suivre la Découverte sans utiliser l’assistant. Il est là uniquement si vous souhaitez un soutien supplémentaire.</p>
              <FormationCheckout product="discovery" />
            </div>

            <details className="group max-w-2xl mx-auto mt-5 rounded-2xl border-2 border-gold/25 bg-white/70 text-left open:border-gold/45">
              <summary className="flex cursor-pointer list-none items-center gap-4 px-6 py-5 [&::-webkit-details-marker]:hidden">
                <div className="flex-1">
                  <p className="font-georgia text-[11px] uppercase tracking-[0.18em] text-gold mb-1">Autre option</p>
                  <p className="font-georgia text-lg font-bold text-deep">Tout débloquer maintenant · 597 € TTC</p>
                  <p className="font-georgia text-xs text-mist mt-1">Carte bancaire ou PayPal · ouvrez pour afficher le paiement.</p>
                </div>
                <DetailsMark className="text-gold/70 text-2xl" />
              </summary>
              <div className="border-t border-gold/15 px-6 py-6 md:px-8">
                <ul className="font-georgia text-sm text-deep space-y-2 mb-7">
                  {['25 modules PDF téléchargeables (269 pages)','Application MediumIA sur mobile et ordinateur','Assistant MediumIA facultatif','84 exercices guidés','Carnet de pratique intégré',"12 mois d'accès à l'application"].map((item, i) => (
                    <li key={i} className="flex gap-3 items-start"><span className="text-gold shrink-0 mt-0.5">✓</span><span>{item}</span></li>
                  ))}
                </ul>
                <p className="font-georgia text-mist text-xs text-center mb-5">Paiement sécurisé via PayPal. Le paiement par carte sans compte peut être proposé selon la transaction ; le paiement fractionné dépend de l’éligibilité PayPal.</p>
                <FormationCreditNotice />
                <FormationCheckout />
              </div>
            </details>
          </div>
        </section>

        <section className="bg-deep/[0.04] px-6 py-12">
          <div className="max-w-4xl mx-auto">
            <p className="font-georgia text-gold tracking-[0.24em] text-xs uppercase mb-5 text-center">Ce parcours est pour vous si</p>
            <details className="group rounded-xl border border-gold/25 bg-white/60">
              <summary className="flex cursor-pointer list-none items-center gap-3 px-5 py-4 font-georgia text-sm font-bold text-deep [&::-webkit-details-marker]:hidden">
                <span className="flex-1">À qui s’adresse ce parcours ?</span>
                <DetailsMark className="text-gold text-xl" />
              </summary>
              <div className="grid gap-3 px-4 pb-4 sm:grid-cols-2">
              {POUR_QUI.map((item, i) => (
                <div key={i} className="flex gap-3 items-start rounded-xl border border-gold/25 p-4 bg-white/60"><span className="text-gold shrink-0 mt-0.5" aria-hidden="true">—</span><p className="font-georgia text-deep text-sm leading-relaxed">{item}</p></div>
              ))}
              </div>
            </details>
          </div>
        </section>

        <section id="rencontres" data-formation-rencontres="cycle-1-2027" aria-labelledby="rencontres-titre" className="px-6 py-14 scroll-mt-40">
          <div className="max-w-4xl mx-auto">
            <div className="text-center max-w-2xl mx-auto mb-8">
              <p className="font-georgia text-gold tracking-[0.24em] text-xs uppercase mb-4">Avec Sébastien, en visio · premier cycle 2027</p>
              <h2 id="rencontres-titre" className="font-georgia font-medium text-3xl md:text-4xl leading-tight mb-4 [text-wrap:balance]">5 rencontres pédagogiques en direct, incluses dans la formation complète</h2>
              <p className="font-georgia text-mist text-base leading-relaxed">En plus des modules, je vous retrouve en visio pour pratiquer, poser vos questions et avancer en petit groupe. Les cinq rencontres de ce premier cycle sont prévues sans supplément pour les élèves de la formation complète (597 €), réglée en une fois ou au terme du parcours progressif. La Découverte à 29 € seule n'y donne pas accès.</p>
            </div>

            <div className="rounded-2xl border-2 border-gold/40 bg-white/85 shadow-[0_16px_46px_rgba(26,21,53,0.07)] overflow-hidden">
              <div className="flex flex-wrap items-center justify-between gap-3 border-b border-gold/20 bg-gold/10 px-5 py-4 md:px-7">
                <p className="font-georgia text-sm font-bold text-deep">Le samedi, de 10 h à 12 h (heure de Paris)</p>
                <span className="rounded-full border border-deep/20 bg-white/80 px-3 py-1 font-georgia text-[11px] uppercase tracking-[0.14em] text-deep">Réservations ouvertes</span>
              </div>
              <details className="group">
                <summary className="flex cursor-pointer list-none items-center gap-3 px-5 py-4 font-georgia text-sm font-bold text-deep [&::-webkit-details-marker]:hidden md:px-7">
                  <span className="flex-1">Voir les 5 dates et les thèmes du cycle 2027</span>
                  <DetailsMark className="text-gold text-xl" />
                </summary>
                <ol className="divide-y divide-gold/15 border-t border-gold/15">
                {RENCONTRES_CYCLE_1.map((r, i) => (
                  <li key={r.id} className="grid grid-cols-[auto_minmax(0,1fr)] items-baseline gap-x-4 gap-y-1 px-5 py-4 md:grid-cols-[auto_minmax(0,15rem)_minmax(0,1fr)] md:px-7">
                    <span className="font-georgia text-gold text-sm tracking-widest tabular-nums" aria-hidden="true">{String(i + 1).padStart(2, '0')}</span>
                    <time dateTime={r.startsAt} className="font-georgia text-deep font-medium">{r.label}</time>
                    <span className="col-start-2 md:col-start-3 font-georgia text-deep/80">{r.theme}</span>
                  </li>
                ))}
                </ol>
              </details>
              <div className="border-t border-gold/20 px-5 py-5 text-center md:px-7">
                <a href="/formation/rencontres" className="inline-flex min-h-[48px] items-center rounded-lg bg-deep px-7 py-3 font-georgia text-sm font-bold text-gold">Réserver ma place →</a>
                <p className="mt-3 font-georgia text-xs text-mist">Réservé aux élèves de la formation complète. Connexion avec l'e-mail de votre espace élève.</p>
              </div>
            </div>

            <details className="group mt-3 rounded-xl border border-gold/25 bg-white/60">
              <summary className="flex cursor-pointer list-none items-center gap-3 px-5 py-4 font-georgia text-sm font-bold text-deep [&::-webkit-details-marker]:hidden">
                <span className="flex-1">Comment se déroulent les rencontres ?</span>
                <DetailsMark className="text-gold text-xl" />
              </summary>
              <div className="grid gap-3 px-4 pb-4 md:grid-cols-3">
              {RENCONTRES_INFOS.map((item) => (
                <div key={item.titre} className="rounded-xl border border-gold/25 bg-white/60 p-5">
                  <p className="font-georgia text-[11px] uppercase tracking-[0.18em] text-gold mb-2">{item.titre}</p>
                  <p className="font-georgia text-sm leading-relaxed text-deep/85">{item.texte}</p>
                </div>
              ))}
              </div>
            </details>
          </div>
        </section>

        {/* ── Programme : contenu et 4 niveaux, détails repliés ── */}
        <details id="programme" className="group mx-auto max-w-5xl scroll-mt-40 px-6 py-2">
          <summary className="flex cursor-pointer list-none items-center gap-4 rounded-2xl border-2 border-gold/25 bg-white/70 px-5 py-5 shadow-[0_8px_24px_rgba(26,21,53,.04)] hover:border-gold/45 [&::-webkit-details-marker]:hidden">
            <div className="flex-1 text-left">
              <p className="font-georgia text-lg md:text-xl font-bold text-deep">Programme · 25 modules en 4 niveaux</p>
              <p className="font-georgia text-xs md:text-sm text-mist mt-1">Ouvrir pour voir le contenu, les 84 exercices et le détail des niveaux.</p>
            </div>
            <DetailsMark className="text-gold/70 text-2xl" />
          </summary>
          <div className="px-6 py-16">
<div className="max-w-3xl mx-auto">
            <div className="text-center mb-10">
              <p className="font-georgia text-gold tracking-[0.24em] text-xs uppercase mb-4">Programme</p>
              <h2 className="font-georgia font-medium text-3xl md:text-4xl leading-tight mb-3">Ce que contient la formation</h2>
              <p className="font-georgia text-mist text-base leading-relaxed">Ouvrez chaque élément pour le détail.</p>
            </div>
            <div className="space-y-2 mb-12">
              {INCLUS.map((item) => (
                <details key={item.titre} className="group rounded-xl border-2 border-gold/20 bg-white/60 open:border-gold/45">
                  <summary className="flex cursor-pointer list-none items-center gap-4 px-5 py-4 font-georgia text-deep font-medium [&::-webkit-details-marker]:hidden">
                    <span className="text-gold text-lg shrink-0" aria-hidden="true">{item.icon}</span>
                    <span className="flex-1">{item.titre}</span>
                    <DetailsMark className="text-gold/70 text-xl" />
                  </summary>
                  <p className="px-5 pb-5 pl-14 font-georgia text-sm text-mist leading-relaxed">{item.texte}</p>
                </details>
              ))}
            </div>
            <div id="niveaux" className="scroll-mt-40">
              <h3 className="font-georgia font-medium text-2xl text-center mb-2">Le parcours en 4 niveaux</h3>
              <p className="font-georgia text-mist text-sm text-center mb-6">25 modules, des fondations à la pratique accomplie.</p>
              <NiveauxAccordion />
            </div>
          </div>
        


          </div>
        </details>

        {/* Avis authentiques des élèves, après présentation du programme. */}
        <FormationReviewsBlock />

        <details id="formation-apercu-reel" className="group mx-auto max-w-5xl scroll-mt-40 px-6 py-2">
          <summary className="flex cursor-pointer list-none items-center gap-4 rounded-2xl border-2 border-gold/25 bg-white/70 px-5 py-5 shadow-[0_8px_24px_rgba(26,21,53,.04)] hover:border-gold/45 [&::-webkit-details-marker]:hidden">
            <div className="flex-1 text-left">
              <p className="font-georgia text-lg md:text-xl font-bold text-deep">Aperçu réel · Module 1</p>
              <p className="font-georgia text-xs md:text-sm text-mist mt-1">Ouvrir pour lire un extrait de ma pédagogie.</p>
            </div>
            <DetailsMark className="text-gold/70 text-2xl" />
          </summary>
          <div className="px-6 py-16 md:py-20">
<div className="max-w-4xl mx-auto">
            <div className="text-center max-w-2xl mx-auto mb-10">
              <p className="font-georgia text-gold tracking-[0.24em] text-xs uppercase mb-4">Aperçu réel · Module 1</p>
              <h2 className="font-georgia font-medium text-3xl md:text-4xl leading-tight mb-4">L'Intention comme Porte</h2>
              <p className="font-georgia text-mist text-base leading-relaxed">Avant d'investir dans le parcours complet, découvrez un vrai extrait de ma pédagogie.</p>
            </div>

            <article className="rounded-3xl border-2 border-gold/30 bg-white/70 p-7 md:p-10 shadow-[0_12px_34px_rgba(26,21,53,.06)]">
              <div className="flex flex-wrap items-center gap-3 mb-7">
                <span className="rounded-full bg-gold/10 px-3 py-1 font-georgia text-[10px] uppercase tracking-[0.18em] text-gold">Niveau 1 · Les Fondations</span>
                <span className="font-georgia text-xs text-mist">Extrait du contenu réellement remis aux élèves</span>
              </div>

              <blockquote className="border-l-4 border-gold pl-5 md:pl-6 py-1 mb-7">
                <p className="font-bodoni text-2xl md:text-3xl italic leading-relaxed text-deep">« Avant de recevoir, il faut avoir décidé d'être disponible. »</p>
              </blockquote>

              <p className="font-georgia text-base md:text-lg leading-relaxed text-deep/80">
                On commence toujours par la porte. Pas par la technique, pas par les exercices spectaculaires, pas par les protocoles compliqués. La porte. Ce qui ouvre tout le reste. Et la porte de la médiumnité, c'est l'intention.
              </p>

              <div className="mt-8 grid gap-4 md:grid-cols-2">
                <div className="rounded-2xl border border-gold/25 bg-cream p-5">
                  <p className="font-georgia text-[11px] uppercase tracking-[0.18em] text-gold mb-2">Ce que le module installe</p>
                  <p className="font-georgia text-sm leading-relaxed text-deep">Comprendre que l'intention n'est pas un simple souhait : elle donne une direction consciente à la pratique et à la qualité de l'information recherchée.</p>
                </div>
                <div className="rounded-2xl border border-gold/25 bg-cream p-5">
                  <p className="font-georgia text-[11px] uppercase tracking-[0.18em] text-gold mb-2">Mise en pratique</p>
                  <p className="font-georgia text-sm leading-relaxed text-deep">Vous formulez votre propre intention d'ouverture de canal avec vos mots, puis vous l'installez progressivement comme une signature de pratique.</p>
                </div>
              </div>

              <div className="mt-8 flex flex-col items-center text-center">
                <p className="font-georgia text-xs leading-relaxed text-mist max-w-xl mb-5">Ce que vous venez de lire vient réellement du Module 1. La Découverte à 29 € vous donne ce module complet, ses exercices et son carnet de pratique.</p>
                <button onClick={() => document.getElementById('offre')?.scrollIntoView({ behavior: 'smooth' })} className="font-georgia px-7 py-3.5 rounded-lg bg-deep text-gold font-bold">
                  Commencer la Découverte à 29 € →
                </button>
                <p className="mt-3 font-georgia text-[11px] text-mist">L’assistant MediumIA est facultatif.</p>
              </div>
            </article>
          </div>
        


          </div>
        </details>

        <details id="essayer" className="group mx-auto max-w-5xl scroll-mt-40 px-6 py-2">
          <summary className="flex cursor-pointer list-none items-center gap-4 rounded-2xl border-2 border-gold/25 bg-white/70 px-5 py-5 shadow-[0_8px_24px_rgba(26,21,53,.04)] hover:border-gold/45 [&::-webkit-details-marker]:hidden">
            <div className="flex-1 text-left">
              <p className="font-georgia text-lg md:text-xl font-bold text-deep">Assistant MediumIA · facultatif</p>
              <p className="font-georgia text-xs md:text-sm text-mist mt-1">Ouvrir uniquement si vous souhaitez essayer l’outil complémentaire ou recevoir les exercices offerts.</p>
            </div>
            <DetailsMark className="text-gold/70 text-2xl" />
          </summary>
          <div className="pt-2">
{/* ── Essayer gratuitement : l'assistant et 3 exercices par e-mail ── */}
        <section className="bg-deep/[0.04] px-6 pt-16 scroll-mt-40">
          <div className="max-w-3xl mx-auto text-center">
            <p className="font-georgia text-gold tracking-[0.24em] text-xs uppercase mb-4">Outil complémentaire</p>
            <h2 className="font-georgia font-medium text-3xl md:text-4xl leading-tight mb-3">La formation fonctionne aussi sans IA</h2>
            <p className="font-georgia text-mist text-base leading-relaxed">Les modules et les exercices constituent le parcours. Si vous le souhaitez, vous pouvez aussi essayer l’assistant ou recevoir 3 exercices par e-mail.</p>
          </div>
        </section>

        <section id="essai-assistant" className="px-6 py-12 bg-deep/[0.04]">
          <div className="max-w-2xl mx-auto">
            <div className="text-center mb-8"><h3 className="font-georgia font-medium text-2xl leading-tight mb-2">Essayer l’assistant MediumIA</h3><p className="font-georgia text-mist text-base leading-relaxed">C’est un outil facultatif pour travailler ma méthode, pas pour me remplacer ni remplacer l’accompagnement humain. 5 messages offerts, sans inscription.</p></div>
            <TrialChat />
          </div>
        </section>

        <FormationExerciseLead />


          </div>
        </details>

        {/* ── Le formateur et l'approche : l'essentiel visible, le reste replié ── */}
        <details id="formateur" className="group mx-auto max-w-5xl scroll-mt-40 px-6 py-2">
          <summary className="flex cursor-pointer list-none items-center gap-4 rounded-2xl border-2 border-gold/25 bg-white/70 px-5 py-5 shadow-[0_8px_24px_rgba(26,21,53,.04)] hover:border-gold/45 [&::-webkit-details-marker]:hidden">
            <div className="flex-1 text-left">
              <p className="font-georgia text-lg md:text-xl font-bold text-deep">Mon approche MediumIA</p>
              <p className="font-georgia text-xs md:text-sm text-mist mt-1">Ouvrir pour découvrir mon parcours et ce qui rend ma méthode différente.</p>
            </div>
            <DetailsMark className="text-gold/70 text-2xl" />
          </summary>
          <div className="px-6 py-16">
<div className="max-w-5xl mx-auto">
            <div className="text-center mb-10"><p className="font-georgia text-gold tracking-[0.24em] text-xs uppercase mb-4">Qui suis-je ?</p><h2 className="font-georgia font-medium text-3xl md:text-4xl leading-tight">Sébastien Seguin</h2></div>
            <div className="flex flex-col md:flex-row gap-10 items-start">
              <div className="shrink-0 flex justify-center md:justify-start w-full md:w-auto"><img src="/sebastien.jpg" alt="Sébastien Seguin, médium et fondateur de MediumIA" loading="lazy" decoding="async" className="w-44 h-60 md:w-52 md:h-72 object-cover object-top rounded-2xl border-2 shadow-md" style={{ borderColor: '#C9A84C' }} /></div>
              <div className="space-y-4 font-georgia text-base md:text-lg text-deep/80 leading-relaxed">
                <p>Je m'appelle <strong className="text-deep">Sébastien Seguin</strong>. Je suis médium professionnel depuis plus de douze ans.</p>
                <p>J’ai construit ce parcours à partir de cette pratique réelle, quotidienne : des milliers de séances, de rencontres avec des consultants, des défunts, des guides, des oracles. <strong className="text-deep">MediumIA n'est pas un parcours théorique. C'est une transmission.</strong></p>
                <details className="group">
                  <summary className="cursor-pointer list-none font-georgia text-sm font-bold text-gold [&::-webkit-details-marker]:hidden"><span className="details-mark__closed">Lire la suite →</span><span className="details-mark__open">Réduire ↑</span></summary>
                  <div className="space-y-4 pt-4">
                    <p>Pendant toutes ces années, j'ai accompagné des milliers de personnes en consultation individuelle : des personnes venues chercher des réponses, des familles en lien avec un proche disparu, des êtres traversant un moment de doute, de deuil, de bascule ou d'éveil.</p>
                    <p>Mon parcours m'a appris une chose essentielle : la médiumnité n'est pas un don réservé à quelques élus. C'est une dimension naturelle de l'être humain, qui se réveille lorsque les bonnes conditions sont réunies. Ces conditions, c'est exactement ce que cet accompagnement vous propose de créer.</p>
                    <blockquote className="border-l-4 border-gold pl-5 py-1"><p className="font-georgia text-lg text-mist italic leading-relaxed">« La médiumnité ne s'apprend pas. Elle se découvre. »</p></blockquote>
                  </div>
                </details>
              </div>
            </div>

            <div className="mt-12 max-w-3xl mx-auto">
              <h3 className="font-georgia font-medium text-2xl text-center mb-6">Ce qui rend MediumIA différente</h3>
              <div className="space-y-2">
                {POINTS_APPROCHE.map((p) => (
                  <details key={p.titre} className="group rounded-xl border-2 border-gold/20 bg-white/50 open:border-gold/45">
                    <summary className="flex cursor-pointer list-none items-center gap-4 px-5 py-4 font-georgia text-deep font-medium [&::-webkit-details-marker]:hidden">
                      <span className="text-gold shrink-0" aria-hidden="true">✦</span>
                      <span className="flex-1">{p.titre}</span>
                      <DetailsMark className="text-gold/70 text-xl" />
                    </summary>
                    <p className="px-5 pb-5 pl-12 font-georgia text-sm text-mist leading-relaxed">{p.texte}</p>
                  </details>
                ))}
              </div>
            </div>
          </div>
        


          </div>
        </details>

        <details id="faq" className="group mx-auto max-w-5xl scroll-mt-40 px-6 py-2">
          <summary className="flex cursor-pointer list-none items-center gap-4 rounded-2xl border-2 border-gold/25 bg-white/70 px-5 py-5 shadow-[0_8px_24px_rgba(26,21,53,.04)] hover:border-gold/45 [&::-webkit-details-marker]:hidden">
            <div className="flex-1 text-left">
              <p className="font-georgia text-lg md:text-xl font-bold text-deep">Questions fréquentes</p>
              <p className="font-georgia text-xs md:text-sm text-mist mt-1">Ouvrir les réponses sur l’accès, la durée, le paiement et le fonctionnement.</p>
            </div>
            <DetailsMark className="text-gold/70 text-2xl" />
          </summary>
          <div className="px-6 pb-16 max-w-3xl mx-auto">
<div className="text-center mb-10"><p className="font-georgia text-gold tracking-[0.24em] text-xs uppercase mb-4">Questions fréquentes</p><h2 className="font-georgia font-medium text-3xl md:text-4xl leading-tight">FAQ</h2></div>
          <FAQAccordion />
        


          </div>
        </details>

        <section className="px-6 py-14 text-center border-t border-gold/20">
          <p className="font-georgia text-2xl text-deep mb-1">{offer ? `${money(offer.stepCents)} par mois, à votre rythme` : 'Formation MediumIA · 597 € TTC'}</p>
          <p className="font-georgia text-sm text-mist mb-6">{offer ? `Après une Découverte à ${money(offer.discoveryCents)} · ${offer.regularCount} mensualités puis ${money(offer.finalCents)} · ${money(offer.capCents)} maximum au total, ou en une fois` : 'Paiement sécurisé par carte bancaire ou PayPal.'}</p>
          <button onClick={() => goTo('offre')} className="font-georgia px-8 py-4 rounded-lg bg-deep text-gold font-bold">Rejoindre la formation →</button>
          <div className="mt-8"><button onClick={onBack} className="font-georgia text-sm text-mist hover:text-deep transition-colors">← Retour à MediumIA</button></div>
        </section>
      </main>

      <LegalFooter onNavigate={onNavigate} />
    </div>
  )
}
