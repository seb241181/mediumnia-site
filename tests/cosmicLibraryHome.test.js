import test from 'node:test'
import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'

const appPath = new URL('../src/App.jsx', import.meta.url)
const componentPath = new URL('../src/components/CosmicLibraryHero.jsx', import.meta.url)
const stylesPath = new URL('../src/styles/cosmic-library-home.css', import.meta.url)
const designSystemPath = new URL('../src/styles/cosmic-design-system.css', import.meta.url)
const officialLogoPath = new URL('../public/images/brand/MEDIUMIA_logo_officiel_2026-09-12.png', import.meta.url)
const transparentLogoPath = new URL('../public/images/brand/MEDIUMIA_logo_officiel_transparent_2026-09-12.png', import.meta.url)
const goldLogoPath = new URL('../public/images/brand/MEDIUMIA_logo_officiel_or_champagne_2026-09-12.png', import.meta.url)
const desktopScenePath = new URL('../public/images/home/mediumia-cosmic-library-hero.webp', import.meta.url)
const mobileScenePath = new URL('../public/images/home/mediumia-cosmic-library-hero-mobile.webp', import.meta.url)

test('cosmic homepage preserves the supplied official logo and uses its transparent presentation asset', async () => {
  const [component, logo, transparentLogo, goldLogo] = await Promise.all([
    readFile(componentPath, 'utf8'),
    readFile(officialLogoPath),
    readFile(transparentLogoPath),
    readFile(goldLogoPath),
  ])

  assert.equal(createHash('sha256').update(logo).digest('hex'), '93cfebd39d341f42bb230a54bf81564e4deaaec0e5ae6a82b5afa4eb03c039a2')
  assert.match(component, /src="\/images\/brand\/MEDIUMIA_logo_officiel_transparent_2026-09-12\.png"/)
  assert.ok(transparentLogo.byteLength < logo.byteLength)
  assert.ok(goldLogo.byteLength < logo.byteLength)
  assert.deepEqual([...transparentLogo.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10])
  assert.deepEqual([...goldLogo.subarray(0, 8)], [137, 80, 78, 71, 13, 10, 26, 10])
  assert.doesNotMatch(component, /filter:|brightness-|saturate-|hue-rotate/)
})

test('cosmic hero keeps monumental scenes but introduces the human approach first', async () => {
  const [component, desktopScene, mobileScene] = await Promise.all([
    readFile(componentPath, 'utf8'),
    readFile(desktopScenePath),
    readFile(mobileScenePath),
  ])

  assert.match(component, /mediumia-cosmic-library-hero\.webp/)
  assert.match(component, /mediumia-cosmic-library-hero-mobile\.webp/)
  assert.match(component, /Sébastien Seguin, médium et formateur/)
  assert.match(component, /Médiumnité & guidance, en présence ou en visio/)
  assert.match(component, /primaryAction: 'Prendre rendez-vous'/)
  assert.match(component, /secondaryAction: 'Faire connaissance d’abord'/)
  assert.match(component, /href="#rencontrer"/)
  assert.match(component, /Portrait de Sébastien Seguin/)
  assert.doesNotMatch(component, /Là où la conscience rencontre l’intelligence artificielle/)
  assert.doesNotMatch(component, /J’ai créé MediumIA pour réunir/)
  assert.ok(desktopScene.byteLength < 400_000)
  assert.ok(mobileScene.byteLength < 400_000)
})

test('homepage makes booking primary and preserves formation without duplicate presentation', async () => {
  const [app, component] = await Promise.all([
    readFile(appPath, 'utf8'),
    readFile(componentPath, 'utf8'),
  ])

  assert.match(app, /<CosmicLibraryHero[\s\S]*onOpenFormation=\{onOpenFormation\}/)
  assert.match(component, /href="\/rdv\/sebastien-seguin\?src=home-hero"/)
  assert.match(component, /href="\/formation"/)
  assert.match(component, /\{COSMIC_HOME_CONFIG\.primaryAction\}/)
  assert.ok(component.indexOf('href="/rdv/sebastien-seguin?src=home-hero"') < component.indexOf('href="/formation"'))
  assert.doesNotMatch(app, /<section id="sebastien"/)
  assert.match(component, /Sébastien Seguin, médium et formateur/)
  assert.ok(app.indexOf('<ConsultationSection id="consulter"') < app.indexOf('<section id="formation"'))
  assert.doesNotMatch(component, /CosmicDock|cosmic-dock__item|href: '\/agents'/)
})

test('cosmic motion is CSS-only, responsive and disabled for reduced motion', async () => {
  const [component, styles] = await Promise.all([
    readFile(componentPath, 'utf8'),
    readFile(stylesPath, 'utf8'),
  ])

  assert.match(component, /cosmic-sphere/)
  assert.match(component, /cosmic-orbit--outer/)
  // Le clignement de l'œil est revenu à la demande de Sébastien (26/09).
  assert.match(component, /cosmic-library__eye-blink/)
  assert.match(component, /cosmic-library__eyelid--upper/)
  assert.match(component, /cosmic-library__eyelid--lower/)
  assert.match(component, /cosmic-library__blink-seam/)
  assert.match(component, /--sphere-x', `\$\{x \* 8\}px`/)
  assert.doesNotMatch(component, /cosmic-satellite/)
  assert.match(styles, /@media \(prefers-reduced-motion: reduce\)/)
  assert.match(styles, /@media \(max-width: 760px\)/)
  assert.match(styles, /transform: translateY\(var\(--dock-lift\)\) scale\(var\(--dock-scale\)\)/)
  assert.match(styles, /animation: cosmic-blink-upper 15s/)
  assert.match(styles, /animation: cosmic-blink-lower 15s/)
  assert.match(styles, /99\.1%, 99\.25% \{ transform: translateY\(0\); \}/, 'un seul clignement par cycle (demande du 26/09)')
  assert.match(styles, /\.cosmic-dock__detail \{[\s\S]*display: -webkit-box;[\s\S]*-webkit-line-clamp: 2;/)
  assert.match(styles, /\.cosmic-library,[\s\S]*animation: none !important/)
  assert.doesNotMatch(component, /three|webgl|canvas/i)
})

test('logo treatment has no rectangular panel and the navigation uses the cosmic glass system', async () => {
  const [styles, designSystem] = await Promise.all([
    readFile(stylesPath, 'utf8'),
    readFile(designSystemPath, 'utf8'),
  ])

  assert.match(styles, /\.cosmic-library__brand \{[\s\S]*border: 0;[\s\S]*background: transparent;/)
  assert.match(styles, /\.cosmic-library__brand-aura/)
  assert.match(styles, /\.cosmic-nav > div \{[\s\S]*border-radius: 999px;[\s\S]*backdrop-filter: blur\(22px\)/)
  assert.match(designSystem, /--cosmic-surface:/)
  assert.match(designSystem, /--cosmic-shadow-float:/)
})

test('homepage distinguishes paid offers on light blue blocks from free experiences', async () => {
  const [discover, consultations, boutique, growth] = await Promise.all([
    readFile(new URL('../src/components/DiscoverSection.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/components/ConsultationSection.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/components/BoutiqueEcommerce.jsx', import.meta.url), 'utf8'),
    readFile(new URL('../src/components/HomeGrowthPath.jsx', import.meta.url), 'utf8'),
  ])

  const chronosphere = discover.slice(discover.indexOf('function ChronosphereFeature('))
  const freeSection = discover.slice(discover.indexOf('export default function DiscoverSection('))
  assert.match(chronosphere, /Où en êtes-vous dans votre cycle/)
  assert.match(chronosphere, /bloc-clair relative overflow-hidden/)
  assert.doesNotMatch(chronosphere, /on-dark|#1A1535/)
  assert.doesNotMatch(freeSection, /DiscoverCard|Tirage test offert|Défi Intuition/)
  assert.match(growth, /Tirage test offert/)
  assert.match(growth, /Exercice d’intuition du jour/)
  assert.match(growth, /href="\/oracle#tirage-gratuit"/)
  assert.match(growth, /href="\/defi-intuition"/)
  assert.match(consultations, /bloc-clair grid overflow-hidden/)
  assert.match(consultations, /bg-gold px-6 py-3/)
  assert.match(boutique, /isForSale = product\.availability === 'available'/)
  assert.match(boutique, /isForSale \? 'bloc-clair' : 'bg-white'/)
  assert.match(boutique, /bloc-clair mb-6 grid overflow-hidden/)
  assert.match(growth, /const paid = step\.label === 'Commencer' \|\| step\.label === 'Se former'/)
  assert.doesNotMatch(growth, /export function ArcheSection|<section id="arche"/)
})
