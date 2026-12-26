// Les 4 niveaux de la formation, dessinés comme quatre portes : de la nuit étoilée au plein jour.
const PORTES = [
  { titre: 'Les Fondations', modules: 'Modules 1 à 6', texte: 'Poser l’intention juste, recevoir avant d’interpréter, découvrir votre canal dominant.', ciel: ['#0c1433', '#2f4585'], halo: '#cfdcff', sol: '#1b2751' },
  { titre: 'La Technique du Canal', modules: 'Modules 7 à 13', texte: 'Ouvrir et fermer le canal, canaliser consciemment, entrer en contact avec les défunts.', ciel: ['#27306f', '#8d84c4'], halo: '#fff1c9', sol: '#4a4b8c' },
  { titre: 'Maîtrise et Autonomie', modules: 'Modules 14 à 20', texte: 'Gérer vos émotions, lire les signes, filtrer les informations, approfondir le lien avec vos guides.', ciel: ['#7a6bb0', '#f3b98a'], halo: '#ffe9bd', sol: '#a9799b' },
  { titre: 'L’Art du Médium Maître', modules: 'Modules 21 à 25', texte: 'Canaliser en séance, structurer une lecture et, pour finir, accompagner les vivants.', ciel: ['#f0b562', '#fff3cf'], halo: '#ffffff', sol: '#dfa650' },
]

const ETOILES = [[52, 62, 1.6], [70, 104, 1], [88, 48, 1.2], [140, 74, 1.7], [152, 118, 1], [60, 142, 1.3], [118, 36, 1], [146, 150, 1.3]]

function Scene({ rang }) {
  if (rang === 0) return ( // Croissant de lune et porte entrouverte
    <>
      {ETOILES.map(([x, y, r]) => <circle key={`${x}-${y}`} cx={x} cy={y} r={r} fill="#fff" />)}
      <path d="M124 70a20 20 0 1 0 14 34 25 25 0 0 1-14-34Z" fill="#fff4d2" />
      <path d="M96 236V172a14 14 0 0 1 28 0v64Z" fill="#fff0c0" />
      <path d="M96 236V172a14 14 0 0 1 14-14l-3 12v72Z" fill="#c08a2c" />
      <path d="M96 236h28l34 40H74Z" fill="#ffe9a8" opacity=".5" />
    </>
  )
  if (rang === 1) return ( // Colonne de lumière reçue par le cœur
    <>
      {ETOILES.slice(0, 5).map(([x, y, r]) => <circle key={`${x}-${y}`} cx={x} cy={y} r={r} fill="#fff" opacity=".8" />)}
      <path d="M90 20h20l14 216H76Z" fill="#fff6d6" opacity=".5" />
      <path d="M96 20h8l5 216H91Z" fill="#fffdf3" opacity=".9" />
      {[26, 40, 54].map((r) => <circle key={r} cx="100" cy="158" r={r} fill="none" stroke="#ffe9b0" strokeWidth="1.4" opacity={1.15 - r / 60} />)}
      <path d="M100 178c-20-13-25-24-17-32 6-6 14-3 17 4 3-7 11-10 17-4 8 8 3 19-17 32Z" fill="#c98a22" stroke="#fff3c9" strokeWidth="2" />
    </>
  )
  if (rang === 2) return ( // L'œil et ses orbites
    <>
      <circle cx="100" cy="132" r="56" fill="#fff0c8" opacity=".38" />
      <ellipse cx="100" cy="132" rx="62" ry="22" fill="none" stroke="#fff4d5" strokeWidth="1.5" transform="rotate(-24 100 132)" />
      <ellipse cx="100" cy="132" rx="62" ry="22" fill="none" stroke="#fff4d5" strokeWidth="1.5" transform="rotate(24 100 132)" />
      <path d="M56 132c22-28 66-28 88 0-22 28-66 28-88 0Z" fill="#fffaf0" stroke="#b77a12" strokeWidth="2.5" />
      <circle cx="100" cy="132" r="16" fill="#26376f" />
      <circle cx="100" cy="132" r="7" fill="#0c1433" />
      <circle cx="106" cy="126" r="4" fill="#fff" />
      <circle cx="156" cy="106" r="4" fill="#fff4d5" /><circle cx="44" cy="106" r="3" fill="#fff4d5" />
    </>
  )
  return ( // Le soleil levé, deux personnes face à face
    <>
      {Array.from({ length: 16 }, (_, i) => <path key={i} d="M98.6 128 100 28l1.4 100Z" fill="#fff" opacity=".85" transform={`rotate(${i * 22.5} 100 138)`} />)}
      <circle cx="100" cy="138" r="42" fill="#fff" opacity=".55" />
      <circle cx="100" cy="138" r="29" fill="#fffdf2" />
      <g fill="#33305f">
        <circle cx="72" cy="180" r="10" /><path d="M54 246c0-34 5-52 18-52s19 16 19 52Z" />
        <circle cx="128" cy="180" r="10" /><path d="M109 246c0-36 6-52 19-52s18 18 18 52Z" />
      </g>
      <path d="M88 212q12 9 24 0" fill="none" stroke="#33305f" strokeWidth="6" strokeLinecap="round" />
    </>
  )
}

function Porte({ rang, ciel, halo, sol }) {
  const id = `porte-${rang}`
  return (
    <svg viewBox="0 0 200 270" aria-hidden="true" focusable="false">
      <defs>
        <linearGradient id={`${id}-ciel`} x1="0" y1="0" x2="0" y2="1"><stop offset="0" stopColor={ciel[0]} /><stop offset="1" stopColor={ciel[1]} /></linearGradient>
        <radialGradient id={`${id}-halo`} cx=".5" cy=".8" r=".62"><stop offset="0" stopColor={halo} stopOpacity=".75" /><stop offset="1" stopColor={halo} stopOpacity="0" /></radialGradient>
        <linearGradient id={`${id}-or`} x1="0" y1="0" x2="1" y2="0"><stop offset="0" stopColor="#f6dfa0" /><stop offset=".5" stopColor="#c8922f" /><stop offset="1" stopColor="#8f5f12" /></linearGradient>
        <clipPath id={`${id}-arche`}><path d="M30 250V102a70 70 0 0 1 140 0v148Z" /></clipPath>
      </defs>
      <path d="M12 256V102a88 88 0 0 1 176 0v154Z" fill="#fffdf8" />
      <path d="M170 250V102a70 70 0 0 0-70-70V14a88 88 0 0 1 88 88v154h-18Z" fill="#e9e0cd" />
      <path d="M12 256V102a88 88 0 0 1 176 0v154" fill="none" stroke={`url(#${id}-or)`} strokeWidth="2" />
      <g clipPath={`url(#${id}-arche)`}>
        <rect x="30" y="30" width="140" height="222" fill={`url(#${id}-ciel)`} />
        <rect x="30" y="30" width="140" height="222" fill={`url(#${id}-halo)`} />
        <path d="M30 236h140v16H30Z" fill={sol} />
        <Scene rang={rang} />
      </g>
      <path d="M30 250V102a70 70 0 0 1 140 0v148" fill="none" stroke={`url(#${id}-or)`} strokeWidth="5" />
      <path d="M4 250h192v10H4Z" fill="#fffdf8" /><path d="M4 258h192v8H4Z" fill="#e2d6bd" />
      <path d="M4 250h192" stroke={`url(#${id}-or)`} strokeWidth="2" />
    </svg>
  )
}

// Les quatre portes seules, en frise (bloc Formation de l'accueil).
export function FriseDesPortes({ className = '' }) {
  return <div className={`grid grid-cols-4 items-end gap-2 ${className}`}>{PORTES.map((porte, rang) => <Porte key={porte.titre} rang={rang} {...porte} />)}</div>
}

export default function FormationPortes({ onOpen }) {
  return (
    <section className="formation-portes" aria-labelledby="formation-portes-titre">
      <div className="formation-large">
        <h2 id="formation-portes-titre">Quatre portes à franchir, une à la fois</h2>
        <p className="formation-portes__intro">25 modules vous mènent des premières perceptions jusqu’à l’accompagnement des autres.</p>
        <ol className="formation-portes__liste">
          {PORTES.map((porte, rang) => (
            <li key={porte.titre}>
              <Porte rang={rang} {...porte} />
              <div>
                <h3>{porte.titre}</h3>
                <p className="formation-portes__modules">Niveau {rang + 1} · {porte.modules}</p>
                <p>{porte.texte}</p>
              </div>
            </li>
          ))}
        </ol>
        <button type="button" onClick={onOpen} className="formation-bouton formation-bouton--clair">Voir le détail des 25 modules</button>
      </div>
    </section>
  )
}
