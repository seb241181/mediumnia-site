// Redessine les cartes : node scripts/lignes-de-temps/dessiner.mjs <dossier> [numéros…]
// Chromium (Playwright) transforme chaque SVG en WebP ; rien n'est exécuté au build du site.
import { createRequire } from 'node:module'
import { mkdirSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { Toile } from './pinceaux.mjs'
import premieres from './cartes-01-30.mjs'
import dernieres from './cartes-31-58.mjs'
import { astre, dos, NOMS_ASTRES } from './dos-et-planetes.mjs'


const CARTES = { ...premieres, ...dernieres }
const [, , out = 'public/images/lignes-de-temps', ...only] = process.argv
const { chromium } = createRequire(import.meta.url)('playwright')

export function dessiner(numero) {
  const toile = new Toile(numero)
  CARTES[numero](toile)
  return toile.svg()
}

const browser = await chromium.launch()
const page = await browser.newPage()

async function enregistrer(svg, sorties) {
  const images = await page.evaluate(async ([source, tailles]) => {
    const img = new Image()
    img.src = URL.createObjectURL(new Blob([source], { type: 'image/svg+xml' }))
    await img.decode()
    return tailles.map(([w, h, q]) => {
      const canvas = Object.assign(document.createElement('canvas'), { width: w, height: h })
      const ctx = canvas.getContext('2d')
      ctx.imageSmoothingQuality = 'high'
      ctx.drawImage(img, 0, 0, w, h)
      return canvas.toDataURL('image/webp', q).split(',')[1]
    })
  }, [svg, sorties.map(([, ...taille]) => taille)])
  images.forEach((image, index) => writeFileSync(join(out, sorties[index][0]), Buffer.from(image, 'base64')))
}

const GRANDE = [640, 960, 0.8]
const MINI = [240, 360, 0.78]
const list = only.length ? only.map(Number) : Object.keys(CARTES).map(Number)
for (const dossier of ['mini', 'astres']) mkdirSync(join(out, dossier), { recursive: true })
for (const numero of list) {
  const nom = `${String(numero).padStart(2, '0')}.webp`
  await enregistrer(dessiner(numero), [[nom, ...GRANDE], [`mini/${nom}`, ...MINI]])
}
if (!only.length) {
  const toile = new Toile(58)
  dos(toile)
  await enregistrer(toile.svg({ ombre: false }), [['dos.webp', 360, 540, 0.82]])
  for (const nom of NOMS_ASTRES) await enregistrer(astre(nom), [[`astres/${nom}.webp`, 180, 180, 0.86]])
}
await browser.close()
console.log(`${list.length} cartes dessinées dans ${out}`)
