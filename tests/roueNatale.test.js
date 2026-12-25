import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { ASTRES, aspects, chargerMoteur, etages, instantNaissance, longitudes, signe, signeSolaire } from '../src/lib/cielNatal.js'
import { calculateOracleAstrology } from '../lib/oracleAstrology.js'

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8')
const lyon = { label: 'Lyon, France', latitude: 45.764, longitude: 4.8357, timeZone: 'Europe/Paris' }

test('la roue place les astres exactement comme le calcul de la lecture', async () => {
  const astronomie = await chargerMoteur()
  const theme = calculateOracleAstrology({ fullName: 'Camille Exemple', birthDate: '1984-05-12', birthTime: '07:20', birthTimeUnknown: false, birthPlace: 'Lyon, France' }, lyon, new Date('2026-12-25T10:00:00Z'))
  const roue = longitudes(astronomie, new Date(theme.birthUtc))
  for (const { id, nom } of ASTRES) assert.ok(Math.abs(roue[id] - theme.natal.find((astre) => astre.planet === nom).longitude) < 0.001, nom)
  assert.equal(signe(roue.soleil), 'Taureau')
})

test('le signe du Soleil n’est affirmé que s’il est sûr', async () => {
  const astronomie = await chargerMoteur()
  assert.deepEqual(signeSolaire(astronomie, new Date('1984-05-12T07:20:00Z'), true), { signe: 'Taureau' })
  assert.deepEqual(signeSolaire(astronomie, new Date('1984-05-20T20:00:00Z'), true), { entre: ['Taureau', 'Gémeaux'] })
})

test('une date incomplète, impossible ou future n’affiche rien', () => {
  for (const jour of ['', '0019-05-12', '1984-02-31', '2999-01-01']) assert.equal(instantNaissance(jour, '07:20'), null, jour)
  assert.equal(instantNaissance('1984-05-12', '').getHours(), 12)
})

test('les astres proches sont décalés et les aspects reliés', () => {
  const niveaux = etages({ soleil: 1, mercure: 3, venus: 359, mars: 100 })
  assert.equal(new Set([niveaux.soleil, niveaux.mercure, niveaux.venus]).size, 3)
  assert.equal(niveaux.mars, 0)
  assert.deepEqual(aspects({ soleil: 0, mars: 122, lune: 181 }).map(({ type }) => type), ['doux', 'tendu', 'doux'])
})

test('le moteur de calcul n’est chargé qu’à la demande et la Lune est masquée sans heure', () => {
  assert.match(read('src/lib/cielNatal.js'), /import\('astronomy-engine'\)/)
  assert.doesNotMatch(read('src/lib/cielNatal.js'), /from 'astronomy-engine'/)
  assert.match(read('src/components/RoueNatale.jsx'), /if \(!birthTime\) delete positions\.lune/)
  assert.match(read('lib/oracleTimeline.js'), /natal: astrology\.natal\.map\(\(\{ planet, longitude \}\)/)
})
