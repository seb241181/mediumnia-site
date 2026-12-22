import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { formationReviewContent, googleReviewContext, RAFFLE_CONTEXT } from '../src/lib/googleReviewsDisplay.js'

test('formation review: full quotation preserved, offered access visible separately, long preview bounded', () => {
  const body = 'J’ai découvert la méthode. '.repeat(60)
  const note = 'Avis Google du 4 décembre 2026 — accès à la formation remporté lors d’un tirage au sort.'
  const result = formationReviewContent(note + '\n\n' + body)
  assert.equal(result.body, body)
  assert.equal(result.context, 'Anaïs a découvert la formation grâce au tirage au sort de la conférence.')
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

test('the raffle context follows the same review on the booking page, and no other review', () => {
  assert.equal(googleReviewContext({ author: 'Anais A', text: 'J\'ai acheté sa formation.' }), RAFFLE_CONTEXT)
  assert.equal(googleReviewContext({ author: 'Anaïs A', text: 'La formation est complète.' }), RAFFLE_CONTEXT)
  assert.equal(googleReviewContext({ author: 'Anais A', text: 'Belle séance.' }), null)
  assert.equal(googleReviewContext({ author: 'Delphine A.', text: 'La formation est complète.' }), null)
  assert.equal(googleReviewContext({}), null)
  const reviews = fs.readFileSync(new URL('../src/components/ReviewsPage.jsx', import.meta.url), 'utf8')
  assert.match(reviews, /googleReviewContext\(review\)/)
})
