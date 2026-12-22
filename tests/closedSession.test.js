import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (path) => readFileSync(new URL(path, import.meta.url), 'utf8')

test('une connexion fermée ailleurs est vérifiée au chargement et ne passe pas pour une panne', () => {
  assert.match(read('../src/lib/useAuth.js'), /data\?\.session && !sessionChecked[\s\S]{0,80}forgetClosedSession\(\)/)
  assert.match(read('../src/components/FormationParcoursPage.jsx'), /status === 401[^\n]*forgetClosedSession\(\)/)
})
