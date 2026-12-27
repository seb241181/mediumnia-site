// Social networks and messaging apps do not run JavaScript: without this step
// every shared link (a practitioner profile, /formation…) previews as the home
// page. After `vite build`, write dist/<route>/index.html copies of the app
// shell whose <head> already carries that route's title, description, canonical
// URL and image. The app itself is unchanged and keeps updating the head at runtime.
import fs from 'node:fs'
import path from 'node:path'
import { pathToFileURL } from 'node:url'

const root = process.cwd()
const dist = path.join(root, 'dist')
const SITE = 'https://mediumia.fr'
const DEFAULT_IMAGE = `${SITE}/og-image.jpg`

// ROUTE_META is generated into src/App.jsx by scripts/apply-route-seo-cro.mjs
// during prebuild; it is a plain object literal.
export function readRouteMeta(appSource) {
  const match = appSource.match(/const ROUTE_META = (\{[\s\S]*?\n\})\n/)
  if (!match) throw new Error('ROUTE_META not found in src/App.jsx (prebuild must run first)')
  return new Function(`return (${match[1]})`)()
}

const ROUTE_PATHS = {
  commencer: '/commencer',
  formation: '/formation',
  oracle: '/oracle',
  chronosphere: '/chronosphere',
  'chronosphere-example': '/chronosphere/exemple',
  'chronosphere-max': '/chronosphere-max',
  pro: '/pro',
  'reseau-dir': '/reseau',
  'reseau-form': '/reseau/rejoindre',
  conferences: '/conferences',
  ateliers: '/ateliers',
  videos: '/videos',
  avis: '/avis',
  'rdv-public': '/rdv/sebastien-seguin',
  question: '/question',
  'cartes-cadeaux': '/cartes-cadeaux',
  'defi-intuition': '/defi-intuition',
  'quiz-sensibilite': '/quiz-sensibilite',
}

// Routes with their own share visual (default: the site image).
// Width/height let Facebook show the image on the very first share of a link.
const ROUTE_IMAGES = {
  'rdv-public': { src: '/images/rdv/rendez-vous-partage.jpg', width: 1200, height: 630, alt: 'Prendre rendez-vous avec Sébastien Seguin, médium, à Lederzeele ou en visio' },
  'cartes-cadeaux': { src: '/images/cartes-cadeaux/cartes-cadeaux-partage.jpg', width: 1200, height: 630, alt: 'Cartes cadeaux MediumIA : consultation, montant libre, ChronoSphère ou coffret' },
  'defi-intuition': { src: '/images/defi-intuition/defi-intuition-partage.jpg', width: 1200, height: 630, alt: 'Défi Intuition MediumIA : cinq cartes, une seule cache l’Étoile' },
}

// Fiche lue par les moteurs de recherche. Ni prix (ils changent dans l'agenda),
// ni note Google (interdit sur sa propre fiche), ni rue : seulement la commune.
const ROUTE_JSON_LD = {
  'rdv-public': {
    '@context': 'https://schema.org',
    '@type': 'ProfessionalService',
    name: 'Sébastien Seguin, médium',
    url: `${SITE}/rdv/sebastien-seguin`,
    image: `${SITE}/sebastien.jpg`,
    address: { '@type': 'PostalAddress', postalCode: '59143', addressLocality: 'Lederzeele', addressRegion: 'Nord', addressCountry: 'FR' },
    founder: { '@type': 'Person', name: 'Sébastien Seguin', jobTitle: 'Médium' },
    parentOrganization: { '@type': 'Organization', name: 'MediumIA', url: `${SITE}/` },
    potentialAction: { '@type': 'ReserveAction', target: `${SITE}/rdv/sebastien-seguin` },
  },
}

const escapeAttr = (value) => String(value).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;')
const escapeText = (value) => String(value).replace(/&/g, '&amp;').replace(/</g, '&lt;')
const absolute = (url) => (/^https?:\/\//.test(url) ? url : `${SITE}${url.startsWith('/') ? '' : '/'}${url}`)

export function withMeta(html, { title, description, url, image = DEFAULT_IMAGE, imageWidth, imageHeight, imageAlt, robots, jsonLd }) {
  const setMeta = (source, attr, key, content) => {
    const re = new RegExp(`<meta ${attr}="${key}" content="[^"]*"\\s*/?>`)
    const tag = `<meta ${attr}="${key}" content="${escapeAttr(content)}" />`
    return re.test(source) ? source.replace(re, tag) : source.replace('</head>', `    ${tag}\n  </head>`)
  }
  let out = html.replace(/<title>[\s\S]*?<\/title>/, `<title>${escapeText(title)}</title>`)
  out = setMeta(out, 'name', 'description', description)
  out = setMeta(out, 'property', 'og:title', title)
  out = setMeta(out, 'property', 'og:description', description)
  out = setMeta(out, 'property', 'og:url', url)
  out = setMeta(out, 'property', 'og:image', image)
  out = setMeta(out, 'name', 'twitter:title', title)
  out = setMeta(out, 'name', 'twitter:description', description)
  out = setMeta(out, 'name', 'twitter:image', image)
  if (imageWidth && imageHeight) {
    out = setMeta(out, 'property', 'og:image:width', imageWidth)
    out = setMeta(out, 'property', 'og:image:height', imageHeight)
  }
  if (imageAlt) out = setMeta(out, 'property', 'og:image:alt', imageAlt)
  if (robots) out = setMeta(out, 'name', 'robots', robots)
  if (jsonLd) out = out.replace('</head>', `    <script type="application/ld+json">${JSON.stringify(jsonLd).replace(/</g, '\\u003c')}</script>\n  </head>`)
  const canonical = `<link rel="canonical" href="${escapeAttr(url)}" />`
  out = /<link rel="canonical"[^>]*>/.test(out)
    ? out.replace(/<link rel="canonical"[^>]*>/, canonical)
    : out.replace('</head>', `    ${canonical}\n  </head>`)
  return out
}

// Pages sans entrée ROUTE_META : sans elles, leur HTML reprenait le titre et
// l'URL canonique de l'accueil (Google les voyait comme des copies de l'accueil).
// Les pages privées (compte, agenda) sont en noindex dès le HTML statique.
export const STATIC_PAGES = [
  { path: '/infos', title: 'Infos MediumIA : Actualités et annonces', description: 'Les informations et annonces de Sébastien Seguin sur MediumIA, ses créations et Lumïa.' },
  { path: '/mentions', title: 'Mentions légales | MediumIA', description: 'Mentions légales du site MediumIA : éditeur, hébergement, propriété intellectuelle et contact.' },
  { path: '/confidentialite', title: 'Politique de confidentialité | MediumIA', description: 'Comment MediumIA collecte, utilise et protège vos données personnelles, et comment exercer vos droits.' },
  { path: '/cgv-oracle', title: 'Conditions générales de vente : Oracle | MediumIA', description: 'Conditions générales de vente de l’Oracle Au-de-l’Âme et des tirages MediumIA.' },
  { path: '/cgv-chronosphere', title: 'Conditions générales de vente : ChronoSphère | MediumIA', description: 'Conditions générales de vente des lectures ChronoSphère 999 et ChronoSphère MAX.' },
  { path: '/retractation', title: 'Droit de rétractation | MediumIA', description: 'Exercer votre droit de rétractation auprès de MediumIA : délais, conditions et formulaire en ligne.' },
  { path: '/formation/parcours', title: 'Mon parcours Formation | MediumIA', description: 'Suivez et gérez votre parcours progressif de la Formation MediumIA.', robots: 'noindex,nofollow' },
  { path: '/rdv', title: 'Agenda | MediumIA', description: 'Espace de gestion des rendez-vous MediumIA.', robots: 'noindex,nofollow' },
]

export function buildStaticPages(shell) {
  return STATIC_PAGES.map(({ path: routePath, ...meta }) => ({
    file: `${routePath.slice(1)}/index.html`,
    html: withMeta(shell, { ...meta, url: SITE + routePath }),
  }))
}

export function buildPages(shell, routeMeta, practitioners) {
  const pages = [{ file: 'index.html', meta: { ...routeMeta.home, url: `${SITE}/` } }]
  for (const [view, routePath] of Object.entries(ROUTE_PATHS)) {
    if (!routeMeta[view]) continue
    const visual = ROUTE_IMAGES[view]
    const image = visual ? absolute(visual.src) : DEFAULT_IMAGE
    pages.push({ file: `${routePath.slice(1)}/index.html`, meta: { ...routeMeta[view], url: SITE + routePath, image, imageWidth: visual?.width, imageHeight: visual?.height, imageAlt: visual?.alt, jsonLd: ROUTE_JSON_LD[view] } })
  }
  for (const p of practitioners) {
    pages.push({
      file: `reseau/${p.id}/index.html`,
      meta: {
        title: `${p.name}, ${p.role} | Réseau MediumIA`,
        description: `Découvrez le profil de ${p.name}, ${p.role}${p.city ? ` à ${p.city}` : ''}, membre du Réseau MediumIA.`,
        url: `${SITE}/reseau/${p.id}`,
        image: p.portrait ? absolute(p.portrait) : DEFAULT_IMAGE,
      },
    })
  }
  return pages.map(({ file, meta }) => ({ file, html: withMeta(shell, meta) }))
}

if (import.meta.url === pathToFileURL(process.argv[1]).href) {
  const shell = fs.readFileSync(path.join(dist, 'index.html'), 'utf8')
  const routeMeta = readRouteMeta(fs.readFileSync(path.join(root, 'src/App.jsx'), 'utf8'))
  const { reseauPractitioners } = await import(pathToFileURL(path.join(root, 'src/data/reseauPractitioners.js')).href)
  const pages = [...buildPages(shell, routeMeta, reseauPractitioners), ...buildStaticPages(shell)]
  for (const { file, html } of pages) {
    const target = path.join(dist, file)
    fs.mkdirSync(path.dirname(target), { recursive: true })
    fs.writeFileSync(target, html)
  }
  console.log(`MediumIA: ${pages.length} pages with their own share preview`)
}
