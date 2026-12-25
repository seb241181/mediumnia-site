import test from 'node:test'
import assert from 'node:assert/strict'

const { calculateOracleAstrology, normalizeOracleProfile, astrologyPromptContext, themeDomain } = await import('../lib/oracleAstrology.js')

const PARIS = { latitude: 48.85, longitude: 2.35, timeZone: 'Europe/Paris', label: 'Paris' }
const THEMES = ['amour', 'travail', 'finances', 'energie', 'direction de vie', 'projet']
const PROFILES = Array.from({ length: 12 }, (_, i) => normalizeOracleProfile({
  fullName: 'Personne Fictive',
  birthDate: `${1950 + i * 4}-${String(1 + ((i * 7) % 12)).padStart(2, '0')}-${String(1 + ((i * 11) % 28)).padStart(2, '0')}`,
  birthTime: `${String((i * 5) % 24).padStart(2, '0')}:30`,
  birthPlace: 'Paris, France',
}))
const at = (iso) => new Date(iso)
const windowsOf = (timing) => [timing.primary, ...timing.alternatives]
const overlap = (a, b) => a.start <= b.end && b.start <= a.end

test('le même jour, l’heure du tirage ne change plus aucune fenêtre', () => {
  PROFILES.forEach((profile, i) => {
    const [morning, evening] = ['2026-12-25T07:00:00Z', '2026-12-25T21:30:00Z'].map((iso) => calculateOracleAstrology(profile, PARIS, at(iso), THEMES[i % 6]).timing)
    assert.deepEqual(morning, evening)
  })
})

test('les fenêtres ne se chevauchent pas, durent de 2 à 13 jours et excluent la Lune', () => {
  PROFILES.forEach((profile, i) => {
    const { timing } = calculateOracleAstrology(profile, PARIS, at('2026-12-25T10:00:00Z'), THEMES[i % 6])
    const favorable = windowsOf(timing)
    favorable.forEach((a, x) => favorable.slice(x + 1).forEach((b) => assert.ok(!overlap(a, b))))
    if (timing.caution) favorable.forEach((a) => assert.ok(!overlap(a, timing.caution)))
    for (const window of [...favorable, timing.caution].filter(Boolean)) {
      const length = (new Date(window.end) - new Date(window.start)) / 86400000 + 1
      assert.ok(length >= 2 && length <= 13, `${length} jours`)
      assert.ok(window.start <= window.peak && window.peak <= window.end)
      assert.ok(window.start > '2026-12-25')
      assert.ok(window.aspects.every((aspect) => aspect.transitPlanet !== 'Lune'))
    }
  })
})

test('l’Ascendant et le Milieu du Ciel comptent dans les aspects', () => {
  const points = PROFILES.flatMap((profile) => calculateOracleAstrology(profile, PARIS, at('2026-12-25T10:00:00Z'), 'travail').aspects.map((a) => a.natalPlanet))
  assert.ok(points.includes('Ascendant'))
  assert.ok(points.includes('Milieu du Ciel'))
})

test('heure inconnue : ni Ascendant, ni maisons, ni Lune natale, et rien n’est inventé', () => {
  const profile = normalizeOracleProfile({ fullName: 'Personne Fictive', birthDate: '1984-05-12', birthTimeUnknown: true, birthTime: '99:99', birthPlace: 'Paris' })
  assert.equal(profile.birthTime, null)
  const astrology = calculateOracleAstrology(profile, PARIS, at('2026-12-25T10:00:00Z'), 'travail')
  assert.equal(astrology.geometry, null)
  assert.ok(astrology.timing.primary)
  assert.ok(astrology.natal.every((planet) => planet.planet !== 'Lune' && planet.house === null))
  assert.ok(astrology.aspects.every((aspect) => !['Lune', 'Ascendant', 'Milieu du Ciel'].includes(aspect.natalPlanet)))
  const prompt = astrologyPromptContext(profile, astrology)
  assert.match(prompt, /heure inconnue/)
  assert.doesNotMatch(prompt, /maison \d|Ascendant :|12:00|undefined|null|NaN/)
})

test('un signe qui change le jour de naissance n’est pas affirmé sans l’heure', () => {
  const profile = normalizeOracleProfile({ fullName: 'Personne Fictive', birthDate: '1984-04-20', birthTimeUnknown: true, birthPlace: 'Paris' })
  const sun = calculateOracleAstrology(profile, PARIS, at('2026-12-25T10:00:00Z'), 'autre').natal[0]
  assert.equal(sun.signUncertain, false)
  const edge = Array.from({ length: 6 }, (_, i) => normalizeOracleProfile({ fullName: 'Personne Fictive', birthDate: `1984-04-${17 + i}`, birthTimeUnknown: true, birthPlace: 'Paris' }))
    .map((p) => calculateOracleAstrology(p, PARIS, at('2026-12-25T10:00:00Z'), 'autre').natal[0].signUncertain)
  assert.equal(edge.filter(Boolean).length, 1)
})

test('sans heure et sans l’avoir signalé, la demande reste refusée', () => {
  for (const birthTime of ['', undefined, '25:00']) {
    assert.throws(() => normalizeOracleProfile({ fullName: 'Personne Fictive', birthDate: '1984-05-12', birthTime, birthPlace: 'Paris' }), /invalid_birth_time/)
  }
})

test('une question libre retrouve son domaine, sinon le calcul reste neutre', () => {
  assert.equal(themeDomain('Dois-je accepter ce poste malgré mon hésitation ?'), 'travail')
  assert.equal(themeDomain('Mon ex va-t-il revenir ?'), 'amour')
  assert.equal(themeDomain('Énergie'), 'energie')
  assert.equal(themeDomain('direction de vie'), 'direction de vie')
  assert.equal(themeDomain('Et maintenant ?'), 'autre')
  assert.equal(themeDomain(null), 'autre')
})
