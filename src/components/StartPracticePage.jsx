import { FormationExerciseLead } from './FormationPage'
import LegalFooter from './LegalFooter'

export default function StartPracticePage({ onBack, onNavigate }) {
  return (
    <div className="min-h-screen bg-cream text-deep font-georgia">
      <header className="mx-auto flex max-w-6xl items-center justify-between gap-4 px-6 py-6">
        <a href="/" onClick={(event) => { if (!event.metaKey && !event.ctrlKey && !event.shiftKey && !event.altKey) { event.preventDefault(); onBack() } }} className="text-xl font-bold tracking-widest">MEDIUMIA</a>
        <span className="text-sm">Avec Sébastien Seguin</span>
      </header>
      <main>
        <section className="mx-auto max-w-3xl px-6 pb-6 pt-10 md:pt-16">
          <p className="text-sm uppercase tracking-[0.18em] text-mist">Votre première expérience · offerte</p>
          <h1 className="mt-5 text-4xl font-medium leading-tight md:text-5xl">Explorez votre sensibilité.<br />Cultivez votre discernement.</h1>
          <p className="mt-6 text-lg leading-relaxed text-mist">Trois exercices guidés pour poser votre intention, observer vos perceptions et prendre du recul sur leur interprétation. Commencez chez vous, à votre rythme.</p>
          <p className="mt-3 text-sm text-mist">Sans paiement · 3 e-mails seulement · désinscription à tout moment</p>
          <div className="mt-6 rounded-xl border border-gold/30 bg-white/70 p-5">
            <h2 className="text-xl font-medium">Quel est votre canal de perception ?</h2>
            <p className="mt-2 text-sm leading-relaxed text-mist">Explorez vos habitudes de perception avec notre quiz gratuit. Résultat immédiat, sans inscription. Ce questionnaire exploratoire ne mesure pas un don.</p>
            <a href="/quiz-sensibilite" className="mt-3 inline-flex min-h-[44px] items-center font-bold underline underline-offset-4">Faire le test de sensibilité →</a>
          </div>
          <div className="mt-10 border-l-2 border-gold pl-5">
            <h2 className="text-xl font-medium">Une transmission issue de ma pratique</h2>
            <p className="mt-3 text-base leading-relaxed text-mist">Je suis Sébastien Seguin, médium et créateur de MediumIA. Je vous propose de découvrir mon approche par l’expérience : accueillir ce qui se présente, le noter simplement, puis l’examiner avec discernement.</p>
          </div>
        </section>
        <FormationExerciseLead />
        <section className="mx-auto max-w-3xl px-6 py-12" aria-labelledby="start-next-title">
          <h2 id="start-next-title" className="text-2xl font-medium">Et ensuite ? Vous choisissez.</h2>
          <p className="mt-4 text-base leading-relaxed text-mist">Les trois exercices sont gratuits et ne vous engagent à aucun achat. Si cette manière de pratiquer vous correspond, vous pourrez poursuivre avec la Découverte à 29 € : le Module 1 complet, ses exercices, son carnet de pratique et un assistant IA facultatif pendant 30 jours.</p>
          <p className="mt-4 text-base leading-relaxed text-mist">La formation complète comprend 25 modules et 84 exercices pour 597 € TTC. Les 29 € de la Découverte sont déduits si vous choisissez ensuite le paiement complet. L’assistant IA accompagne votre pratique ; il peut se tromper et ne certifie pas vos perceptions.</p>
          <a href="/formation#formation-decouverte" className="mt-5 inline-flex min-h-[48px] items-center text-base font-bold underline underline-offset-4">Voir la Découverte à 29 €</a>
        </section>
      </main>
      <LegalFooter onNavigate={onNavigate} />
    </div>
  )
}
