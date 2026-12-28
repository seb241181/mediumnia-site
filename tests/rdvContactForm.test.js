import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { suggestEmail } from '../src/lib/emailSuggestion.js'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

test('adresse e-mail : les fautes de frappe courantes sont proposées', () => {
  for (const [typed, expected] of [
    ['claire@gmial.com', 'claire@gmail.com'], ['claire@gmail.con', 'claire@gmail.com'], ['claire@gmail.co', 'claire@gmail.com'],
    ['Claire.D@gamil.com', 'Claire.D@gmail.com'], ['claire@gmail.fr', 'claire@gmail.com'], ['claire@hotmial.fr', 'claire@hotmail.fr'],
    ['claire@hotmail.con', 'claire@hotmail.com'], ['claire@ornage.fr', 'claire@orange.fr'], ['claire@wanado.fr', 'claire@wanadoo.fr'],
    ['claire@laposte.fr', 'claire@laposte.net'], ['claire@icloud.con', 'claire@icloud.com'], ['claire@outlok.fr', 'claire@outlook.fr'],
  ]) assert.equal(suggestEmail(typed), expected, typed)
})

test('adresse e-mail : une vraie adresse n’est jamais remise en cause', () => {
  for (const value of ['a@gmail.com', 'a@mail.com', 'a@ymail.com', 'a@sfr.fr', 'a@free.fr', 'a@me.com', 'a@hotmail.be', 'a@bbox.fr', 'a@live.fr',
    'contact@mediumia.fr', 'a@example.com', 'a@mairie-exemple.fr', 'a@ac-lille.fr', 'a@fred.fr', 'a@yahoo.com', 'a@proton.me', '', 'claire', 'claire@', '@gmail.con', 'claire@gm']) {
    assert.equal(suggestEmail(value), null, value)
  }
})

test('coordonnées : ce qui manque est montré, rien n’est perdu en revenant en arrière', () => {
  const form = read('src/components/rdv/RdvPublic.jsx')
  // Appui sur le bouton : la page va au premier champ à compléter.
  assert.match(form, /showField\(FIELD_ORDER\.find\(\(key\) => errs\[key\]\)\)/)
  assert.match(form, /Il manque/)
  // Le brouillon reste dans la page, jamais dans le téléphone ni envoyé.
  assert.match(form, /onDraft=\{setContactDraft\}/)
  assert.equal(/(local|session)Storage[^\n]*(contactDraft|ContactDraft)/.test(form), false)
  assert.match(form, /videoChannel: isVideo \? /)
})

test('coordonnées : mesures connues du serveur', () => {
  const server = read('lib/mediumiaAnalytics.js')
  const form = read('src/components/rdv/RdvPublic.jsx')
  for (const event of ['rdv_funnel_contact_started', 'rdv_funnel_contact_missing']) {
    assert.ok(server.includes(`'${event}'`), event)
    assert.ok(form.includes(`'${event}'`), event)
  }
})
