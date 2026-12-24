import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { trialAction, trialOverview } from '../lib/trialAdmin.js'

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8')
const ID = '10000000-0000-4000-8000-000000000001'

function fakeDb(answer = { data: 'enregistre', error: null }) {
  const calls = []
  return { calls, rpc: async (name, params) => { calls.push([name, params]); return answer } }
}

test('each action calls one trial function, with checked values only', async () => {
  const cases = [
    [{ op: 'settings', enabled: false }, 'mediumia_trial_admin_settings', { p_enabled: false, p_daily_message_cap: null, p_daily_code_cap: null, p_monthly_budget_usd: null }],
    [{ op: 'settings', monthlyBudgetUsd: 12.5, dailyMessageCap: 100, dailyCodeCap: 0, enabled: 'oui' }, 'mediumia_trial_admin_settings', { p_enabled: null, p_daily_message_cap: 100, p_daily_code_cap: 0, p_monthly_budget_usd: 12.5 }],
    [{ op: 'register', code: ' ESSAI-AAAA-BBBB ', email: ' a@example.test ', note: 'SMS' }, 'mediumia_trial_register_code', { p_code: 'ESSAI-AAAA-BBBB', p_email: 'a@example.test', p_origin: 'regularisation', p_note: 'SMS', p_already_used: false }],
    [{ op: 'decide', id: ID, accept: true }, 'mediumia_trial_decide_review', { p_user_id: ID, p_accept: true, p_note: null }],
    [{ op: 'stop', id: ID }, 'mediumia_trial_admin_stop', { p_trial_id: ID }],
    [{ op: 'remove', id: ID }, 'mediumia_trial_admin_remove_code', { p_code_id: ID }],
  ]
  for (const [input, name, params] of cases) {
    const db = fakeDb()
    assert.deepEqual(await trialAction({ db, input }), { status: 200, body: { result: 'enregistre' } })
    assert.deepEqual(db.calls, [[name, params]])
  }
})

test('anything else is refused without reaching the database', async () => {
  const db = fakeDb()
  for (const input of [null, {}, { op: 'settings' }, { op: 'settings', monthlyBudgetUsd: 'NaN' }, { op: 'stop', id: 'x' }, { op: 'remove' }, { op: 'decide', id: ID }, { op: 'grant', id: ID }]) {
    assert.equal((await trialAction({ db, input })).status, 400, JSON.stringify(input))
  }
  assert.equal(db.calls.length, 0)
})

test('a created code is shown once, and never when the database refuses it', async () => {
  const db = fakeDb()
  const { body } = await trialAction({ db, input: { op: 'create', email: 'a@example.test', note: 'Lyon' } })
  assert.match(body.code, /^ESSAI(-[2-9A-HJ-NP-Z]{4}){3}$/)
  assert.equal(body.link, `https://espace.mediumia.fr/login#essai=${body.code}`)
  assert.deepEqual(db.calls[0][1], { p_code: body.code, p_email: 'a@example.test', p_origin: 'manuel', p_note: 'Lyon' })
  const refused = await trialAction({ db: fakeDb({ data: 'deja_eleve', error: null }), input: { op: 'create', email: 'eleve@example.test' } })
  assert.deepEqual(refused.body, { result: 'deja_eleve' })
})

test('before the database migration the screen says so instead of failing', async () => {
  const missing = fakeDb({ data: null, error: { code: 'PGRST202' } })
  assert.deepEqual(await trialOverview({ db: missing }), { status: 503, body: { error: 'trial_not_installed' } })
  const quiet = console.error
  console.error = () => {}
  const down = await trialOverview({ db: fakeDb({ data: null, error: { code: '57014', message: 'secret detail' } }) })
  console.error = quiet
  assert.deepEqual(down, { status: 503, body: { error: 'trial_admin_unavailable' } })
})

test('administration only, no e-mail, and no student table', () => {
  const api = read('api/rdv-admin.js')
  const block = api.slice(api.indexOf("case 'trial-codes':"), api.indexOf("case 'pro-members':"))
  assert.ok(block.indexOf('isProPlatformAdmin') > 0)
  assert.ok(block.indexOf("status(403)") < block.indexOf('trialOverview'))
  const lib = read('lib/trialAdmin.js')
  assert.doesNotMatch(lib, /\bdb\.from\(|sendEmail|entitlements|student_state/)
  assert.match(read('src/components/rdv/PilotageDashboard.jsx'), /<TrialCodesAdmin session=\{session\} demoMode=\{demoMode\} \/>/)
})
