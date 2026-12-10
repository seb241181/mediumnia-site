import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8')

// Décision du 10/12/2026 : aucun client ne doit être bloqué au paiement par une
// limite de tentatives. Un éventuel double paiement est remboursé à la main.
// Les protections contre le double ENCAISSEMENT d'une même commande restent.
test('paiement PayPal (acompte, intégral) et virement : aucune limite de tentatives', () => {
  for (const file of ['lib/rdvDepositApiHandler.js', 'lib/rdvFullPaymentApiHandler.js', 'lib/rdvBankBooking.js']) {
    const source = read(file)
    assert.doesNotMatch(source, /consume_api_rate_limit/, file)
    assert.doesNotMatch(source, /RDV_RATE_LIMIT_SECRET/, `${file} : une clé manquante ne bloque plus le paiement`)
  }
  assert.doesNotMatch(read('lib/rdvBankBooking.js'), /bank_request_rate_limited/)
})

test('le double encaissement d’une même commande reste impossible', () => {
  assert.match(read('lib/rdvDepositApiHandler.js'), /claim_rdv_deposit_capture/)
})
