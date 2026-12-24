import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { askOpenAIText, OPENAI_TEXT_MODEL, usableOpenAIModel } from '../lib/openaiText.js'

const read = (p) => readFileSync(new URL(`../${p}`, import.meta.url), 'utf8')

test('un modèle arrêté par OpenAI n’est jamais appelé, même s’il reste dans la configuration', () => {
  assert.equal(usableOpenAIModel('gpt-5-mini', undefined), OPENAI_TEXT_MODEL)
  assert.equal(usableOpenAIModel('gpt-5-mini-2025-08-07', 'gpt-5.6-luna'), 'gpt-5.6-luna')
  assert.equal(usableOpenAIModel('', ' gpt-6.1-terra '), 'gpt-6.1-terra')
  for (const p of ['api/mediumia-trial.js', 'api/oracle-interpret.js', 'lib/oracleTimeline.js']) assert.doesNotMatch(read(p), /gpt-5-mini|gpt-4o-mini/, p)
})

test('la réponse est lue, et chaque échec donne une raison sans lever d’erreur', async () => {
  let sent
  const ok = await askOpenAIText({ apiKey: 'k', prompt: 'P', maxOutputTokens: 10, fetchImpl: async (_url, init) => { sent = JSON.parse(init.body); return { ok: true, json: async () => ({ status: 'completed', output: [{ type: 'reasoning' }, { type: 'message', content: [{ type: 'output_text', text: ' Bonjour ' }] }] }) } } })
  assert.deepEqual(ok, { text: 'Bonjour', reason: null })
  assert.equal(sent.model, OPENAI_TEXT_MODEL)
  assert.equal(sent.store, false)
  const gone = await askOpenAIText({ apiKey: 'k', prompt: 'P', maxOutputTokens: 10, fetchImpl: async () => ({ ok: false, status: 404, json: async () => ({ error: { code: 'model_not_found' } }) }) })
  assert.deepEqual(gone, { text: null, reason: 'http_404_model_not_found' })
  const cutOff = await askOpenAIText({ apiKey: 'k', prompt: 'P', maxOutputTokens: 10, fetchImpl: async () => ({ ok: true, json: async () => ({ status: 'incomplete', incomplete_details: { reason: 'max_output_tokens' } }) }) })
  assert.equal(cutOff.text, null)
  assert.equal((await askOpenAIText({ prompt: 'P' })).reason, 'no_api_key')
})
