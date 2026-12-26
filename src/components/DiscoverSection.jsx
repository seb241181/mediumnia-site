// ChronoSphère dispose de son propre encadré : on y choisit ses trois étoiles,
// qui restent posées dans le formulaire. Les expériences gratuites (Oracle,
// Défi Intuition et quiz) sont réunies dans QuizInvite.
import { useRef, useState } from 'react'
import ChronosphereSphere from './ChronosphereSphere'
import { CartesPosees } from './CarteLigne'
import { homeNumbers, keepHomeNumbers } from '../lib/chronosphereDraft.js'
import { trackMediumiaMetric } from '../lib/mediumiaMetrics.js'

function openWith(onOpen) {
  return (event) => {
    trackMediumiaMetric('home_door_click', 'home:chronosphere')
    if (!onOpen || event.metaKey || event.ctrlKey || event.shiftKey) return
    event.preventDefault()
    onOpen()
  }
}

function ChronosphereFeature({ onOpen }) {
  const [numbers, setNumbers] = useState(homeNumbers)
  const counted = useRef(numbers.every(Boolean))
  const complete = numbers.every(Boolean)

  function choose(next) {
    setNumbers(next)
    keepHomeNumbers(next)
    if (next.every(Boolean) && !counted.current) {
      counted.current = true
      trackMediumiaMetric('chronosphere_home_cards', 'home')
    }
  }

  return (
    <article
      className="bloc-clair relative overflow-hidden rounded-3xl border border-gold/40 p-6 shadow-[0_18px_45px_rgba(26,21,53,.18)] md:p-10"
    >
      <div className="pointer-events-none absolute -right-16 -top-20 h-56 w-56 rounded-full bg-gold/10 blur-3xl" aria-hidden="true" />
      <div className="relative grid gap-9 lg:grid-cols-[1.1fr_1fr] lg:items-start lg:gap-14">
        <div className="lg:pt-24">
          <p className="font-georgia text-[11px] uppercase tracking-[0.2em] text-gold">ChronoSphère 999</p>
          <h3 className="mt-3 font-georgia text-3xl font-medium leading-tight text-cream md:text-4xl">Où en êtes-vous dans votre cycle&nbsp;?</h3>
          <p className="mt-4 max-w-xl font-georgia text-base leading-relaxed text-cream/80"><strong>Pas un tirage aléatoire du logiciel :</strong> vous choisissez trois étoiles, donc trois cartes de mon Oracle des Lignes de Temps, composé de 58 cartes. ChronoSphère les relie à votre ciel de naissance.</p>
          <div className="mt-6 flex flex-wrap items-center gap-x-6 gap-y-3">
            <a href="/chronosphere" onClick={openWith(onOpen)} className="inline-flex min-h-[48px] items-center rounded-full bg-gold px-7 font-georgia text-base font-bold text-deep transition-colors hover:bg-gold/90">
              Entrer dans ChronoSphère →
            </a>
            <a href="/chronosphere/exemple" className="inline-flex min-h-[44px] items-center font-georgia text-base text-cream underline decoration-gold/60 underline-offset-4">Voir un exemple de lecture</a>
          </div>
          <p className="mt-4 font-georgia text-sm leading-relaxed text-cream/75">Choisir vos étoiles n’engage à rien. La lecture : <span className="whitespace-nowrap">5 € TTC.</span> Pack conseillé : 9,90 € TTC pour 3 tirages.</p>
        </div>

        <div>
          <ChronosphereSphere numbers={numbers} onChange={choose} />
          {numbers.some(Boolean) && <CartesPosees numbers={numbers} />}
          {complete && (
            <div className="text-center">
              <a href="/chronosphere" onClick={openWith(onOpen)} className="inline-flex min-h-[52px] items-center rounded-full bg-gold px-7 font-georgia text-base font-bold text-deep transition-colors hover:bg-gold/90">
                Continuer avec mes trois cartes →
              </a>
            </div>
          )}
        </div>
      </div>
    </article>
  )
}

export default function DiscoverSection({ id = 'decouvrir', onOpenChronosphere }) {
  return (
    <section id={id} className="mx-auto max-w-6xl scroll-mt-28 px-6 pb-16 pt-12" aria-label="ChronoSphère 999">
      <ChronosphereFeature onOpen={onOpenChronosphere} />
    </section>
  )
}
