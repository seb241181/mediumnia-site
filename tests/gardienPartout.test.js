import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

test('le Gardien est sur toutes les pages du site, sauf l’espace de travail du praticien', () => {
  const app = read('src/App.jsx')
  assert.match(app, /const showGuardian = view !== 'rdv-dashboard' && view !== 'rdv-lumia'\n/)
  // Chaque page rendue par <App /> porte le Gardien ; une nouvelle page oubliée fait échouer ce test.
  const routes = app.split('\n').filter((line) => /^ {2}(if \(view === '[^']+'\) +)?return <(>|DeferredRoute|[A-Z])/.test(line))
  assert.ok(routes.length > 25)
  const without = routes.filter((line) => !line.includes('<SiteNav '))
    .filter((line) => !line.includes('{guardian}')).map((line) => line.match(/view === '([^']+)'/)?.[1])
  assert.deepEqual(without.filter((view) => view !== 'rdv-lumia'), ['rdv-dashboard'])
})

test('pages servies hors de <App /> : Mon espace, Infos, Lumïa et préférences e-mail aussi', () => {
  const main = read('src/main.jsx')
  assert.match(main, /isGuardianStandaloneRoute && <AppErrorBoundary silent><SiteGuardian \/>/)
  for (const route of ['/infos', '/preferences-email', '/mon-espace']) assert.ok(main.includes(`'${route}'`))
  assert.match(main, /isGuardianStandaloneRoute = isLumiaRoute/)
  // Pendant la conversation avec Lumïa, il ne couvre pas le champ de saisie.
  assert.match(read('src/styles/site-nav.css'), /body:has\(\.lumia-chat-view\) \.guardian-fab \{ display: none; \}/)
})

test('accueil sur téléphone : « Prendre rendez-vous » reste libre, puis le Gardien suit le défilement', () => {
  const css = read('src/styles/muse-home-v2.css')
  assert.match(css, /> \.guardian-fab \{ position: absolute; top: calc\(5rem/)
  assert.match(css, /> \.guardian-fab\[data-scrolled\] \{ position: fixed; top: auto; bottom: calc\(5rem \+ env\(safe-area-inset-bottom\)\); \}/)
  const guardian = read('src/components/SiteGuardian.jsx')
  assert.match(guardian, /window\.scrollY > 40/)
  assert.match(guardian, /data-scrolled=\{scrolled \? '' : undefined\}/)
})
