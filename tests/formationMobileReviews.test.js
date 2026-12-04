import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { formationReviewContent } from '../src/lib/googleReviewsDisplay.js'

test('formation review: full quotation preserved, offered access visible separately, long preview bounded', () => {
  const body = 'J’ai découvert la méthode. '.repeat(60)
  const note = 'Avis Google du 4 décembre 2026 — accès à la formation remporté lors d’un tirage au sort.'
  const result = formationReviewContent(note + '\n\n' + body)
  assert.equal(result.body, body)
  assert.equal(result.context, 'Accès à la formation remporté lors d’un tirage au sort.')
  assert.equal(result.source, 'Avis Google du 4 décembre 2026')
  assert.equal(result.long, true)
  assert.ok(result.excerpt.length <= 261)
  assert.ok(result.excerpt.endsWith('…'))
  assert.equal(formationReviewContent('Un petit avis.').long, false)
  assert.equal(formationReviewContent('Un petit avis.').context, null)
  assert.equal(formationReviewContent('Extrait de l’avis Google du 4 décembre 2026 — accès à la formation remporté lors d’un tirage au sort.\n\n' + body).body, body)
})
test('formation mobile: expand, collapse, scrollable testimonials, and visio details', () => {
  const read = path => fs.readFileSync(new URL('../' + path, import.meta.url), 'utf8')
  const reviews = read('src/components/ReviewsPage.jsx')
  assert.match(reviews, /aria-expanded=\{expanded\}/)
  assert.match(reviews, /expanded \? body : excerpt/)
  assert.match(reviews, /Lire le témoignage complet/)
  assert.match(reviews, /snap-x snap-mandatory/)
  const page = read('src/components/FormationPage.jsx')
  assert.match(page, /Voir les 5 dates et les thèmes du cycle 2027/)
  assert.match(page, /Comment se déroulent les rencontres/)
  assert.match(page, /À qui s’adresse ce parcours/)
})
