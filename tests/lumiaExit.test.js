import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const source = readFileSync(new URL('../src/components/LumiaCollectorPage.jsx', import.meta.url), 'utf8')

test('la conversation Lumïa garde toujours une sortie visible vers le site', () => {
  const header = source.slice(source.indexOf('className="lumia-header'), source.indexOf('</header>', source.indexOf('className="lumia-header')))
  assert.match(header, /<a href="\/"[^>]*aria-label="Retour au site MediumIA"/)
})
