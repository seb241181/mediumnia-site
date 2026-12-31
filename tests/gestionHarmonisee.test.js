import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { GESTION_SCREENS, SECRETARIAT_WINDOWS, requestsToHandle } from '../src/lib/secretariatWindows.js'

const read = path => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

test('menu de gestion : un seul menu, les quatre fenêtres gardent leur adresse', () => {
  assert.deepEqual(GESTION_SCREENS.map(s => s.id), ['aujourdhui', 'demandes', 'planning', 'reglements', 'livre', 'email', 'campagnes', 'config'])
  assert.deepEqual(SECRETARIAT_WINDOWS, ['demandes', 'planning', 'reglements', 'livre'])
  for (const screen of GESTION_SCREENS) assert.ok(screen.label && screen.title && screen.detail, screen.id)
  assert.match(read('src/components/rdv/GestionNav.jsx'), /aria-current=\{active \? 'page' : undefined\}/)
  // Sur iPhone, chaque bouton prend la largeur de son mot : « Aujourd’hui » ne dépasse plus.
  assert.match(read('src/components/rdv/GestionNav.jsx'), /flex flex-wrap[\s\S]*flex-auto whitespace-nowrap/)
  assert.match(read('src/components/rdv/SecretariatToday.jsx'), /grid grid-cols-4 gap-1\.5 lg:grid-cols-7/)
})

test('pastille des demandes : à traiter seulement, plus ce qui vient d’arriver', () => {
  const pending = n => Array.from({ length: n }, () => ({ status: 'pending' }))
  assert.equal(requestsToHandle([], 0), 0)
  assert.equal(requestsToHandle(null, undefined), 0)
  assert.equal(requestsToHandle([...pending(3), { status: 'pending', followup_state: 'awaiting_reply' }, { status: 'handled' }], 4), 3)
  // Deux demandes arrivées depuis l'ouverture de la page.
  assert.equal(requestsToHandle(pending(3), 5), 5)
  // Le serveur en compte moins (déjà traitées ailleurs) : jamais de nombre négatif.
  assert.equal(requestsToHandle(pending(3), 1), 3)
  // Liste limitée à 100 : pas de faux « nouveaux ».
  assert.equal(requestsToHandle(pending(100), 130), 100)
})

test('« Voir la demande » ouvre la bonne personne ou la bonne rubrique', () => {
  const today = read('src/components/rdv/SecretariatToday.jsx')
  assert.match(today, /onGo\('demandes', \{ requestId: item\.id \}\)/)
  assert.match(today, /onGo\('demandes', \{ category: 'waitlist' \}\)/)
  assert.match(read('scripts/apply-secretariat-today.mjs'), /new CustomEvent\('mediumia:open-request', \{ detail \}\)/)
  assert.match(read('src/components/rdv/RdvDashboard.jsx'), /addEventListener\('mediumia:open-request'/)
  assert.match(read('src/components/rdv/IncompleteReservationsPanel.jsx'), /addEventListener\('mediumia:open-request'/)
})

test('le style de gestion ne touche jamais les pages vues par les clients', () => {
  const css = read('src/components/rdv/gestion.css').replace(/\/\*[\s\S]*?\*\//g, '')
  const selectors = css.split('}').map(part => part.split('{').slice(0, -1).pop()).filter(s => s && s.trim() && !s.trim().startsWith('@'))
  assert.ok(selectors.length > 10)
  for (const selector of selectors) assert.match(selector.trim(), /^\[data-gestion\]/, selector)
  for (const page of ['RdvPublic.jsx', 'RdvConfirmation.jsx']) {
    let source = ''
    try { source = read(`src/components/rdv/${page}`) } catch { continue }
    assert.doesNotMatch(source, /data-gestion|gestion\.css/, page)
  }
})

test('réservations non finalisées : une fiche régularisée est classée, un virement à confirmer jamais', () => {
  const src = read('src/components/rdv/IncompleteReservationsPanel.jsx')
  const isFiled = new Function(`return ${src.match(/const isFiled = (.*)/)[1]}`)()
  for (const state of ['resolved', 'stop']) {
    assert.equal(isFiled({ state, reason: 'expired_paypal' }), true)
    assert.equal(isFiled({ state, reason: 'payment_review' }), true)
    assert.equal(isFiled({ state, reason: 'bank_review' }), false)
  }
  for (const state of ['todo', 'contacted', 'waiting']) assert.equal(isFiled({ state, reason: 'expired_paypal' }), false)
  assert.match(src, /Classées \(\{filed\.length\}\)/)
})
