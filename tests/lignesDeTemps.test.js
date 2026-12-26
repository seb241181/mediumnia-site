import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { createRequire } from 'node:module'
import { CARTES, FAMILLES, carte, imageCarte } from '../src/data/lignesDeTemps.js'
import { longitude, positions } from '../src/lib/systemeSolaire.js'
import { chronosphereMaxDemoResults } from '../src/data/chronosphereMaxDemo.js'

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8')
const Astronomy = createRequire(import.meta.url)('astronomy-engine')

test('le jeu compte 58 cartes, chacune avec son nom, sa famille et ses deux images', () => {
  assert.equal(CARTES.length, 58)
  assert.equal(new Set(CARTES.map((item) => item.nom)).size, 58)
  assert.equal(FAMILLES.reduce((total, famille) => total + famille.a - famille.de + 1, 0), 58)
  for (const item of CARTES) {
    assert.ok(item.famille, `famille de ${item.numero}`)
    for (const taille of ['mini', 'grande']) {
      const fichier = new URL(`../public${imageCarte(item.numero, taille)}`, import.meta.url)
      assert.ok(existsSync(fichier), `${taille} ${item.numero}`)
      assert.ok(statSync(fichier).size < 130_000, `poids ${taille} ${item.numero}`)
    }
  }
  assert.equal(carte('17').nom, 'Le Filtre de Fréquence')
  assert.equal(carte(''), null)
  assert.equal(carte('0'), null)
  assert.equal(carte('59'), null)
})

test('les visuels sont ceux de ce jeu, jamais ceux de l’Oracle Au-delà', () => {
  for (const p of ['src/components/ChronospherePage.jsx', 'src/components/RoueNatale.jsx', 'src/data/lignesDeTemps.js', 'src/components/CarteLigne.jsx', 'src/components/ChronosphereJeu.jsx', 'src/components/SystemeSolaire.jsx', 'src/components/lignes-de-temps.css']) {
    assert.doesNotMatch(read(p), /images\/oracle/)
  }
})

test('les gestes et décrets restent réservés à la lecture', () => {
  assert.deepEqual([...new Set(CARTES.flatMap((item) => Object.keys(item)))].sort(), ['astre', 'famille', 'nom', 'numero', 'phrase'])
  assert.ok(CARTES.filter((item) => item.phrase).length <= 20)
})

test('l’exemple et la démonstration MAX montrent de vraies cartes du jeu', () => {
  for (const result of chronosphereMaxDemoResults) for (const item of result.cards) assert.equal(item.name, carte(item.number).nom)
  const exemple = read('src/components/ChronosphereExamplePage.jsx')
  for (const numero of [17, 31, 44]) assert.ok(exemple.includes(carte(numero).nom), carte(numero).nom)
})

test('les planètes du schéma sont à leur place réelle, à deux degrés près', () => {
  const corps = { mercure: 'Mercury', venus: 'Venus', terre: 'Earth', mars: 'Mars', jupiter: 'Jupiter', saturne: 'Saturn', uranus: 'Uranus', neptune: 'Neptune', pluton: 'Pluto' }
  for (const jour of ['2026-12-25', '2027-04-24', '2030-07-01']) {
    const date = new Date(`${jour}T12:00:00Z`)
    for (const [astre, body] of Object.entries(corps)) {
      const ecart = Math.abs(((longitude(astre, date) - Astronomy.EclipticLongitude(body, date) + 540) % 360) - 180)
      assert.ok(ecart < 2, `${astre} ${jour} : ${ecart.toFixed(2)}°`)
    }
    const lune = Math.abs(((longitude('lune', date) - Astronomy.EclipticGeoMoon(date).lon + 540) % 360) - 180)
    assert.ok(lune < 3, `lune ${jour} : ${lune.toFixed(2)}°`)
    assert.ok(positions(date).every(({ x, y }) => x >= 0 && x <= 100 && y >= 0 && y <= 100))
  }
})

test('la démonstration montre les cartes et un ciel qui correspond au profil fictif', async () => {
  const { chronosphereMaxDemoEntries, chronosphereMaxDemoProfile } = await import('../src/data/chronosphereMaxDemo.js')
  const { chargerMoteur, instantNaissance, signeSolaire } = await import('../src/lib/cielNatal.js')
  for (const { snapshot } of chronosphereMaxDemoEntries) assert.equal([snapshot.mainCard, ...snapshot.resonances].filter((item) => carte(item.number)).length, 3)
  const instant = instantNaissance(chronosphereMaxDemoProfile.birthDate, chronosphereMaxDemoProfile.birthTime)
  assert.deepEqual(signeSolaire(await chargerMoteur(), instant, true), { signe: chronosphereMaxDemoProfile.solarSign })
  assert.match(read('src/components/ChronosphereExamplePage.jsx'), /naissance fictive/)
})

test('sur téléphone, le curseur du temps suit le ciel et les champs date restent dans leur cadre', () => {
  const systeme = read('src/components/SystemeSolaire.jsx')
  const [ciel, temps, carteAstre] = ['systeme__ciel', 'systeme__temps', 'systeme__carte"'].map((nom) => systeme.indexOf(`className="${nom}`))
  assert.ok(ciel > 0 && ciel < temps && temps < carteAstre)
  assert.match(read('src/index.css'), /-webkit-touch-callout: none\) \{\s*input:is\(\[type='date'\], \[type='time'\][^}]*appearance: none;[^}]*max-width: 100%/)
})
