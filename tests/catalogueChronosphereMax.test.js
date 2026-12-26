import test from 'node:test'
import assert from 'node:assert/strict'
import { MEDIUMIA_PUBLIC_CATALOG } from '../lib/mediumiaPublicCatalog.js'
import { PACK_VALIDITY_MONTHS } from '../lib/chronospherePackValidity.js'
import fs from 'node:fs'

test('le Gardien connaît ChronoSphère MAX, avec le prix et la validité du site', () => {
  const paypal = fs.readFileSync(new URL('../lib/chronospherePayPal.js', import.meta.url), 'utf8')
  assert.match(paypal, /amount: '19\.90'[^\n]*CHRONOSPHERE_MAX3_1990/)
  assert.match(MEDIUMIA_PUBLIC_CATALOG, /ChronoSphère MAX : 19,90 € TTC/)
  assert.ok(MEDIUMIA_PUBLIC_CATALOG.includes(`dans les ${PACK_VALIDITY_MONTHS} mois suivant l'achat`))
  assert.ok(MEDIUMIA_PUBLIC_CATALOG.includes('https://mediumia.fr/chronosphere-max'))
})
