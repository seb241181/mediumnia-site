// Les 4 niveaux de la formation, une photo par niveau : de la nuit au plein jour.
const NIVEAUX = [
  { titre: 'Les Fondations', modules: 'Modules 1 à 6', texte: 'Poser l’intention juste, recevoir avant d’interpréter, découvrir votre canal dominant.' },
  { titre: 'La Technique du Canal', modules: 'Modules 7 à 13', texte: 'Ouvrir et fermer le canal, canaliser consciemment, entrer en contact avec les défunts.' },
  { titre: 'Maîtrise et Autonomie', modules: 'Modules 14 à 20', texte: 'Gérer vos émotions, lire les signes, filtrer les informations, approfondir le lien avec vos guides.' },
  { titre: 'L’Art du Médium Maître', modules: 'Modules 21 à 25', texte: 'Canaliser en séance, structurer une lecture et, pour finir, accompagner les vivants.' },
]

// Photos décoratives : le titre du niveau est toujours écrit à côté.
function PhotoNiveau({ rang }) {
  return <img src={`/images/formation/niveau-${rang + 1}.webp`} alt="" width="640" height="853" loading="lazy" decoding="async" className="aspect-[3/4] w-full rounded-t-full border-2 border-[#d9ab4f] object-cover" />
}

// Les quatre photos seules, en frise (bloc Formation de l'accueil).
export function FriseDesPortes({ className = '' }) {
  return <div className={`grid grid-cols-4 gap-2 ${className}`}>{NIVEAUX.map((niveau, rang) => <PhotoNiveau key={niveau.titre} rang={rang} />)}</div>
}

export default function FormationPortes({ onOpen }) {
  return (
    <section className="formation-portes" aria-labelledby="formation-portes-titre">
      <div className="formation-large">
        <h2 id="formation-portes-titre">Quatre portes à franchir, une à la fois</h2>
        <p className="formation-portes__intro">25 modules vous mènent des premières perceptions jusqu’à l’accompagnement des autres.</p>
        <ol className="formation-portes__liste">
          {NIVEAUX.map((niveau, rang) => (
            <li key={niveau.titre}>
              <PhotoNiveau rang={rang} />
              <div>
                <h3>{niveau.titre}</h3>
                <p className="formation-portes__modules">Niveau {rang + 1} · {niveau.modules}</p>
                <p>{niveau.texte}</p>
              </div>
            </li>
          ))}
        </ol>
        <button type="button" onClick={onOpen} className="formation-bouton formation-bouton--clair">Voir le détail des 25 modules</button>
      </div>
    </section>
  )
}
