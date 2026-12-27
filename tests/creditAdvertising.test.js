import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync, readdirSync } from 'node:fs'

// Depuis le 20/11/2026, le paiement en plusieurs fois est un crédit à la consommation.
// Tant que PayPal n’a pas validé nos textes, aucune page ne doit en faire la promotion.
const root = new URL('../', import.meta.url)
const files = ['src', 'lib', 'api'].flatMap((dir) => readdirSync(new URL(dir, root), { recursive: true })
  .map((name) => `${dir}/${name}`).filter((name) => /\.(js|jsx)$/.test(name)))

test('aucune publicité maison pour un crédit PayPal', () => {
  const banned = /Paiement en plusieurs fois (possible|disponible)|paiement en plusieurs fois possible|en 4 fois|Paiement en 4X PayPal|4 échéances|Un crédit vous engage/
  for (const file of files) assert.doesNotMatch(readFileSync(new URL(file, root), 'utf8'), banned, file)
})
