import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const page = readFileSync(new URL('../src/components/ReviewsPage.jsx', import.meta.url), 'utf8')
const account = readFileSync(new URL('../src/components/account/AccountPage.jsx', import.meta.url), 'utf8')

test('la modération des avis propose sa propre connexion', () => {
  assert.doesNotMatch(page, /bouton « Connexion » en bas/)
  assert.match(page, /<SignIn[^>]*returnPath="\/avis\/moderation"[^>]*initialMode="code"/)
  assert.match(account, /export function SignIn\(/)
  assert.match(account, /\$\{window\.location\.origin\}\$\{returnPath\}/)
  assert.doesNotMatch(account, /\$\{window\.location\.origin\}\$\{ACCOUNT_PATH\}/)
})
