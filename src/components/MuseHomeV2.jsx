import { useState } from 'react'
import '../styles/muse-home-v2.css'

function openWith(callback, ...args) {
  return (event) => {
    if (!callback || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    callback(...args)
  }
}

const INTENTIONS = [
  {
    id: 'clarifier',
    title: 'Clarifier une situation',
    description: 'Une question, une période floue, un besoin d’éclairage.',
    recommendation: 'Une consultation avec Sébastien vous laisse le temps de poser ce que vous traversez.',
    action: 'Voir les consultations',
    href: '#consulter',
  },
  {
    id: 'decouvrir',
    title: 'Découvrir, en douceur',
    description: 'Une première approche, à votre rythme et sans engagement.',
    recommendation: 'Le quiz gratuit vous propose un premier pas simple, sans inscription.',
    action: 'Faire le test gratuit',
    href: '/quiz-sensibilite',
  },
  {
    id: 'approfondir',
    title: 'Approfondir mon chemin',
    description: 'Développer mon intuition et mon discernement dans la durée.',
    recommendation: 'La formation présente la méthode de Sébastien et ses exercices guidés.',
    action: 'Découvrir la formation',
    href: '/formation',
  },
]

export function MuseIntent({ onOpenQuiz, onOpenFormation }) {
  const [selected, setSelected] = useState(null)
  const choice = INTENTIONS.find((item) => item.id === selected)
  return (
    <section id="intention" className="muse-section muse-intent" aria-labelledby="muse-intent-title">
      <div className="muse-wrap">
        <p className="muse-kicker">Votre intention</p>
        <h2 id="muse-intent-title">Qu’est-ce qui vous amène&nbsp;?</h2>
        <p className="muse-lead">Vous n’avez pas besoin de connaître toutes les offres. Choisissez simplement ce qui vous parle aujourd’hui.</p>
        <div className="muse-intent__choices" role="group" aria-label="Choisir une intention">
          {INTENTIONS.map((item) => (
            <button type="button" key={item.id} aria-pressed={selected === item.id} onClick={() => setSelected(item.id)}>
              <strong>{item.title}</strong>
              <span>{item.description}</span>
            </button>
          ))}
        </div>
        {choice && (
          <div className="muse-intent__result" role="status">
            <p>{choice.recommendation}</p>
            <a href={choice.href} onClick={choice.id === 'decouvrir' ? openWith(onOpenQuiz) : choice.id === 'approfondir' ? openWith(onOpenFormation) : undefined}>
              {choice.action} <span aria-hidden="true">→</span>
            </a>
          </div>
        )}
      </div>
    </section>
  )
}

export function MusePresence() {
  return (
    <section id="rencontrer" className="muse-section muse-presence" aria-labelledby="muse-presence-title">
      <div className="muse-wrap muse-presence__grid">
        <div>
          <p className="muse-kicker">Rencontrer Sébastien</p>
          <h2 id="muse-presence-title">Une présence avant une prestation.</h2>
          <p className="muse-lead">Je vous accompagne avec une présence attentive pour éclairer ce que vous traversez et explorer les lignes de temps qui peuvent s’ouvrir à vous.</p>
          <blockquote>« La médiumnité, pour moi, commence par l’écoute. Le reste vient après. »</blockquote>
        </div>
        <ul className="muse-presence__values">
          <li><strong>Bienveillance sans complaisance</strong><span>Un cadre calme et confidentiel, où l’on peut entendre aussi ce qui bouscule, toujours avec respect.</span></li>
          <li><strong>À votre rythme</strong><span>Consulter, essayer gratuitement ou revenir plus tard : chaque étape reste votre choix.</span></li>
          <li><strong>Discernement</strong><span>Des trajectoires possibles, jamais un avenir figé. Vous gardez votre libre arbitre.</span></li>
        </ul>
      </div>
      <div className="muse-wrap muse-presence__steps" aria-label="Un parcours en trois temps">
        <span><b>01</b> Faire connaissance</span>
        <span><b>02</b> Consulter ou découvrir</span>
        <span><b>03</b> Approfondir si vous le souhaitez</span>
      </div>
    </section>
  )
}

export function MuseConsultationFormats() {
  const formats = [
    ['En présence', 'Un rendez-vous en cabinet, dans un cadre calme et confidentiel.'],
    ['En visio', 'La même qualité d’échange, où que vous soyez.'],
    ['Guidance par e-mail', 'Une lecture personnelle écrite, à relire à votre rythme.'],
    ['Libération & dégagements', 'Un accompagnement adapté à la prestation et à votre situation.'],
  ]
  return (
    <div className="muse-wrap muse-formats" aria-label="Formats de consultation">
      {formats.map(([title, detail]) => <div key={title}><strong>{title}</strong><p>{detail}</p></div>)}
    </div>
  )
}

export function MuseCreations({ onOpenOracle, onOpenChronosphere }) {
  return (
    <section id="creations" className="muse-section muse-creations" aria-labelledby="muse-creations-title">
      <div className="muse-wrap">
        <p className="muse-kicker">Oracles & ouvrages</p>
        <h2 id="muse-creations-title">Les créations de Sébastien.</h2>
        <p className="muse-lead">Deux oracles nés de ma pratique et des ouvrages pour prolonger l’exploration chez vous, avec discernement.</p>
        <p className="mb-5 font-georgia text-sm"><a className="underline underline-offset-4 font-medium" href="/infos">Infos MediumIA — les dernières nouvelles →</a></p>
        <div className="muse-creations__grid">
          <article>
            <img src="/images/oracle/cover.jpg" alt="Oracle Au-de-l’Âme" loading="lazy" decoding="async" />
            <div><h3>Oracle Au-de-l’Âme</h3><p>Une lecture guidée pour éclairer une question, une période ou un ressenti.</p><a href="/oracle" onClick={openWith(onOpenOracle)}>Découvrir l’oracle →</a></div>
          </article>
          <article>
            <img src="/images/boutique/chronosphere-999.webp" alt="ChronoSphère et Oracle des Lignes de Temps" loading="lazy" decoding="async" />
            <div><h3>Oracle des Lignes de Temps</h3><p>58 cartes pour explorer des trajectoires possibles, sans figer l’avenir.</p><a href="/chronosphere" onClick={openWith(onOpenChronosphere)}>Explorer les lignes de temps →</a></div>
          </article>
          <article>
            <img src="/images/boutique/codex-cover.jpg" alt="Couverture de CODEX — Le Livre de l’Arche" loading="lazy" decoding="async" />
            <div><h3>Les ouvrages</h3><p>Transmission, exercices et discernement, à lire à votre rythme.</p><a href="#boutique">Voir les ouvrages en boutique →</a></div>
          </article>
        </div>
      </div>
    </section>
  )
}

export function MuseLumia() {
  return (
    <section id="lumia" className="muse-section muse-lumia" aria-labelledby="muse-lumia-title">
      <div className="muse-wrap muse-lumia__grid">
        <div className="muse-lumia__cards" aria-hidden="true">
          <img src="/images/oracle/thumbs/12.webp" alt="" loading="lazy" decoding="async" />
          <img src="/images/oracle/thumbs/0.webp" alt="" loading="lazy" decoding="async" />
          <img src="/images/oracle/thumbs/33.webp" alt="" loading="lazy" decoding="async" />
        </div>
        <div className="muse-lumia__text">
          <p className="muse-kicker">Compagne de l’Oracle Au-de-l’Âme</p>
          <h2 id="muse-lumia-title">Lumïa — La Renaissance</h2>
          <p className="muse-lumia__voice">Votre oracle retrouve sa voix.</p>
          <p>Prolongez vos tirages, explorez vos symboles et retrouvez votre espace de guidance.</p>
          <p className="muse-lumia__owners">Déjà propriétaire de l’Oracle Au-de-l’Âme ? Retrouvez Lumïa sans supplément, avec votre adresse e-mail d’achat.</p>
          <a className="muse-button muse-button--gold" href="/lumia">Retrouver Lumïa</a>
        </div>
      </div>
    </section>
  )
}

export function MuseConferences({ onOpenConferences }) {
  return (
    <section id="rencontres" className="muse-section muse-conferences" aria-labelledby="muse-conferences-title">
      <div className="muse-wrap muse-conferences__grid">
        <div><p className="muse-kicker">Conférences & ateliers</p><h2 id="muse-conferences-title">Se rencontrer, aussi, en vrai.</h2></div>
        <div><p>MediumIA ne vit pas qu’en ligne. Conférences et ateliers offrent des temps d’échange direct pour écouter, questionner et pratiquer ensemble.</p><a href="/conferences" onClick={openWith(onOpenConferences)}>Voir les rencontres à venir →</a></div>
      </div>
    </section>
  )
}

export function MuseClosing({ onOpenRdv }) {
  return (
    <>
      <section className="muse-section muse-closing" aria-labelledby="muse-closing-title">
        <div className="muse-wrap">
          <p className="muse-kicker">À votre rythme</p>
          <h2 id="muse-closing-title">J’ouvre des portes. Vous choisissez d’y entrer.</h2>
          <p>Si le moment est juste pour vous, l’agenda est ouvert. Sinon, les expériences gratuites restent là ; revenez quand vous voulez.</p>
          <div className="muse-closing__actions">
            <a className="muse-button muse-button--gold" href="/rdv/sebastien-seguin?src=home-final" onClick={openWith(onOpenRdv, 'sebastien-seguin', 'home-final')}>Réserver une consultation</a>
            <a className="muse-button muse-button--outline" href="#quiz">Découvrir gratuitement</a>
          </div>
        </div>
      </section>
      <nav className="muse-mobile-bar" aria-label="Accès rapides">
        <a href="/rdv/sebastien-seguin?src=home-mobile" onClick={openWith(onOpenRdv, 'sebastien-seguin', 'home-mobile')}>Réserver</a>
        <a href="#quiz">Découvrir gratuitement</a>
      </nav>
    </>
  )
}
