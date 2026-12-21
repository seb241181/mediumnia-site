import { test } from 'node:test'
import assert from 'node:assert/strict'
import { configureUptime, monitors } from '../scripts/configure-uptime.mjs'

test('dry-run never makes requests or needs credentials', async () => {
  const result = await configureUptime({ fetchImpl: () => { throw Error('network prohibited') } })
  assert.equal(result.applied, false)
  assert.equal(result.monitors.length, 4)
  assert(monitors.every(m => m.check_frequency === 180 && !m.sms && !m.call && !m.remember_cookies))
})
test('idempotent setup follows inventory pages and creates only missing monitors', async () => {
  const calls = []
  const fetchImpl = async (url, opts) => {
    calls.push([String(url), opts])
    if (opts.method === 'POST') return Response.json({ data: { id: 'new' } }, { status: 201 })
    if (String(url).includes('page=2')) return Response.json({ data: [ { attributes: { url: monitors[1].url } }, { attributes: { url: monitors[2].url } } ] })
    return Response.json({ data: [{ attributes: { url: monitors[0].url } }], pagination: { next: '?page=2' } })
  }
  const result = await configureUptime({ apply: true, token: 'fixture', fetchImpl })
  assert.equal(result.existing, 3)
  assert.equal(result.created.length, 1)
  assert.equal(JSON.parse(calls[2][1].body).url, monitors[3].url)
})
test('refuses credential-leaking pagination and paid quota expansion', async () => {
  await assert.rejects(configureUptime({ apply: true, token: 'fixture', fetchImpl: async () => Response.json({ data: [], pagination: { next: 'https://evil.invalid/' } }) }), /Pagination/)
  await assert.rejects(configureUptime({ apply: true, token: 'fixture', fetchImpl: async () => Response.json({ data: Array.from({ length: 10 }, (_, n) => ({ attributes: { url: `https://fixture.invalid/${n}` } })) }) }), /Quota/)
})
