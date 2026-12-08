import test from 'node:test'
import assert from 'node:assert/strict'
import { postSessionLinkSandboxEnabled, issuePostSessionLink } from '../lib/rdvPostSessionLink.js'
test('post-session link is strictly preview + exact TEST database', () => {
  const e = { VERCEL_ENV:'preview', SUPABASE_URL:'https://wnbwhnqiulsdjcvkuwos.supabase.co' }
  assert.equal(postSessionLinkSandboxEnabled(e),true)
  assert.equal(postSessionLinkSandboxEnabled({...e,VERCEL_ENV:'production'}),false)
  assert.equal(postSessionLinkSandboxEnabled({...e,SUPABASE_URL:'https://uotkpygeqqnekpolezts.supabase.co'}),false)
  assert.equal(postSessionLinkSandboxEnabled({...e,SUPABASE_URL:e.SUPABASE_URL+'.example.org'}),false)
})
test('disabled endpoint fails closed without DB access', async () => {
  const result = await issuePostSessionLink({ enabled:false, supabase:{rpc(){throw Error('must not call')}}, input:{} })
  assert.equal(result.status,403)
})
