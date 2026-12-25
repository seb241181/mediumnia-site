// Position des planètes autour du Soleil pour une date : éléments moyens J2000
// et équation du centre. Quelques degrés de précision, largement assez pour un
// schéma ; les lectures, elles, utilisent les calculs complets du serveur.
const J2000 = Date.UTC(2000, 0, 1, 12)
const JOUR = 86400000

const ORBITES = {
  mercure: [252.25, 149472.674, 0.2056, 77.46],
  venus: [181.98, 58517.815, 0.0068, 131.6],
  terre: [100.46, 35999.373, 0.0167, 102.94],
  mars: [355.45, 19140.303, 0.0934, 336.06],
  jupiter: [34.4, 3034.746, 0.0484, 14.73],
  saturne: [49.95, 1222.494, 0.0539, 92.6],
  uranus: [313.24, 428.482, 0.0473, 170.95],
  neptune: [304.88, 218.459, 0.0086, 44.96],
  pluton: [238.93, 145.208, 0.2488, 224.07],
}

const rad = (deg) => (deg * Math.PI) / 180
const tour = (deg) => ((deg % 360) + 360) % 360

export function longitude(astre, date) {
  const jours = (date.getTime() - J2000) / JOUR
  if (astre === 'lune') return tour(218.316 + 13.176396 * jours + 6.289 * Math.sin(rad(134.963 + 13.064993 * jours)))
  const [l0, vitesse, e, perihelie] = ORBITES[astre]
  const moyenne = l0 + (vitesse * jours) / 36525
  const m = rad(moyenne - perihelie)
  const centre = (2 * e - e ** 3 / 4) * Math.sin(m) + 1.25 * e ** 2 * Math.sin(2 * m) + (13 / 12) * e ** 3 * Math.sin(3 * m)
  return tour(moyenne + (centre * 180) / Math.PI)
}

// Schéma : le Soleil au centre, une orbite par planète, distances non à l'échelle.
export const RAYONS = { mercure: 9, venus: 14, terre: 20, mars: 26, jupiter: 31.5, saturne: 36.5, uranus: 41, neptune: 44.5, pluton: 48 }

export function positions(date) {
  const points = Object.entries(RAYONS).map(([astre, rayon]) => {
    const angle = rad(longitude(astre, date))
    return { astre, x: 50 + Math.cos(angle) * rayon, y: 50 - Math.sin(angle) * rayon }
  })
  const terre = points.find((point) => point.astre === 'terre')
  const angle = rad(longitude('lune', date))
  return [{ astre: 'soleil', x: 50, y: 50 }, ...points, { astre: 'lune', x: terre.x + Math.cos(angle) * 3.4, y: terre.y - Math.sin(angle) * 3.4 * 1.1 }]
}
