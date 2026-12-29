import { BOUTON, BOUTON_CLAIR, LIEN } from './styles.js'

// Seul, les yeux fermés, une image difficile peut venir : la question est posée
// avant la séance, et l'aide est visible après un arrêt en douceur.
const Liste = ({ lignes }) => (
  <ul className="mt-5 space-y-2.5 rounded-2xl border border-gold/30 bg-white px-5 py-4 font-georgia text-lg leading-snug text-deep">
    {lignes.map((l) => <li key={l} className="flex gap-3"><span className="text-gold" aria-hidden="true">✦</span><span>{l}</span></li>)}
  </ul>
)

export function Avant({ onCommencer, onSoin, onRetour }) {
  return (
    <main className="mx-auto max-w-md px-6 pb-16 pt-6">
      <button type="button" onClick={onRetour} className={LIEN}>Retour</button>
      <h1 className="mt-5 text-center font-georgia text-3xl font-medium text-deep">Avant de commencer</h1>
      <p className="mt-3 text-center font-georgia text-lg leading-relaxed text-mist [text-wrap:balance]">Êtes-vous dans l’une de ces situations&nbsp;?</p>
      <Liste lignes={['Une dépression, des angoisses fortes ou un deuil très récent', 'Un trouble psychique suivi par un médecin, ou une épilepsie', 'Vous avez moins de 18\u00a0ans']} />
      <button type="button" onClick={onCommencer} className={`${BOUTON} mt-6`}>Non, je commence</button>
      <button type="button" onClick={onSoin} className={`${BOUTON_CLAIR} mt-3`}>Oui, ou j’hésite</button>
      <p className="mt-5 text-center font-georgia text-base leading-relaxed text-mist">Pendant la séance, <strong>laissez le doigt appuyé</strong> sur l’écran&nbsp;: la voix s’arrête et vous ramène en douceur.</p>
    </main>
  )
}

function Aide() {
  return (
    <div className="mt-6 rounded-2xl border border-gold/60 bg-white px-5 py-5 text-center font-georgia text-deep">
      <p className="text-lg leading-snug">Des idées noires, ou besoin de parler maintenant&nbsp;?</p>
      <a href="tel:3114" className={`${BOUTON} mt-4 block`}>Appeler le 3114</a>
      <p className="mt-3 text-base text-mist">Gratuit, jour et nuit, partout en France.</p>
      <p className="mt-3 text-base leading-relaxed">En danger tout de suite&nbsp;: <a href="tel:15" className="font-bold underline underline-offset-4">15</a>&nbsp;ou&nbsp;<a href="tel:112" className="font-bold underline underline-offset-4">112</a></p>
    </div>
  )
}

export function Soin({ apres = false, onRetour }) {
  return (
    <main className="mx-auto max-w-md px-6 pb-16 pt-10">
      <h1 className="text-center font-georgia text-3xl font-medium text-deep">{apres ? 'Prenez votre temps' : 'Prenez soin de vous d’abord'}</h1>
      <p className="mt-4 text-center font-georgia text-lg leading-relaxed text-mist">{apres
        ? 'Une image difficile peut venir quand on ferme les yeux. Ce n’est ni un message, ni un signe.'
        : 'Merci de votre sincérité. Sans personne à vos côtés, des images difficiles peuvent remonter. Ce n’est pas le bon moment pour cette séance, et ce n’est pas une faiblesse.'}</p>
      <Liste lignes={apres
        ? ['Buvez un peu d’eau, bougez, regardez dehors', 'Appelez une personne de confiance', 'Si cela pèse encore, parlez-en à votre médecin']
        : ['Parlez-en à votre médecin, ou à la personne qui vous suit', 'Appelez une personne de confiance', 'La séance vous attendra, quand vous irez mieux']} />
      <Aide />
      <p className="mt-8 text-center"><button type="button" onClick={onRetour} className={LIEN}>Retour à l’accueil</button></p>
    </main>
  )
}

export function Apaiser({ enPause, onEcouter, onContinuer, onReprendre }) {
  return (
    <main className="vg-calme fixed inset-0 z-[90] flex select-none flex-col items-center justify-center overflow-y-auto bg-cream px-8 text-center">
      <span className="vg-astre" aria-hidden="true"><span /></span>
      <h1 className="mt-8 font-georgia text-3xl font-medium text-deep">On s’arrête ici</h1>
      <p className="mt-3 max-w-xs font-georgia text-lg leading-relaxed text-mist">Ouvrez les yeux. Sentez vos pieds au sol. Regardez autour de vous.</p>
      <button type="button" onClick={enPause ? onEcouter : onContinuer} className={`${BOUTON} mt-8 max-w-xs`}>{enPause ? 'Écouter la voix' : 'J’ai ouvert les yeux'}</button>
      {enPause && <button type="button" onClick={onContinuer} className={`${LIEN} mt-6`}>Continuer sans la voix</button>}
      <button type="button" onClick={onReprendre} className={`${LIEN} mt-6`}>C’était une erreur, reprendre la séance</button>
    </main>
  )
}
