// Blocs complémentaires de l'accueil : quiz gratuit et découverte de l'Arche.
// Les anciennes sections éditoriales restent exclues de la page d'accueil.
import { trackMediumiaMetric } from '../lib/mediumiaMetrics.js'

function openWith(onOpen, metric) {
  return (event) => {
    if (metric) trackMediumiaMetric('home_door_click', `home:${metric}`)
    if (!onOpen || event.metaKey || event.ctrlKey || event.shiftKey) return
    event.preventDefault()
    onOpen()
  }
}

// Une seule porte d'entrée gratuite. Fond clair : le bleu est réservé aux offres
// payantes, et « Gratuit » se lit avant le titre (demande de Sébastien, 22/12/2026).
export function QuizInvite({ onOpenQuiz, onOpenOracle }) {
  return (
    <section id="quiz" className="mx-auto max-w-6xl scroll-mt-28 px-6 pt-16" aria-labelledby="quiz-invite-title">
      <article className="rounded-3xl border-2 border-gold/60 bg-white p-7 shadow-[0_16px_44px_rgba(26,21,53,.08)] md:p-10 lg:p-12">
        <div className="grid gap-9 lg:grid-cols-[1.25fr_1fr] lg:gap-14">
          <div className="flex flex-col items-start justify-center">
            <p className="font-georgia text-5xl font-medium leading-none md:text-6xl" style={{ color: '#8a5608' }}>Gratuit</p>
            <h2 id="quiz-invite-title" className="mt-4 font-georgia text-3xl font-medium leading-tight text-deep md:text-4xl">
              Quel est votre canal de perception&nbsp;?
            </h2>
            <p className="mt-4 max-w-xl font-georgia text-base leading-relaxed text-mist md:text-lg">
              Vous sentez, vous voyez, vous entendez ou vous savez&nbsp;? Quatre situations pour explorer vos habitudes de perception.
            </p>
            <a
              href="/quiz-sensibilite"
              onClick={openWith(onOpenQuiz, 'quiz')}
              className="mt-6 inline-flex min-h-[52px] items-center rounded-full bg-gold px-8 font-georgia text-base font-bold text-deep transition-colors hover:bg-gold/90"
            >
              Faire le test →
            </a>
            <p className="mt-3 font-georgia text-sm text-deep">Rien à payer, pas d’inscription, résultat immédiat.</p>
          </div>

          <div className="lg:self-center">
            <p className="font-georgia text-lg font-medium text-deep">Également offerts</p>
            <ul className="mt-3 divide-y divide-gold/25 border-y border-gold/25">
              <li>
                <a href="/oracle" onClick={openWith(onOpenOracle, 'oracle')} className="group flex min-h-[68px] items-center gap-4 py-3">
                  <span className="flex-1">
                    <span className="block font-georgia text-lg font-medium text-deep">Tirage test offert</span>
                    <span className="block font-georgia text-sm text-mist">Trois cartes de l’Oracle et une première lecture.</span>
                  </span>
                  <span className="text-gold transition-transform group-hover:translate-x-1" aria-hidden="true">→</span>
                </a>
              </li>
              <li>
                <a href="/defi-intuition" className="group flex min-h-[68px] items-center gap-4 py-3">
                  <span className="flex-1">
                    <span className="block font-georgia text-lg font-medium text-deep">Exercice d’intuition du jour</span>
                    <span className="block font-georgia text-sm text-mist">Cinq cartes, une étoile à retrouver, deux minutes.</span>
                  </span>
                  <span className="text-gold transition-transform group-hover:translate-x-1" aria-hidden="true">→</span>
                </a>
              </li>
              <li>
                <a href="/commencer" className="group flex min-h-[68px] items-center gap-4 py-3">
                  <span className="flex-1">
                    <span className="block font-georgia text-lg font-medium text-deep">Mes 3 exercices par e-mail</span>
                    <span className="block font-georgia text-sm text-mist">Pour commencer à pratiquer ma méthode.</span>
                  </span>
                  <span className="text-gold transition-transform group-hover:translate-x-1" aria-hidden="true">→</span>
                </a>
              </li>
            </ul>
          </div>
        </div>
      </article>
    </section>
  )
}

export function PathLadder({ onOpenQuiz, onOpenFormation, onOpenReseauForm }) {
  const steps = [
    {
      label: 'Explorer', price: 'Gratuit', title: 'Découvrir votre sensibilité',
      text: 'Quiz, Défi Intuition ou tirage offert.',
      links: [
        { label: 'Le quiz', href: '/quiz-sensibilite', onOpen: onOpenQuiz, metric: 'quiz' },
        { label: 'Défi Intuition', href: '/defi-intuition' },
        { label: 'Tirage offert', href: '/oracle#tirage-gratuit' },
      ],
    },
    {
      label: 'Pratiquer', price: 'Gratuit', title: '3 exercices par e-mail',
      text: 'Trois exercices issus de la Formation.',
      links: [{ label: 'Recevoir les exercices', href: '/formation#formation-exercices-gratuits' }],
    },
    {
      label: 'Commencer', price: '29 €', title: 'La Découverte',
      text: 'Module 1, exercices et 30 jours avec MediumIA.',
      links: [{ label: 'Voir la Découverte', href: '/formation', onOpen: onOpenFormation, metric: 'formation' }],
    },
    {
      label: 'Se former', price: 'Formation complète', title: '25 modules · 84 exercices',
      text: '4 niveaux pour aller jusqu’à une pratique autonome.',
      links: [{ label: 'Découvrir la Formation', href: '/formation', onOpen: onOpenFormation, metric: 'formation' }],
    },
    {
      label: 'Transmettre', price: 'Praticiens', title: 'Rejoindre le Réseau',
      text: 'Présenter votre pratique dans le Réseau MediumIA.',
      links: [{ label: 'Rejoindre le réseau', href: '/reseau/rejoindre', onOpen: onOpenReseauForm, metric: 'reseau' }],
    },
  ]

  return (
    <section id="chemin" className="mx-auto max-w-6xl scroll-mt-28 px-6 pt-16" aria-labelledby="chemin-title">
      <div className="max-w-2xl">
        <p className="font-georgia text-xs uppercase tracking-[0.24em] text-gold">Votre chemin</p>
        <h2 id="chemin-title" className="mt-3 font-georgia text-3xl font-medium leading-tight text-deep md:text-4xl">Avancez simplement, à votre rythme.</h2>
      </div>
      <ol className="mt-10 grid gap-4 md:grid-cols-5">
        {steps.map((step, index) => {
          const paid = step.label === 'Commencer' || step.label === 'Se former'
          return (
          <li
            key={step.label}
            className={`flex flex-col rounded-3xl border border-gold/30 p-6 shadow-[0_10px_28px_rgba(26,21,53,.09)] ${paid ? 'on-dark' : 'bg-white/80'}`}
            style={paid ? { background: 'linear-gradient(145deg,#1A1535,#243762)' } : undefined}
          >
            <div className="flex items-baseline justify-between gap-2">
              <p className="font-georgia text-[11px] uppercase tracking-[0.18em] text-gold">{index + 1} · {step.label}</p>
            </div>
            <p className={`mt-1 font-georgia text-xs ${paid ? 'text-cream/75' : 'text-mist'}`}>{step.price}</p>
            <h3 className={`mt-3 font-georgia text-lg font-medium leading-snug ${paid ? 'text-cream' : 'text-deep'}`}>{step.title}</h3>
            <p className={`mt-2 flex-1 font-georgia text-sm leading-relaxed ${paid ? 'text-cream/80' : 'text-mist'}`}>{step.text}</p>
            <ul className="mt-4 space-y-1.5">
              {step.links.map((link) => (
                <li key={link.label}>
                  <a href={link.href} onClick={openWith(link.onOpen, link.metric)} className={`font-georgia text-sm font-bold transition-colors ${paid ? 'text-gold hover:text-cream' : 'text-deep hover:text-gold'}`}>
                    {link.label} →
                  </a>
                </li>
              ))}
            </ul>
          </li>
          )
        })}
      </ol>
    </section>
  )
}
