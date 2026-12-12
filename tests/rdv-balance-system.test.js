import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const read = path => fs.readFileSync(path, 'utf8')

test('balance schema is server-only and records a dedicated balance accounting entry', () => {
  const migration = read('supabase/migrations/20260917114500_rdv_balance_reminders_and_payment.sql')
  const schedulerSwitch = read('supabase/migrations/20260917173000_rdv_balance_use_vercel_daily_cron.sql')
  assert.match(migration, /CREATE EXTENSION IF NOT EXISTS pg_cron/)
  assert.match(migration, /CREATE EXTENSION IF NOT EXISTS pg_net/)
  assert.match(migration, /CREATE TABLE IF NOT EXISTS public\.rdv_balance_payments/)
  assert.match(migration, /REVOKE ALL ON public\.rdv_balance_payments FROM PUBLIC, anon, authenticated/)
  assert.match(migration, /'mediumia', 'balance', 'income', 'paypal'/)
  assert.match(migration, /starts_at - INTERVAL '48 hours'/)
  assert.match(migration, /mediumia-rdv-balance-hourly/)
  assert.match(schedulerSwitch, /cron\.unschedule/)
  assert.match(schedulerSwitch, /sweep_url = NULL/)
})

test('balance capture and auto-cancel use database claims to avoid races', () => {
  const migration = read('supabase/migrations/20260917114800_rdv_balance_cancel_race_guard.sql')
  const foundation = read('supabase/migrations/20260917114500_rdv_balance_reminders_and_payment.sql')
  assert.match(foundation, /claim_rdv_balance_capture/)
  assert.match(foundation, /capture_in_progress/)
  assert.match(migration, /status IN \('captured', 'capture_in_progress'\)/)
  assert.match(migration, /balance_payment_in_progress/)
})

test('reminder claims are idempotent and use opaque token hashes', () => {
  const migration = read('supabase/migrations/20260917114600_rdv_balance_reminder_claims.sql')
  assert.match(migration, /claim_rdv_balance_reminder/)
  assert.match(migration, /balance_payment_token_hash/)
  assert.match(migration, /balance_reminder_sent_at IS NULL/)
  assert.match(migration, /GET DIAGNOSTICS v_count = ROW_COUNT/)
  assert.doesNotMatch(migration, /GET DIAGNOSTICS v_claimed = ROW_COUNT/)
})

test('balance PayPal helper is sandbox outside production and has separate identifiers', () => {
  const source = read('lib/rdvBalancePayPal.js')
  assert.match(source, /VERCEL_ENV === 'production'/)
  assert.match(source, /MEDIUMIA_RDV_SOLDE_SANDBOX/)
  assert.match(source, /MEDIUMIA_RDV_SOLDE'/)
  assert.match(source, /MEDIUMIA:RDV-SOLDE:/)
  assert.match(source, /PayPal-Request-Id/)
})

test('balance API exposes status create capture and authenticated sweep through rdv-config', () => {
  const route = read('api/rdv-config.js')
  const handler = read('lib/rdvBalanceApiHandler.js')
  assert.match(route, /rdvBalanceAction/)
  assert.match(route, /handleRdvBalanceApi/)
  assert.match(handler, /action === 'status'/)
  assert.match(handler, /action === 'create'/)
  assert.match(handler, /action === 'capture'/)
  assert.match(handler, /action === 'sweep'/)
  assert.match(handler, /claim_rdv_balance_sweep_token/)
  assert.match(handler, /processAutoCancel/)
})

test('public balance page keeps its token in the URL fragment and posts it to the API', () => {
  const page = read('public/rdv-solde.html')
  const rewrites = JSON.parse(read('vercel.json')).rewrites || []
  assert.match(page, /window\.location\.hash/)
  assert.match(page, /history\.replaceState/)
  assert.match(page, /rdvBalanceAction=/)
  assert.match(page, /method:'POST'/)
  assert.match(page, /Régler mon solde/)
  assert.match(page, /ne payez pas une deuxième fois/)
  assert.doesNotMatch(page, /le rendez-vous sera automatiquement annulé/)
  assert.ok(rewrites.some(item => item.source === '/rdv/solde' && item.destination === '/rdv-solde.html'))
})

test('video deposits inside 48 hours are forced to full payment and confirmations explain the deadline', () => {
  const patch = read('scripts/apply-rdv-balance-system.mjs')
  const email = read('lib/rdvDepositConfirmationEmail.js')
  assert.match(patch, /balance_requires_full_payment/)
  assert.match(patch, /48 \* 3_600_000/)
  assert.match(patch, /fullPaymentRequired/)
  assert.match(email, /enverra un rappel avec un lien de paiement sécurisé environ 72 heures/)
  assert.match(email, /reste normalement utilisable jusqu’à 12 heures avant la séance/)
})

test('Hobby plan uses one secure Vercel balance sweep per day without adding a function', () => {
  const config = JSON.parse(read('vercel.json'))
  const route = read('api/rdv-config.js')
  const cronHandler = read('lib/rdvBalanceCronHandler.js')

  assert.ok((config.rewrites || []).some(item =>
    item.source === '/api/rdv-balance-cron'
    && item.destination === '/api/rdv-config?rdvBalanceAction=cron'
  ))
  assert.ok((config.crons || []).some(item =>
    item.path === '/api/rdv-balance-cron'
    && item.schedule === '0 7 * * *'
  ))
  assert.match(route, /handleRdvBalanceDailyCron/)
  assert.match(route, /rdvBalanceAction === 'cron'/)
  assert.match(cronHandler, /CRON_SECRET/)
  assert.match(cronHandler, /headers\?\.authorization/)
  assert.match(cronHandler, /claim_rdv_balance_reminder/)
  assert.match(cronHandler, /claim_rdv_balance_auto_cancel/)
  assert.match(cronHandler, /deleteBookingFromGoogleCalendar/)
})

test('virement reçu hors MediumIA : le rappel n’accuse pas à tort et évite le double règlement', () => {
  const email = read('lib/rdvBalanceEmail.js')
  const reminder = email.slice(email.indexOf('export function buildRdvBalanceReminder'), email.indexOf('export function buildRdvBalancePaidConfirmation'))
  assert.match(reminder, /Ne payez pas une deuxième fois/)
  assert.match(reminder, /Solde à vérifier/)
  assert.doesNotMatch(reminder, /le rendez-vous sera automatiquement annulé/)
  assert.match(read('lib/rdvDepositConfirmationEmail.js'), /ne payez pas une deuxième fois/)
  assert.match(read('src/components/rdv/RdvBalanceWatch.jsx'), /Rendez-vous maintenu · solde à vérifier/)
})
