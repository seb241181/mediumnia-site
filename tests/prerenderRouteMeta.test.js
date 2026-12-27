import test from 'node:test'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import { readRouteMeta, withMeta, buildPages, buildStaticPages, STATIC_PAGES } from '../scripts/prerender-route-meta.mjs'

const shell = `<!doctype html><html><head>
    <meta name="description" content="old" />
    <title>Old</title>
    <meta property="og:title" content="old" />
    <meta property="og:description" content="old" />
    <meta property="og:image" content="https://www.mediumia.fr/og-image.jpg" />
    <meta property="og:url" content="https://www.mediumia.fr" />
    <meta name="twitter:title" content="old" />
    <meta name="twitter:description" content="old" />
    <meta name="twitter:image" content="https://www.mediumia.fr/og-image.jpg" />
  </head><body><div id="root"></div><script type="module" src="/assets/index.js"></script></body></html>`

test('ROUTE_META is read from the generated App source', () => {
  const app = `const x = 1\nconst ROUTE_META = {\n  home: {\n    title: 'Accueil',\n    description: 'D’accueil',\n  },\n}\n\nfunction f() {}`
  assert.deepEqual(readRouteMeta(app), { home: { title: 'Accueil', description: 'D’accueil' } })
  assert.throws(() => readRouteMeta('no meta here'))
})

test('each page head carries its own title, description, URL, canonical and image, escaped', () => {
  const html = withMeta(shell, { title: 'A & "B"', description: 'x < y', url: 'https://mediumia.fr/formation', image: 'https://mediumia.fr/p.jpg' })
  assert.match(html, /<title>A &amp; "B"<\/title>/)
  assert.match(html, /<meta property="og:title" content="A &amp; &quot;B&quot;" \/>/)
  assert.match(html, /<meta name="description" content="x &lt; y" \/>/)
  assert.match(html, /<meta property="og:url" content="https:\/\/mediumia\.fr\/formation" \/>/)
  assert.match(html, /<link rel="canonical" href="https:\/\/mediumia\.fr\/formation" \/>/)
  assert.match(html, /<meta name="twitter:image" content="https:\/\/mediumia\.fr\/p\.jpg" \/>/)
  assert.match(html, /<script type="module" src="\/assets\/index\.js">/, 'the app shell is untouched')
  assert.equal((html.match(/og:title/g) || []).length, 1)
})

test('practitioner pages use their portrait; routes without meta are skipped', () => {
  const pages = buildPages(shell, {
    home: { title: 'H', description: 'h' },
    formation: { title: 'F', description: 'f' },
  }, [{ id: 'gilda', name: 'Gilda', role: 'Voyante', city: '', portrait: '/images/reseau/gilda.jpg' }])
  const files = pages.map((p) => p.file)
  assert.deepEqual(files, ['index.html', 'formation/index.html', 'reseau/gilda/index.html'])
  const gilda = pages.find((p) => p.file === 'reseau/gilda/index.html').html
  assert.match(gilda, /<title>Gilda, Voyante \| Réseau MediumIA<\/title>/)
  assert.match(gilda, /og:image" content="https:\/\/mediumia\.fr\/images\/reseau\/gilda\.jpg"/)
})

test('legal and private pages get their own head instead of the home page one', () => {
  const pages = buildStaticPages(shell + '<meta name="robots" content="index,follow" />'.replace(/^/, ''))
  const byFile = Object.fromEntries(pages.map((p) => [p.file, p.html]))
  assert.equal(pages.length, STATIC_PAGES.length)
  assert.match(byFile['mentions/index.html'], /<title>Mentions légales \| MediumIA<\/title>/)
  assert.match(byFile['mentions/index.html'], /<link rel="canonical" href="https:\/\/mediumia\.fr\/mentions" \/>/)
  assert.match(byFile['retractation/index.html'], /og:url" content="https:\/\/mediumia\.fr\/retractation"/)
  assert.match(byFile['formation/parcours/index.html'], /<meta name="robots" content="noindex,nofollow" \/>/)
  assert.match(byFile['rdv/index.html'], /<meta name="robots" content="noindex,nofollow" \/>/)
  assert.doesNotMatch(byFile['mentions/index.html'], /noindex/)
  const titles = pages.map((p) => p.html.match(/<title>(.*?)<\/title>/)[1])
  assert.equal(new Set(titles).size, titles.length, 'titres uniques')
})

test('la page de rendez-vous de Sébastien se présente elle-même, jamais comme une copie de l’accueil', () => {
  const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8')
  const meta = readRouteMeta(read('src/App.jsx'))
  const pages = Object.fromEntries(buildPages(shell, meta, []).map((p) => [p.file, p.html]))
  const page = pages['rdv/sebastien-seguin/index.html']
  assert.match(page, /<title>Rendez-vous avec Sébastien Seguin, médium dans le Nord et en visio<\/title>/)
  assert.match(page, /<link rel="canonical" href="https:\/\/mediumia\.fr\/rdv\/sebastien-seguin" \/>/)
  assert.doesNotMatch(page, /noindex|[—–]/)
  assert.ok(fs.existsSync(new URL('../public/images/rdv/rendez-vous-partage.jpg', import.meta.url)))
  const card = JSON.parse(page.match(/<script type="application\/ld\+json">(.*?)<\/script>/)[1])
  assert.equal(card.address.addressLocality, 'Lederzeele')
  // Ni rue, ni téléphone, ni prix, ni note Google dans la fiche.
  assert.doesNotMatch(JSON.stringify(card), /streetAddress|telephone|price|aggregateRating/i)
  assert.match(pages['question/index.html'], /<link rel="canonical" href="https:\/\/mediumia\.fr\/question" \/>/)
  assert.doesNotMatch(pages['index.html'], /ProfessionalService/)
  assert.match(read('src/App.jsx'), /split\('\/'\)\[2\] !== 'sebastien-seguin'\) return ROUTE_META\.home/)
})

test('Google peut lire la liste des séances, et rien d’autre dans /api/', () => {
  const read = (p) => fs.readFileSync(new URL(`../${p}`, import.meta.url), 'utf8')
  const allows = read('public/robots.txt').split('\n').filter((l) => l.startsWith('Allow:'))
  assert.deepEqual(allows, ['Allow: /', 'Allow: /api/rdv-config?practitioner=sebastien-seguin'])
  assert.match(read('src/components/rdv/RdvPublic.jsx'), /\/api\/rdv-config\?practitioner=\$\{/)
  const sitemap = read('public/sitemap.xml')
  for (const route of ['/rdv/sebastien-seguin', '/question', '/videos', '/infos']) assert.ok(sitemap.includes(`<loc>https://mediumia.fr${route}</loc>`), route)
  assert.doesNotMatch(sitemap, /<loc>https:\/\/mediumia\.fr\/rdv<|mon-espace/)
})
