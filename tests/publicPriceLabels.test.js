import test from 'node:test'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { labelPublicPrices, publicPriceLabels } from '../scripts/public-price-labels.mjs'

const read = path => readFile(new URL('../' + path, import.meta.url), 'utf8')

test('public price labels preserve cents, existing TTC, and markup', () => {
  const path = 'src/components/FormationPage.jsx'
  const source = '<p>29 € puis 48 €/mois, total 597 € TTC</p>\n<p><span>597 €</span> <span>TTC</span></p>\n<p>montant fictif de 1,00 €</p>'
  const output = labelPublicPrices(path, source)
  assert.equal(output, '<p>29 € TTC puis 48 € TTC/mois, total 597 € TTC</p>\n<p><span>597 €</span> <span>TTC</span></p>\n<p>montant fictif de 1,00 €</p>')
  assert.equal(labelPublicPrices(path, output), output)
})

test('public booking display formatters get TTC without changing arithmetic', async () => {
  for (const path of ['src/components/rdv/RdvPublic.jsx','src/components/rdv/RdvDepositCheckout.jsx','src/components/QuestionPage.jsx']) {
    const source = await read(path)
    const output = labelPublicPrices(path, source)
    assert.notEqual(source, output)
    assert.match(output, /€ TTC/)
    assert.equal(output.replace(/€ TTC/g, '€'), source)
    assert.equal(labelPublicPrices(path, output), output)
  }
})

test('offers and cart show final prices but not the redeemable gift balance', async () => {
  const path = 'src/components/GiftCardsPage.jsx'
  const source = await read(path)
  const output = labelPublicPrices(path, source)
  assert.match(output, /money\(price\) \+ ' TTC'/)
  assert.match(output, /money\(card\.balanceCents\)\}/)
  assert.doesNotMatch(output, /money\(card\.balanceCents\)\} TTC/)
  assert.equal(labelPublicPrices(path, output), output)
  const boutique = 'src/data/boutiqueProducts.js'
  const labels = labelPublicPrices(boutique, await read(boutique))
  assert.match(labels, /29,90 € TTC \+ livraison/)
  assert.match(labels, /1 tirage : 5 € TTC/)
  assert.doesNotMatch(labels, /TTC TTC/)
})

test('private accounting and payment payload files are outside the transform', () => {
  for (const path of ['src/components/rdv/DailyPayments.jsx','src/components/rdv/RdvDashboard.jsx','lib/rdvBalancePayments.js','api/rdv-config.js']) {
    assert.equal(labelPublicPrices(path, '80 €'), '80 €')
  }
  assert.equal(publicPriceLabels().transform('80 €', '/repo/src/components/rdv/DailyPayments.jsx'), null)
})
