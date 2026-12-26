import { useEffect, useRef, useState } from 'react'
import { FAMILLES, carte } from '../data/lignesDeTemps.js'
import CarteLigne, { DosCarte } from './CarteLigne'

// Deux cartes montrées par famille, sans leur numéro. Les autres restent de dos :
// on découvre le jeu sans pouvoir choisir sa carte à l'avance.
const MONTREES = { portails: [9, 15], outils: [22, 17], balises: [31, 44], lois: [51, 58] }

// Présente le jeu : 58 cartes, quatre familles.
export default function ChronosphereJeu() {
  const [famille, setFamille] = useState(FAMILLES[2])
  const [choisie, setChoisie] = useState(MONTREES.balises[0])
  const [vue, setVue] = useState(false)
  const sectionRef = useRef(null)
  const rangeeRef = useRef(null)
  const infos = carte(choisie)
  const cachees = famille.a - famille.de + 1 - MONTREES[famille.id].length

  useEffect(() => {
    if (typeof IntersectionObserver === 'undefined') { setVue(true); return undefined }
    const observer = new IntersectionObserver(([entry]) => {
      if (entry.isIntersecting) { setVue(true); observer.disconnect() }
    }, { threshold: 0.25 })
    observer.observe(sectionRef.current)
    return () => observer.disconnect()
  }, [])

  function changerFamille(suivante) {
    setFamille(suivante)
    setChoisie(MONTREES[suivante.id][0])
    rangeeRef.current?.scrollTo({ left: 0 })
  }

  return (
    <section ref={sectionRef} className="jeu-lignes mx-auto mt-8 max-w-4xl" aria-labelledby="jeu-lignes-titre">
      <div className="mx-auto max-w-2xl text-center">
        <p className="font-georgia text-[11px] uppercase tracking-[0.15em] text-gold">Mon Oracle des Lignes de Temps</p>
        <h2 id="jeu-lignes-titre" className="mt-2 font-georgia text-2xl font-medium leading-snug text-deep md:text-3xl">
          58 cartes, chacune avec son image et son message
        </h2>
        <p className="mt-3 font-georgia text-sm leading-relaxed text-deep/80 md:text-base">
          Ces cartes sont déjà écrites : ChronoSphère n’en invente aucune. En voici quelques-unes. Les autres restent de dos, car vous choisissez vos trois nombres à l’intuition, sans voir les cartes.
        </p>
      </div>

      <div className="jeu-lignes__familles" role="group" aria-label="Les quatre familles du jeu">
        {FAMILLES.map((item) => (
          <button key={item.id} type="button" aria-pressed={item.id === famille.id} onClick={() => changerFamille(item)} className="jeu-lignes__famille">
            {item.nom}
            <span>{item.a - item.de + 1} cartes</span>
          </button>
        ))}
      </div>

      <div className="jeu-lignes__fiche">
        <CarteLigne key={choisie} numero={choisie} grande visible={vue} className="jeu-lignes__grande" />
        <div className="jeu-lignes__texte" aria-live="polite">
          <p className="font-georgia text-[11px] uppercase tracking-[0.13em] text-gold">{famille.nom}</p>
          <h3 className="mt-1 font-georgia text-xl font-medium leading-tight text-deep md:text-2xl">{infos.nom}</h3>
          {infos.astre && <p className="mt-1 font-georgia text-sm text-mist">Reliée à : {infos.astre}</p>}
          {infos.phrase
            ? <p className="mt-3 font-georgia text-base italic leading-relaxed text-deep md:text-lg">« {infos.phrase} »</p>
            : <p className="mt-3 font-georgia text-sm leading-relaxed text-deep/80">Son message, son geste et son décret se dévoilent quand elle sort dans un tirage.</p>}
          <p className="mt-3 font-georgia text-sm leading-relaxed text-deep/80">{famille.sens}</p>
        </div>
      </div>

      <div ref={rangeeRef} className="jeu-lignes__rangee" role="group" aria-label={`Cartes de la famille ${famille.nom}`}>
        {MONTREES[famille.id].map((numero, index) => (
          <button key={numero} type="button" aria-pressed={numero === choisie} aria-label={`Voir la carte ${carte(numero).nom}`} onClick={() => setChoisie(numero)} className="jeu-lignes__petite" style={{ '--rang': index }}>
            <CarteLigne numero={numero} visible={vue} />
          </button>
        ))}
        {Array.from({ length: cachees }, (_, index) => <DosCarte key={index} className="jeu-lignes__dos" />)}
        <p className="sr-only">{cachees} autres cartes de cette famille restent de dos.</p>
      </div>
    </section>
  )
}
