import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8')

test('élèves : adresse et mot de passe, lien par e-mail en secours, sans créer de compte', () => {
  const login = read('src/components/StudentLogin.jsx')
  assert.match(login, /autoComplete="username"[\s\S]*autoComplete="current-password"/)
  assert.match(login, /Choisir mon mot de passe/)
  assert.match(login, /shouldCreateUser: false/)
  assert.match(read('src/components/FormationRencontresPage.jsx'), /<StudentLogin returnPath="\/formation\/rencontres" \/>/)
  assert.match(read('src/components/FormationParcoursPage.jsx'), /<StudentLogin returnPath="\/formation\/parcours" \/>/)
})

test('se déconnecter du site ne déconnecte pas l’espace élève ni les autres appareils', () => {
  assert.match(read('src/lib/useAuth.js'), /signOut\(\{ scope: 'local' \}\)/)
})
