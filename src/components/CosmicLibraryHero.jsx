import { useRef } from 'react'
import PetitesEnveloppes from './PetitesEnveloppes'
import '../styles/cosmic-library-home.css'
import '../styles/home-simplified.css'

// Hero simplifié : ce qu'est MediumIA et où cliquer, sans tuiles (le menu suffit).
export const COSMIC_HOME_CONFIG = Object.freeze({
  title: 'Sébastien Seguin, médium et formateur.',
  emphasis: 'Médiumnité & guidance, en présence ou en visio.',
  description: 'Bonjour, je suis Sébastien. Je vous accompagne dans vos questionnements avec calme et discernement.',
  primaryAction: 'Prendre rendez-vous',
  secondaryAction: 'Faire connaissance d’abord',
  quizAction: 'Faire mon test gratuitement',
})

const LIGHT_PARTICLES = [
  { x: 9, y: 18, size: 3, delay: -2, duration: 9 },
  { x: 16, y: 51, size: 2, delay: -5, duration: 11 },
  { x: 25, y: 28, size: 4, delay: -7, duration: 13 },
  { x: 34, y: 67, size: 2, delay: -1, duration: 10 },
  { x: 42, y: 13, size: 2, delay: -8, duration: 12 },
  { x: 51, y: 39, size: 3, delay: -4, duration: 14 },
  { x: 59, y: 16, size: 2, delay: -6, duration: 9 },
  { x: 67, y: 64, size: 4, delay: -3, duration: 12 },
  { x: 74, y: 25, size: 2, delay: -9, duration: 15 },
  { x: 82, y: 56, size: 3, delay: -2, duration: 11 },
  { x: 89, y: 20, size: 2, delay: -6, duration: 13 },
  { x: 94, y: 70, size: 3, delay: -4, duration: 10 },
]

function CosmicSphereAtmosphere() {
  return (
    <div className="cosmic-sphere-stage cosmic-reveal cosmic-reveal--sphere" aria-hidden="true">
      <div className="cosmic-sphere-stage__halo" />
      <div className="cosmic-sphere-stage__texture" />
      <div className="cosmic-orbit cosmic-orbit--outer"><span /></div>
      <div className="cosmic-orbit cosmic-orbit--middle"><span /></div>
      <div className="cosmic-orbit cosmic-orbit--inner"><span /></div>
    </div>
  )
}

export default function CosmicLibraryHero({ onOpenPro, onOpenFormation, onOpenOracle, onOpenChronosphere, onOpenReseauDir, onOpenQuiz, onOpenRdv }) {
  const heroRef = useRef(null)

  // Ordered as a path: try for free, go deeper, learn, meet people; the
  // professional space comes last.

  const handlePointerMove = (event) => {
    if (window.matchMedia('(prefers-reduced-motion: reduce), (pointer: coarse)').matches) return
    const bounds = event.currentTarget.getBoundingClientRect()
    const x = ((event.clientX - bounds.left) / bounds.width) - 0.5
    const y = ((event.clientY - bounds.top) / bounds.height) - 0.5
    event.currentTarget.style.setProperty('--scene-x', `${x * -5}px`)
    event.currentTarget.style.setProperty('--scene-y', `${y * -3}px`)
    event.currentTarget.style.setProperty('--sphere-x', `${x * 8}px`)
    event.currentTarget.style.setProperty('--sphere-y', `${y * 5}px`)
    event.currentTarget.style.setProperty('--particle-x', `${x * 12}px`)
    event.currentTarget.style.setProperty('--particle-y', `${y * 8}px`)
  }

  const resetParallax = () => {
    for (const property of ['--scene-x', '--scene-y', '--sphere-x', '--sphere-y', '--particle-x', '--particle-y']) {
      heroRef.current?.style.setProperty(property, '0px')
    }
  }

  return (
    <section
      ref={heroRef}
      className="cosmic-library cosmic-library--simple"
      aria-labelledby="cosmic-home-title"
      onPointerMove={handlePointerMove}
      onPointerLeave={resetParallax}
    >
      <div className="cosmic-library__scene" aria-hidden="true">
        <picture>
          <source media="(max-width: 760px)" srcSet="/images/home/mediumia-cosmic-library-hero-mobile.webp" />
          <img
            src="/images/home/mediumia-cosmic-library-hero.webp"
            alt=""
            width="1672"
            height="941"
            fetchPriority="high"
            decoding="async"
          />
        </picture>
      </div>
      <div className="cosmic-library__depth" aria-hidden="true" />
      <CosmicSphereAtmosphere />
      <div className="cosmic-library__particles" aria-hidden="true">
        {LIGHT_PARTICLES.map((particle) => (
          <span
            key={`${particle.x}-${particle.y}`}
            style={{
              '--particle-left': `${particle.x}%`,
              '--particle-top': `${particle.y}%`,
              '--particle-size': `${particle.size}px`,
              '--particle-delay': `${particle.delay}s`,
              '--particle-duration': `${particle.duration}s`,
            }}
          />
        ))}
      </div>

      <div className="cosmic-library__content">
        <div className="cosmic-library__centerpiece">
          <div className="cosmic-library__brand cosmic-reveal cosmic-reveal--brand">
            <span className="cosmic-library__brand-aura" aria-hidden="true" />
            <img
              src="/images/brand/MEDIUMIA_logo_officiel_transparent_2026-09-12.png"
              alt="MediumIA, consultations et formation à la médiumnité"
              width="1015"
              height="696"
              fetchPriority="high"
              decoding="async"
            />
            <span className="cosmic-library__eye-blink" aria-hidden="true">
              <svg viewBox="0 0 220 108" focusable="false">
                <path className="cosmic-library__eyelid cosmic-library__eyelid--upper" d="M4 54 Q110 -3 216 54 Q110 55 4 54Z" />
                <path className="cosmic-library__eyelid cosmic-library__eyelid--lower" d="M4 54 Q110 111 216 54 Q110 53 4 54Z" />
                <path className="cosmic-library__blink-seam" d="M5 54 Q110 49 215 54" />
              </svg>
            </span>
          </div>

          <div className="cosmic-library__message cosmic-reveal cosmic-reveal--message">
            <h1 id="cosmic-home-title">
              {COSMIC_HOME_CONFIG.title}
              <span>{COSMIC_HOME_CONFIG.emphasis}</span>
            </h1>
            <p>{COSMIC_HOME_CONFIG.description}</p>
            <p className="muse-hero__note">Je ne vous dis pas quoi croire. Je vous transmets ce que je perçois, et vous restez libre de ce que vous en faites.</p>
            <p className="muse-hero__reassurance">Aucune urgence, aucun compte à rebours. Prenez le temps de découvrir.</p>
          </div>

          <figure className="cosmic-library__portrait">
            <img src="/sebastien.jpg" alt="Portrait de Sébastien Seguin" width="600" height="800" fetchPriority="high" decoding="async" />
          </figure>

          <div className="cosmic-library__actions cosmic-reveal cosmic-reveal--actions">
            <a
              className="cosmic-library__primary"
              href="/rdv/sebastien-seguin?src=home-hero"
              onClick={(event) => {
                if (!onOpenRdv || event.metaKey || event.ctrlKey || event.shiftKey) return
                event.preventDefault()
                onOpenRdv('sebastien-seguin', 'home-hero')
              }}
            >
              {COSMIC_HOME_CONFIG.primaryAction}<span aria-hidden="true">→</span>
            </a>
            <a
              className="cosmic-library__secondary"
              href="#rencontrer"
            >
              {COSMIC_HOME_CONFIG.secondaryAction}<span aria-hidden="true">→</span>
            </a>
          </div>
          <a className="muse-hero__formation-link" href="/formation" onClick={(event) => {
            if (!onOpenFormation || event.metaKey || event.ctrlKey || event.shiftKey) return
            event.preventDefault()
            onOpenFormation()
          }}>Découvrir aussi ma formation →</a>
          <a className="muse-hero__formation-link muse-hero__chrono-link" href="#decouvrir">Choisir mes trois étoiles avec ChronoSphère →</a>

          <a
            className="cosmic-library__quiz cosmic-reveal cosmic-reveal--actions"
            href="/quiz-sensibilite"
            onClick={(event) => {
              if (!onOpenQuiz || event.metaKey || event.ctrlKey || event.shiftKey) return
              event.preventDefault()
              onOpenQuiz()
            }}
          >
            <span className="cosmic-library__quiz-eyebrow">✦ LES QUATRE PORTES · TEST GRATUIT</span>
            <strong>Quel est votre canal de perception ?</strong>
            <span className="cosmic-library__quiz-caption">Découvrez votre sensibilité et recevez 3 exercices gratuits.</span>
            <span className="cosmic-library__quiz-cta">{COSMIC_HOME_CONFIG.quizAction}<span aria-hidden="true"> →</span></span>
          </a>
          <PetitesEnveloppes />
        </div>

      </div>
    </section>
  )
}
