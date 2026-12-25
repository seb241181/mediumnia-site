// Longitudes des astres vues depuis la Terre, avec le même moteur que le serveur
// (lib/oracleAstrology.js). Le moteur n'est chargé que lorsqu'une date est saisie.
export const ASTRES = [
  ['soleil', 'Soleil', 'Sun'], ['lune', 'Lune', 'Moon'], ['mercure', 'Mercure', 'Mercury'], ['venus', 'Vénus', 'Venus'], ['mars', 'Mars', 'Mars'],
  ['jupiter', 'Jupiter', 'Jupiter'], ['saturne', 'Saturne', 'Saturn'], ['uranus', 'Uranus', 'Uranus'], ['neptune', 'Neptune', 'Neptune'], ['pluton', 'Pluton', 'Pluto'],
].map(([id, nom, corps]) => ({ id, nom, corps }))

export const SIGNES = ['Bélier', 'Taureau', 'Gémeaux', 'Cancer', 'Lion', 'Vierge', 'Balance', 'Scorpion', 'Sagittaire', 'Capricorne', 'Verseau', 'Poissons']

const HEURE = 3600000
const tour = (deg) => ((deg % 360) + 360) % 360
export const signe = (longitude) => SIGNES[Math.floor(tour(longitude) / 30) % 12]

let moteur = null
export function chargerMoteur() {
  moteur ||= import('astronomy-engine')
    .then((module) => (module.GeoVector ? module : module.default))
    .catch((error) => { moteur = null; throw error })
  return moteur
}

export function longitudes(astronomie, date) {
  return Object.fromEntries(ASTRES.map(({ id, corps }) => [id, tour(corps === 'Moon'
    ? astronomie.EclipticGeoMoon(date).lon
    : astronomie.Ecliptic(astronomie.GeoVector(corps, date, true)).elon)]))
}

// Date complète et plausible, sinon null (la saisie passe par « 0019-05-12 »).
export function instantNaissance(jour, heure) {
  const morceaux = /^(\d{4})-(\d{2})-(\d{2})$/.exec(jour || '')
  if (!morceaux) return null
  const [h, m] = /^\d{2}:\d{2}/.test(heure || '') ? heure.split(':').map(Number) : [12, 0]
  const [annee, mois, date] = morceaux.slice(1).map(Number)
  const instant = new Date(annee, mois - 1, date, h, m)
  if (annee < 1900 || instant.getMonth() !== mois - 1 || instant > new Date()) return null
  return instant
}

// Le lieu, donc le fuseau, n'est pas encore connu ici : le signe du Soleil n'est
// affirmé que s'il reste le même quel que soit le pays de naissance.
export function signeSolaire(astronomie, instant, heureConnue) {
  const marge = (heureConnue ? 14 : 26) * HEURE
  const [avant, apres] = [-marge, marge].map((ecart) => signe(longitudes(astronomie, new Date(instant.getTime() + ecart)).soleil))
  return avant === apres ? { signe: avant } : { entre: [avant, apres] }
}

const ASPECTS = [[60, 'doux'], [90, 'tendu'], [120, 'doux'], [180, 'tendu']]
export function aspects(positions, orbe = 5) {
  const liste = Object.entries(positions)
  return liste.flatMap(([a, x], index) => liste.slice(index + 1).flatMap(([b, y]) => {
    const ecart = Math.abs(tour(x - y + 180) - 180)
    const trouve = ASPECTS.find(([angle]) => Math.abs(ecart - angle) <= orbe)
    return trouve ? [{ a, b, type: trouve[1] }] : []
  }))
}

// Décale vers le centre les astres trop proches pour qu'ils restent tous visibles.
export function etages(positions, ecartMin = 13) {
  const poses = []
  for (const [id, longitude] of Object.entries(positions).sort((x, y) => x[1] - y[1])) {
    const pris = poses.filter((pose) => Math.abs(tour(pose.longitude - longitude + 180) - 180) < ecartMin).map((pose) => pose.etage)
    poses.push({ id, longitude, etage: [0, 1, 2, 3].find((etage) => !pris.includes(etage)) ?? 3 })
  }
  return Object.fromEntries(poses.map(({ id, etage }) => [id, etage]))
}
