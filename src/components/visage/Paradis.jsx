import { bilanParadis } from '../../lib/paradisInterieur.js'
import { BOUTON, LIEN } from './styles.js'

export function AccueilParadis({ onCommencer, onTexte, onRetour }) {
  return (
    <main className="mx-auto max-w-md px-6 pb-16 pt-6">
      <button type="button" onClick={onRetour} className={LIEN}>Le Visage de votre Guide</button>
      <div className="vg-astre mx-auto mt-4" aria-hidden="true"><span /></div>
      <h1 className="mt-4 text-center font-georgia text-3xl font-medium leading-tight text-deep">Mon paradis intérieur</h1>
      <p className="mt-3 text-center font-georgia text-lg leading-relaxed text-mist [text-wrap:balance]">Fermez les yeux et laissez la voix vous guider vers un lieu à vous. Vous y déposez ce qui pèse, à votre rythme.</p>
      <button type="button" onClick={onCommencer} className={`${BOUTON} mt-7`}>Commencer la séance</button>
      <p className="mt-3 text-center font-georgia text-sm leading-relaxed text-mist">Environ 15 minutes, avec des écouteurs si possible.<br />Une phrase est pour vous ? Touchez l’écran.</p>
      <p className="mt-8 text-center font-georgia text-xs leading-relaxed text-mist/90">Un moment pour se poser. Cette séance ne remplace pas un soin. À ne pas faire en conduisant, ni pendant une période difficile.</p>
      <p className="mt-8 text-center"><button type="button" onClick={onTexte} className={LIEN}>Lire le texte de la séance</button></p>
    </main>
  )
}

export function BilanParadis({ reponses, onRefaire, onSoin }) {
  const { recit, droits } = bilanParadis(reponses)
  return (
    <main className="mx-auto max-w-md px-6 pb-16 pt-10 text-center">
      <h1 className="font-georgia text-3xl font-medium text-deep">Votre paradis intérieur</h1>
      <div className="mt-5 space-y-2 font-georgia text-lg leading-relaxed text-deep [text-wrap:balance]">
        {recit.length || droits.length ? recit.map((p) => <p key={p}>{p}</p>) : <p>Vous avez laissé passer les questions, et c’est juste aussi. Le chemin vers ce lieu reste le vôtre.</p>}
      </div>
      {droits.length > 0 && (
        <section className="mt-7 rounded-2xl border border-gold/60 bg-white px-5 py-6">
          <h2 className="font-georgia text-base font-bold text-[#8a6a1f]">{droits.length > 1 ? 'Vos phrases à garder' : 'Votre phrase à garder'}</h2>
          {droits.map((d) => <p key={d} className="mt-3 font-georgia text-xl leading-snug text-deep [text-wrap:balance]">{d}</p>)}
        </section>
      )}
      <p className="mt-7 font-georgia text-lg leading-relaxed text-mist [text-wrap:balance]">Une main sur votre cœur, un souffle, et vous pouvez y revenir.</p>
      <button type="button" onClick={onRefaire} className={`${BOUTON} mt-7`}>Refaire la séance</button>
      <p className="mt-6"><button type="button" onClick={onSoin} className={LIEN}>Une image difficile est venue ?</button></p>
    </main>
  )
}
