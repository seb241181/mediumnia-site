import { useEffect, useRef, useState } from 'react'
import { CARTES, FAMILLES, carte } from '../data/lignesDeTemps.js'
import CarteLigne from './CarteLigne'

// Présente le jeu : 58 cartes, quatre familles, chacune avec son image et son nom.
export default function ChronosphereJeu() {
  const [famille, setFamille] = useState(FAMILLES[2])
  const [choisie, setChoisie] = useState(31)
  const [vue, setVue] = useState(false)
  const sectionRef = useRef(null)
  const rangeeRef = useRef(null)
  const infos = carte(choisie)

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
    setChoisie(suivante.de)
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
          Ces cartes sont déjà écrites : chacune a son nom, son message et son geste. ChronoSphère n’en invente aucune. Quand vous choisissez un nombre, vous retournez la carte qui le porte.
        </p>
      </div>

      <div className="jeu-lignes__familles" role="group" aria-label="Les quatre familles du jeu">
        {FAMILLES.map((item) => (
          <button key={item.id} type="button" aria-pressed={item.id === famille.id} onClick={() => changerFamille(item)} className="jeu-lignes__famille">
            {item.nom}
            <span>{item.de} à {item.a}</span>
          </button>
        ))}
      </div>

      <div className="jeu-lignes__fiche">
        <CarteLigne key={choisie} numero={choisie} grande visible={vue} className="jeu-lignes__grande" />
        <div className="jeu-lignes__texte" aria-live="polite">
          <p className="font-georgia text-[11px] uppercase tracking-[0.13em] text-gold">Carte {infos.numero} · {famille.nom}</p>
          <h3 className="mt-1 font-georgia text-xl font-medium leading-tight text-deep md:text-2xl">{infos.nom}</h3>
          {infos.astre && <p className="mt-1 font-georgia text-sm text-mist">Reliée à : {infos.astre}</p>}
          {infos.phrase
            ? <p className="mt-3 font-georgia text-base italic leading-relaxed text-deep md:text-lg">« {infos.phrase} »</p>
            : <p className="mt-3 font-georgia text-sm leading-relaxed text-deep/80">Son message, son geste et son décret se dévoilent quand elle sort dans un tirage.</p>}
          <p className="mt-3 font-georgia text-sm leading-relaxed text-deep/80">{famille.sens}</p>
        </div>
      </div>

      <div ref={rangeeRef} className="jeu-lignes__rangee" role="group" aria-label={`Cartes de la famille ${famille.nom}`}>
        {CARTES.slice(famille.de - 1, famille.a).map((item, index) => (
          <button key={item.numero} type="button" aria-pressed={item.numero === choisie} aria-label={`Voir la carte ${item.numero}, ${item.nom}`} onClick={() => setChoisie(item.numero)} className="jeu-lignes__petite" style={{ '--rang': index }}>
            <CarteLigne numero={item.numero} visible={vue} />
          </button>
        ))}
      </div>
    </section>
  )
}
