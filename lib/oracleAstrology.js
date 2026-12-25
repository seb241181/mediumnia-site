import { createRequire } from 'node:module'
import { computeAngles, computeHouses } from './astroHouses.js'

const require = createRequire(import.meta.url)
const Astronomy = require('astronomy-engine')

const SIGNS = [
  'Bélier', 'Taureau', 'Gémeaux', 'Cancer', 'Lion', 'Vierge',
  'Balance', 'Scorpion', 'Sagittaire', 'Capricorne', 'Verseau', 'Poissons',
]

const PLANETS = [
  { name: 'Soleil', body: Astronomy.Body.Sun, canRetrograde: false },
  { name: 'Lune', body: Astronomy.Body.Moon, canRetrograde: false },
  { name: 'Mercure', body: Astronomy.Body.Mercury, canRetrograde: true },
  { name: 'Vénus', body: Astronomy.Body.Venus, canRetrograde: true },
  { name: 'Mars', body: Astronomy.Body.Mars, canRetrograde: true },
  { name: 'Jupiter', body: Astronomy.Body.Jupiter, canRetrograde: true },
  { name: 'Saturne', body: Astronomy.Body.Saturn, canRetrograde: true },
  { name: 'Uranus', body: Astronomy.Body.Uranus, canRetrograde: true },
  { name: 'Neptune', body: Astronomy.Body.Neptune, canRetrograde: true },
  { name: 'Pluton', body: Astronomy.Body.Pluto, canRetrograde: true },
]

const ASPECTS = [
  { name: 'conjonction', angle: 0 },
  { name: 'sextile', angle: 60 },
  { name: 'carré', angle: 90 },
  { name: 'trigone', angle: 120 },
  { name: 'opposition', angle: 180 },
]

const TIMING_ASPECT_SCORES = {
  trigone: 2,
  sextile: 1.5,
  conjonction: 0.25,
  carré: -1.6,
  opposition: -1.8,
}

const DEFAULT_PLANET_WEIGHTS = {
  Soleil: 1,
  Mercure: 1,
  Vénus: 1,
  Mars: 1,
  Jupiter: 1.2,
  Saturne: 1,
  Uranus: 0.8,
  Neptune: 0.75,
  Pluton: 0.85,
}

const THEME_PLANET_WEIGHTS = {
  travail: { Mercure: 1.4, Mars: 1.35, Jupiter: 1.55, Saturne: 1.3, Soleil: 1.1 },
  projet: { Mercure: 1.3, Mars: 1.45, Jupiter: 1.5, Saturne: 1.2, Soleil: 1.15, Uranus: 1.05 },
  finances: { Vénus: 1.5, Jupiter: 1.55, Mercure: 1.25, Saturne: 1.2 },
  amour: { Vénus: 1.6, Mars: 1.25, Jupiter: 1.25, Soleil: 1.05 },
  relation: { Vénus: 1.5, Mercure: 1.25, Mars: 1.1, Jupiter: 1.2 },
  energie: { Mars: 1.55, Soleil: 1.4, Jupiter: 1.2, Saturne: 1.05 },
  'direction de vie': { Soleil: 1.35, Jupiter: 1.45, Saturne: 1.3, Uranus: 1.15, Pluton: 1.15 },
}

const NATAL_POINT_WEIGHTS = {
  Soleil: 1.25,
  Lune: 1.15,
  Mercure: 1.1,
  Vénus: 1.1,
  Mars: 1.1,
  Jupiter: 1,
  Saturne: 1,
  Uranus: 0.9,
  Neptune: 0.9,
  Pluton: 0.9,
  Ascendant: 1.15,
  'Milieu du Ciel': 1.15,
}

// Question libre (« Dois-je accepter ce poste ? ») : on reconnaît le domaine pour
// que les planètes liées à ce domaine comptent autant que si le thème avait été
// choisi dans la liste. Sans mot reconnu, les poids neutres restent appliqués.
const THEME_KEYWORDS = [
  ['finances', /\b(argent|financ\w*|dettes?|credits?|salaires?|revenus?|investi\w*|epargne|budget|heritage|achat|acheter|vendre|vente)\b/],
  ['travail', /\b(travail\w*|emplois?|postes?|boulot|metiers?|carriere|patron|collegues?|entretien|embauche|demission\w*|licenci\w*|reconversion|profession\w*|cdi|cdd|retraite)\b/],
  ['amour', /\b(amour\w*|couple|mariage|marier|epouser|divorce\w*|separation|separer|rupture|conjoint\w*|mari|femme|copain|copine|compagn\w*|sentiments?|celibat\w*|ex|rencontre\w*)\b/],
  ['relation', /\b(relations?|famille|familial\w*|amis?|amies?|amitie|mere|pere|fils|fille|enfants?|soeur|frere|parents?|conflits?)\b/],
  ['projet', /\b(projets?|entreprise|creer|creation|lancer|lancement|livre|ecrire|demenage\w*|maison|voyages?|etudes?|formation|examen|concours)\b/],
  ['energie', /\b(energie|fatigue\w*|epuise\w*|vitalite|motivation|confiance)\b/],
  ['direction de vie', /\b(direction|sens|vie|chemin|mission|avenir|choix)\b/],
]

export function themeDomain(theme) {
  const text = String(theme || '').toLowerCase().normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/œ/g, 'oe')
  const listed = Object.keys(THEME_PLANET_WEIGHTS).find((key) => key === text.trim())
  if (listed) return listed
  return THEME_KEYWORDS.find(([, pattern]) => pattern.test(text))?.[0] || 'autre'
}

function cleanText(value, max = 120) {
  return String(value || '').trim().replace(/\s+/g, ' ').slice(0, max)
}

function normalizeAngle(value) {
  return ((Number(value) % 360) + 360) % 360
}

function signedAngleDelta(from, to) {
  return ((normalizeAngle(to) - normalizeAngle(from) + 540) % 360) - 180
}

function forwardDistance(from, to) {
  return (normalizeAngle(to) - normalizeAngle(from) + 360) % 360
}

function angularSeparation(a, b) {
  return Math.abs(signedAngleDelta(a, b))
}

function zonedParts(date, timeZone) {
  const formatter = new Intl.DateTimeFormat('en-CA', {
    timeZone,
    year: 'numeric',
    month: '2-digit',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
    second: '2-digit',
    hourCycle: 'h23',
  })

  const out = {}
  for (const part of formatter.formatToParts(date)) {
    if (part.type !== 'literal') out[part.type] = part.value
  }
  return {
    year: Number(out.year),
    month: Number(out.month),
    day: Number(out.day),
    hour: Number(out.hour),
    minute: Number(out.minute),
    second: Number(out.second),
  }
}

function localDateTimeToUtc(dateValue, timeValue, timeZone) {
  const [year, month, day] = dateValue.split('-').map(Number)
  const [hour, minute] = timeValue.split(':').map(Number)
  const desired = { year, month, day, hour, minute, second: 0 }
  const desiredAsUtc = Date.UTC(year, month - 1, day, hour, minute, 0)
  let guess = desiredAsUtc

  for (let i = 0; i < 4; i += 1) {
    const actual = zonedParts(new Date(guess), timeZone)
    const actualAsUtc = Date.UTC(
      actual.year,
      actual.month - 1,
      actual.day,
      actual.hour,
      actual.minute,
      actual.second,
    )
    const correction = desiredAsUtc - actualAsUtc
    guess += correction
    if (Math.abs(correction) < 1000) break
  }

  const result = new Date(guess)
  const check = zonedParts(result, timeZone)
  const matches = ['year', 'month', 'day', 'hour', 'minute'].every((key) => check[key] === desired[key])
  if (!matches) throw new Error('birth_datetime_timezone_mismatch')
  return result
}

export function normalizeOracleProfile(raw) {
  const fullName = cleanText(raw?.fullName, 120)
  const birthDate = cleanText(raw?.birthDate, 10)
  const birthTimeUnknown = raw?.birthTimeUnknown === true
  const birthTime = birthTimeUnknown ? null : cleanText(raw?.birthTime, 5)
  const birthPlace = cleanText(raw?.birthPlace, 160)

  if (fullName.length < 2) throw new Error('invalid_full_name')
  if (!/^\d{4}-\d{2}-\d{2}$/.test(birthDate)) throw new Error('invalid_birth_date')
  if (!birthTimeUnknown && !/^([01]\d|2[0-3]):[0-5]\d$/.test(birthTime)) throw new Error('invalid_birth_time')
  if (birthPlace.length < 2) throw new Error('invalid_birth_place')

  const [year, month, day] = birthDate.split('-').map(Number)
  const dateCheck = new Date(Date.UTC(year, month - 1, day))
  if (
    dateCheck.getUTCFullYear() !== year ||
    dateCheck.getUTCMonth() + 1 !== month ||
    dateCheck.getUTCDate() !== day ||
    year < 1900 ||
    year > new Date().getUTCFullYear()
  ) {
    throw new Error('invalid_birth_date')
  }

  return { fullName, birthDate, birthTime, birthTimeUnknown, birthPlace }
}

function longitudeFor(body, date) {
  if (body === Astronomy.Body.Moon) {
    return normalizeAngle(Astronomy.EclipticGeoMoon(date).lon)
  }
  const vector = Astronomy.GeoVector(body, date, true)
  return normalizeAngle(Astronomy.Ecliptic(vector).elon)
}

function zodiacPosition(longitude) {
  const lon = normalizeAngle(longitude)
  const signIndex = Math.floor(lon / 30) % 12
  const withinSign = lon % 30
  const degree = Math.floor(withinSign)
  const minute = Math.floor((withinSign - degree) * 60)
  return {
    longitude: Number(lon.toFixed(4)),
    sign: SIGNS[signIndex],
    degree,
    minute,
    label: `${degree}°${String(minute).padStart(2, '0')} ${SIGNS[signIndex]}`,
  }
}

function planetarySnapshot(date) {
  const before = new Date(date.getTime() - 12 * 60 * 60 * 1000)
  const after = new Date(date.getTime() + 12 * 60 * 60 * 1000)

  return PLANETS.map((planet) => {
    const longitude = longitudeFor(planet.body, date)
    let retrograde = false
    if (planet.canRetrograde) {
      const motion = signedAngleDelta(longitudeFor(planet.body, before), longitudeFor(planet.body, after))
      retrograde = motion < 0
    }
    return {
      planet: planet.name,
      ...zodiacPosition(longitude),
      retrograde,
    }
  })
}

function nearestAspect(separation) {
  let best = null
  for (const aspect of ASPECTS) {
    const orb = Math.abs(separation - aspect.angle)
    if (!best || orb < best.orb) best = { ...aspect, orb }
  }
  return best
}

function majorTransitAspects(natal, transits, limit = 12) {
  const aspects = []
  for (const transit of transits) {
    for (const natalPlanet of natal) {
      const separation = angularSeparation(transit.longitude, natalPlanet.longitude)
      const aspect = nearestAspect(separation)
      const luminary = ['Soleil', 'Lune'].includes(transit.planet) || ['Soleil', 'Lune'].includes(natalPlanet.planet)
      const maxOrb = luminary ? 5 : 3.5
      if (aspect.orb <= maxOrb) {
        aspects.push({
          transitPlanet: transit.planet,
          aspect: aspect.name,
          natalPlanet: natalPlanet.planet,
          orb: Number(aspect.orb.toFixed(2)),
        })
      }
    }
  }

  return aspects
    .sort((a, b) => a.orb - b.orb)
    .slice(0, limit)
}

function julianDayFromDate(date) {
  return date.getTime() / 86400000 + 2440587.5
}

function normalizeHouseCusps(rawCusps) {
  if (!Array.isArray(rawCusps)) throw new Error('houses_unavailable')
  const cusps = rawCusps
    .map((cusp, index) => ({
      house: Number(cusp?.house ?? index + 1),
      longitude: normalizeAngle(cusp?.longitude),
    }))
    .filter((cusp) => cusp.house >= 1 && cusp.house <= 12 && Number.isFinite(cusp.longitude))
    .sort((a, b) => a.house - b.house)

  if (cusps.length !== 12) throw new Error('houses_unavailable')
  return cusps.map((cusp) => ({ ...cusp, ...zodiacPosition(cusp.longitude) }))
}

function houseForLongitude(longitude, cusps) {
  const lon = normalizeAngle(longitude)
  for (let i = 0; i < 12; i += 1) {
    const start = cusps[i].longitude
    const end = cusps[(i + 1) % 12].longitude
    const span = forwardDistance(start, end)
    const distance = forwardDistance(start, lon)
    if (distance < span || Math.abs(distance - span) < 0.00001) return cusps[i].house
  }
  return 1
}

function chartGeometry(birthUtc, location) {
  const jdUT = julianDayFromDate(birthUtc)
  const args = {
    jdUT,
    lat: location.latitude,
    lng: location.longitude,
  }
  const anglesRaw = computeAngles(args)
  const housesRaw = computeHouses({ ...args, system: 'placidus' })
  const cusps = normalizeHouseCusps(housesRaw?.cusps)
  const ascLongitude = normalizeAngle(anglesRaw?.ascendant?.longitude)
  const mcLongitude = normalizeAngle(anglesRaw?.mc?.longitude)

  if (!Number.isFinite(ascLongitude) || !Number.isFinite(mcLongitude)) {
    throw new Error('angles_unavailable')
  }

  return {
    houseSystem: String(housesRaw?.system || 'placidus'),
    ascendant: zodiacPosition(ascLongitude),
    mc: zodiacPosition(mcLongitude),
    cusps,
  }
}

function planetWeight(theme, planet) {
  const themed = THEME_PLANET_WEIGHTS[theme] || {}
  return themed[planet] || DEFAULT_PLANET_WEIGHTS[planet] || 1
}

function timingContribution(aspect, theme) {
  if (aspect.transitPlanet === 'Lune') return 0
  const base = TIMING_ASPECT_SCORES[aspect.aspect] || 0
  const transitWeight = planetWeight(theme, aspect.transitPlanet)
  const natalWeight = NATAL_POINT_WEIGHTS[aspect.natalPlanet] || 1
  const orbFactor = Math.max(0.2, 1 - Math.min(aspect.orb, 5) / 5)
  return base * transitWeight * natalWeight * orbFactor
}

function dateKey(date, timeZone) {
  const parts = zonedParts(date, timeZone)
  return `${parts.year}-${String(parts.month).padStart(2, '0')}-${String(parts.day).padStart(2, '0')}`
}

// La Lune est retirée AVANT de chercher les aspects : elle avance de 13° par jour
// et prenait sinon la place d'aspects lents dans la liste, ce qui déplaçait les
// fenêtres selon l'heure du tirage. Aucun plafond ici : tous les aspects comptent.
function scoreFutureDay(natal, date, theme) {
  const transits = planetarySnapshot(date).filter((planet) => planet.planet !== 'Lune')
  const aspects = majorTransitAspects(natal, transits, Infinity)
    .map((aspect) => ({ ...aspect, contribution: Number(timingContribution(aspect, theme).toFixed(3)) }))

  const score = aspects.reduce((sum, aspect) => sum + aspect.contribution, 0)
  return {
    date,
    score: Number(score.toFixed(3)),
    aspects: aspects.sort((a, b) => Math.abs(b.contribution) - Math.abs(a.contribution)),
  }
}

function selectDistinctPeaks(days, direction = 'max', count = 3, minGapDays = 14) {
  const sorted = [...days].sort((a, b) => direction === 'max' ? b.score - a.score : a.score - b.score)
  const selected = []
  for (const candidate of sorted) {
    const separated = selected.every((picked) => Math.abs(candidate.date - picked.date) >= minGapDays * 86400000)
    if (separated) selected.push(candidate)
    if (selected.length >= count) break
  }
  return selected
}

const WINDOW_MIN_SIDE_DAYS = 1
const WINDOW_MAX_SIDE_DAYS = 6

// La fenêtre dure tant que le climat reste au moins à 60 % de l'intensité du pic,
// entre 1 et 6 jours de chaque côté : deux fenêtres de même nature (pics espacés de
// 14 jours au moins) ne peuvent donc jamais se chevaucher.
function timingWindowFromPeak(peak, days, timeZone, sign = 1) {
  const index = days.indexOf(peak)
  const intensity = peak.score * sign
  const holds = (day, distance) => day && (distance <= WINDOW_MIN_SIDE_DAYS || (intensity > 0 && day.score * sign >= intensity * 0.6))
  let first = index
  let last = index
  while (index - first < WINDOW_MAX_SIDE_DAYS && holds(days[first - 1], index - first + 1)) first -= 1
  while (last - index < WINDOW_MAX_SIDE_DAYS && holds(days[last + 1], last - index + 1)) last += 1
  return {
    start: dateKey(days[first].date, timeZone),
    peak: dateKey(peak.date, timeZone),
    end: dateKey(days[last].date, timeZone),
    aspects: supportingAspects(peak, sign).slice(0, 4).map(({ contribution, ...aspect }) => aspect),
  }
}

// Les aspects cités en premier sont ceux qui expliquent la fenêtre : les appuis
// pour une fenêtre porteuse, les tensions pour une zone de prudence.
function supportingAspects(peak, sign) {
  return [
    ...peak.aspects.filter((aspect) => aspect.contribution * sign > 0),
    ...peak.aspects.filter((aspect) => aspect.contribution * sign <= 0),
  ]
}

// Midi au lieu de naissance, chaque jour : le résultat ne dépend plus de l'heure
// à laquelle la personne lance son tirage.
function noonOfDay(drawDate, offset, timeZone) {
  const day = dateKey(new Date(drawDate.getTime() + offset * 86400000), timeZone)
  try {
    return localDateTimeToUtc(day, '12:00', timeZone)
  } catch {
    return new Date(`${day}T12:00:00Z`)
  }
}

function calculateFutureTiming(natal, drawDate, theme, timeZone, horizonDays = 120) {
  const days = []
  for (let offset = 1; offset <= horizonDays; offset += 1) {
    days.push(scoreFutureDay(natal, noonOfDay(drawDate, offset, timeZone), theme))
  }

  const bestPeaks = selectDistinctPeaks(days, 'max', 3)
  const challengePeak = selectDistinctPeaks(days, 'min', 1)[0] || null
  const best = bestPeaks[0] || null
  const clearlySupportive = Boolean(best && best.score > 0.35)

  return {
    horizonDays,
    basis: 'transits-majeurs-vers-natal-sans-lune',
    quality: clearlySupportive ? 'porteuse' : 'relative',
    primary: best ? timingWindowFromPeak(best, days, timeZone) : null,
    alternatives: bestPeaks.slice(1).map((peak) => timingWindowFromPeak(peak, days, timeZone)),
    caution: challengePeak && challengePeak.score < -0.35
      ? timingWindowFromPeak(challengePeak, days, timeZone, -1)
      : null,
  }
}

// Heure inconnue : positions du jour à midi, sans Ascendant, Milieu du Ciel ni
// maisons. La Lune natale (jusqu'à 7° d'incertitude) est laissée de côté, et un
// signe qui change ce jour-là n'est pas affirmé.
function natalWithoutBirthTime(profile, location, noonUtc) {
  const edge = (time) => {
    try {
      return planetarySnapshot(localDateTimeToUtc(profile.birthDate, time, location.timeZone))
    } catch {
      return null
    }
  }
  const start = edge('00:00')
  const end = edge('23:59')
  return planetarySnapshot(noonUtc)
    .map((planet, index) => ({
      ...planet,
      house: null,
      signUncertain: Boolean((start && start[index].sign !== planet.sign) || (end && end[index].sign !== planet.sign)),
    }))
    .filter((planet) => planet.planet !== 'Lune')
}

export function calculateOracleAstrology(profile, location, drawDate = new Date(), theme = 'autre') {
  const timeKnown = !profile.birthTimeUnknown
  const birthUtc = localDateTimeToUtc(
    profile.birthDate,
    timeKnown ? profile.birthTime : '12:00',
    location.timeZone,
  )
  const geometry = timeKnown ? chartGeometry(birthUtc, location) : null
  const natal = timeKnown
    ? planetarySnapshot(birthUtc).map((planet) => ({
      ...planet,
      house: houseForLongitude(planet.longitude, geometry.cusps),
    }))
    : natalWithoutBirthTime(profile, location, birthUtc)
  const transits = planetarySnapshot(drawDate).map((planet) => ({
    ...planet,
    natalHouse: geometry ? houseForLongitude(planet.longitude, geometry.cusps) : null,
  }))
  // L'heure exacte est demandée pour l'Ascendant et le Milieu du Ciel : ils
  // comptent donc comme points natals, au même titre que les planètes.
  const natalPoints = geometry
    ? [...natal, { planet: 'Ascendant', ...geometry.ascendant }, { planet: 'Milieu du Ciel', ...geometry.mc }]
    : natal
  const aspects = majorTransitAspects(natalPoints, transits)
  const timing = calculateFutureTiming(natalPoints, drawDate, themeDomain(theme), location.timeZone)

  return {
    birthTimeKnown: timeKnown,
    birthUtc: birthUtc.toISOString(),
    drawUtc: drawDate.toISOString(),
    location,
    geometry,
    natal,
    transits,
    aspects,
    timing,
  }
}

function aspectList(aspects) {
  return aspects.length
    ? aspects.map((a) => `${a.transitPlanet} ${a.aspect} ${a.natalPlanet} natal — orbe ${a.orb}°`).join(' ; ')
    : 'aucun aspect majeur dominant retenu'
}

function timingPromptLines(timing) {
  if (!timing?.primary) return 'Aucune fenêtre future exploitable n’a été calculée.'

  const primaryLabel = timing.quality === 'porteuse'
    ? 'Fenêtre prioritaire astrologiquement plus porteuse'
    : 'Fenêtre relative de moindre tension dans l’horizon calculé'
  const lines = [
    `Horizon calculé : ${timing.horizonDays} jours à compter du tirage.`,
    `${primaryLabel} : du ${timing.primary.start} au ${timing.primary.end} — pic calculé le ${timing.primary.peak}.`,
    `Appuis calculés au pic : ${aspectList(timing.primary.aspects)}.`,
  ]

  timing.alternatives.forEach((window, index) => {
    lines.push(`Alternative ${index + 1} : du ${window.start} au ${window.end} — pic ${window.peak} — ${aspectList(window.aspects)}.`)
  })

  if (timing.caution) {
    lines.push(`Zone de prudence : du ${timing.caution.start} au ${timing.caution.end} — pic de tension ${timing.caution.peak} — ${aspectList(timing.caution.aspects)}.`)
  }

  return lines.join('\n')
}

export function astrologyPromptContext(profile, astrology) {
  const timeKnown = Boolean(astrology.geometry)
  const natalLines = astrology.natal
    .map((p) => {
      const position = p.signUncertain ? 'change de signe ce jour-là (signe à ne pas affirmer)' : timeKnown ? p.label : p.sign
      return `${p.planet}: ${position}${p.retrograde ? ' rétrograde' : ''}${timeKnown ? ` — maison ${p.house}` : ''}`
    })
    .join('\n')
  const transitLines = astrology.transits
    .map((p) => `${p.planet}: ${p.label}${p.retrograde ? ' rétrograde' : ''}${timeKnown ? ` — traverse la maison natale ${p.natalHouse}` : ''}`)
    .join('\n')
  const aspectLines = astrology.aspects.length
    ? astrology.aspects.map((a) => `${a.transitPlanet} ${a.aspect} ${a.natalPlanet} natal — orbe ${a.orb}°`).join('\n')
    : 'Aucun aspect majeur retenu dans les orbes internes de cette version.'
  const geometryBlock = timeKnown
    ? `ANGLES ET MAISONS CALCULES — SYSTEME ${astrology.geometry.houseSystem.toUpperCase()}\nAscendant : ${astrology.geometry.ascendant.label}\nMilieu du Ciel : ${astrology.geometry.mc.label}\n${astrology.geometry.cusps.map((c) => `Maison ${c.house}: ${c.label}`).join('\n')}`
    : 'ANGLES ET MAISONS — NON CALCULES\nL’heure de naissance est inconnue de la personne. Aucun Ascendant, aucun Milieu du Ciel, aucune maison et aucune Lune natale ne sont disponibles : ne les cite pas, ne les estime pas et ne reproche pas leur absence. Tu peux signaler une seule fois, en une courte phrase, que la lecture s’appuie sur les planètes du jour de naissance.'
  const timingLines = timingPromptLines(astrology.timing)

  return `IDENTITE DE LECTURE\nPrénom / nom : ${profile.fullName}\nNaissance locale : ${profile.birthDate}${timeKnown ? ` à ${profile.birthTime}` : ' (heure inconnue)'}\nLieu déclaré : ${profile.birthPlace}\nLieu résolu : ${astrology.location.label}\nCoordonnées calculées : ${astrology.location.latitude.toFixed(5)}, ${astrology.location.longitude.toFixed(5)}\nFuseau IANA calculé : ${astrology.location.timeZone}${timeKnown ? `\nInstant natal converti en UTC : ${astrology.birthUtc}` : ''}\nInstant exact du tirage en UTC : ${astrology.drawUtc}\n\n${geometryBlock}\n\nPOSITIONS NATALES CALCULEES\n${natalLines}\n\nCIEL DU TIRAGE CALCULE\n${transitLines}\n\nASPECTS TRANSIT → NATAL RETENUS\n${aspectLines}\n\nFENETRES FUTURES CALCULEES — TIMING SYMBOLIQUE\n${timingLines}`
}
