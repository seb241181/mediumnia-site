import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'

const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8')

test('les champs passent à 16px sur écran tactile : Safari iPhone ne zoome plus', () => {
  assert.match(read('src/index.css'), /@media \(pointer: coarse\) \{\s*:is\(input, textarea, select\):is\(\.text-xs, \.text-sm\) \{ font-size: 16px; \}/)
})

test('le portrait du Gardien remplit son cercle', () => {
  const guardian = read('src/components/SiteGuardian.jsx')
  const cropped = guardian.match(/width: '1[34]0%'[^}]*/g)
  assert.equal(cropped.length, 3)
  for (const style of cropped) assert.match(style, /maxWidth: 'none'/)
})
