import test from 'node:test'
import assert from 'node:assert/strict'
import { leverCards, twoPathCards } from '../lib/chronosphereBlocks.js'

// Ces fonctions tournent à chaque affichage, y compris avant toute lecture.
const loadReadingHelpers = async () => ({ extractPathCards: twoPathCards, extractLeverCards: leverCards })

test('reading helpers do not crash before any reading exists (blank-page regression)', async () => {
  const { extractPathCards, extractLeverCards } = await loadReadingHelpers()
  for (const empty of [undefined, null, '']) {
    assert.deepEqual(extractPathCards(empty), [])
    assert.deepEqual(extractLeverCards(empty), [])
  }
})

test('reading helpers still parse a real reading', async () => {
  const { extractPathCards, extractLeverCards } = await loadReadingHelpers()
  const paths = extractPathCards('Si vous maintenez la dynamique actuelle : rien ne bouge.\n\nSi vous modifiez l’élément clé : une porte s’ouvre.')
  assert.equal(paths.length, 2)
  assert.match(paths[0].text, /Rien ne bouge/)
  assert.match(paths[1].text, /[Uu]ne porte s’ouvre/)

  const levers = extractLeverCards('À faire maintenant : écrire.\nÀ préparer : un appel.\nÀ ne pas forcer : la réponse.')
  assert.deepEqual(levers.map((item) => item.text), ['Écrire.', 'Un appel.', 'La réponse.'])
})
