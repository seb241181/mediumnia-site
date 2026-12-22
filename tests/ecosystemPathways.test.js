import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'

const componentPath = new URL('../src/components/EcosystemNextSteps.jsx', import.meta.url)
const appPath = new URL('../src/App.jsx', import.meta.url)
const chronospherePath = new URL('../src/components/ChronospherePage.jsx', import.meta.url)
const oraclePath = new URL('../src/components/OraclePage.jsx', import.meta.url)

async function readSources() {
  const [component, app, chronosphere, oracle] = await Promise.all([
    readFile(componentPath, 'utf8'),
    readFile(appPath, 'utf8'),
    readFile(chronospherePath, 'utf8'),
    readFile(oraclePath, 'utf8'),
  ])
  return { component, app, chronosphere, oracle }
}

test('ecosystem pathways stay contextual and non-coercive', async () => {
  const { component } = await readSources()
  assert.match(component, /MediumIA relie les expériences sans vous imposer de parcours/)
  assert.match(component, /Essayer gratuitement/)
  assert.match(component, /Être éclairé/)
  assert.match(component, /Parler à quelqu’un/)
  assert.match(component, /Apprendre/)
  assert.match(component, /Faire le tirage offert/)
  assert.match(component, /Découvrir le réseau/)
  assert.match(component, /Découvrir l’accompagnement/)
  assert.match(component, /Explorer ma ligne de temps/)
})

test('home no longer repeats an orientation block: the main navigation and « Découvrir » replace it', async () => {
  const { component, app } = await readSources()
  assert.doesNotMatch(app, /context="home"/)
  assert.match(app, /<DiscoverSection id="decouvrir"/)
  assert.match(component, /Que recherchez-vous aujourd’hui \?/)
  assert.doesNotMatch(component, /Par où commencer \?/)
  assert.match(component, /context === 'home'/)
  assert.match(component, /grid-cols-2 gap-2 sm:grid-cols-4/)
  assert.match(app, /onOpenOracle=\{onOpenOracle\}/)
  assert.match(app, /onOpenChronosphere=\{onOpenChronosphere\}/)
  assert.match(app, /onOpenReseauDir=\{onOpenReseauDir\}/)
  assert.match(app, /onOpenFormation=\{onOpenFormation\}/)
})

test('App wires existing MediumIA doors without adding duplicate routes', async () => {
  const { app } = await readSources()
  assert.match(app, /OraclePage[^\n]+onOpenChronosphere=\{openChronosphere\}[^\n]+onOpenFormation=\{openFormation\}[^\n]+onOpenReseau=\{openReseauDir\}/)
  assert.match(app, /ChronospherePage[^\n]+onOpenOracle=\{openOracle\}[^\n]+onOpenFormation=\{openFormation\}[^\n]+onOpenReseau=\{openReseauDir\}/)
})

test('Chronosphere only proposes next doors inside a completed result', async () => {
  const { chronosphere } = await readSources()
  const resultStart = chronosphere.indexOf('{result && parts && (')
  const pathways = chronosphere.indexOf('context="chronosphere"')
  const resultEnd = chronosphere.indexOf('</section>', resultStart)
  assert.ok(resultStart >= 0)
  assert.ok(pathways > resultStart)
  assert.ok(resultEnd > pathways)
  assert.match(chronosphere, /onOpenOracle=\{onOpenOracle\}/)
  assert.match(chronosphere, /onOpenReseau=\{onOpenReseau\}/)
  assert.match(chronosphere, /onOpenFormation=\{onOpenFormation\}/)
})

test('Oracle keeps its purchase journey first and offers the ecosystem afterwards', async () => {
  const { oracle } = await readSources()
  const finalPurchase = oracle.lastIndexOf('Disponibilité de l’Oracle')
  const pathways = oracle.indexOf('context="oracle"')
  assert.ok(finalPurchase >= 0)
  assert.ok(pathways > finalPurchase)
  assert.match(oracle, /onOpenChronosphere=\{onOpenChronosphere\}/)
})


test('free discovery opens the offered draw directly', async () => {
  const { component, oracle } = await readSources()
  assert.ok(component.includes("window.location.assign('/oracle#tirage-gratuit')"))
  assert.ok(oracle.includes('id="tirage-gratuit"'))
  assert.ok(oracle.includes("window.location.hash !== '#tirage-gratuit'"))
  assert.ok(oracle.includes("scrollIntoView({ block: 'start' })"))
})
