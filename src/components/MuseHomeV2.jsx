import '../styles/muse-home-v2.css'
import { trackMediumiaMetric } from '../lib/mediumiaMetrics.js'
import { ORACLE_TOTAL_LABEL } from '../lib/oracleOffer.js'

function openWith(callback, ...args) {
  return (event) => {
    if (!callback || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return
    event.preventDefault()
    callback(...args)
  }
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
      <a className="muse-gift" href="/cartes-cadeaux?offre=consultation" onClick={() => trackMediumiaMetric('gift_home_click', 'home')}>
        <span><strong>Offrir une consultation</strong>Une carte cadeau à imprimer ou envoyée à la date de votre choix. Valable 12 mois.</span>
        <span className="muse-gift__cta">Choisir ma carte →</span>
      </a>
    </div>
  )
}

export function MuseLumia({ onOpenOracle }) {
  const openOracle = (event) => {
    trackMediumiaMetric('oracle_box_home_click', 'home')
    openWith(onOpenOracle)(event)
  }
  return (
    <section id="lumia" className="muse-section muse-lumia" aria-labelledby="muse-lumia-title">
      <div className="muse-wrap muse-lumia__grid">
        <div className="muse-lumia__cards" aria-hidden="true">
          <img src="/images/oracle/thumbs/12.webp" alt="" loading="lazy" decoding="async" />
          <img src="/images/oracle/thumbs/0.webp" alt="" loading="lazy" decoding="async" />
          <img src="/images/oracle/thumbs/33.webp" alt="" loading="lazy" decoding="async" />
        </div>
        <div className="muse-lumia__text">
          <p className="muse-kicker">Ma création originale</p>
          <h2 id="muse-lumia-title">Oracle Au-de-l’Âme</h2>
          <p className="muse-lumia__voice">Il ne prédit pas. Il révèle.</p>
          <p>45 cartes pour ouvrir votre intuition. L’accès à Lumïa, qui accompagne vos tirages, est compris.</p>
          <p className="muse-lumia__price"><strong>{ORACLE_TOTAL_LABEL}</strong> livraison comprise, en France métropolitaine</p>
          <a className="muse-button muse-button--gold" href="/oracle" onClick={openOracle}>Découvrir le coffret</a>
          <p className="muse-lumia__owners">Vous avez déjà le jeu ? <a href="/lumia">Retrouver Lumïa · La Renaissance</a></p>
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
        <div><p>MediumIA ne vit pas qu’en ligne. Conférences et ateliers offrent des temps d’échange direct pour écouter, questionner et pratiquer ensemble.</p><a href="/conferences" onClick={openWith(onOpenConferences)}>Voir les conférences →</a><br /><a href="/ateliers?src=accueil">Les ateliers reviennent en 2027 : ça vous dit ? →</a></div>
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
