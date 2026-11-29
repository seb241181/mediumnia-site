import test from 'node:test'
import assert from 'node:assert/strict'
import { drawQuizStoryImage } from '../src/lib/quizShareImage.js'
import { CHANNELS, LABELS, TITLES, formatMean } from '../src/lib/quizPerceptionV3.js'
import { readFile } from 'node:fs/promises'

function fakeCanvas() {
  const texts = [], rects = []
  const gradient = { addColorStop() {} }
  const ctx = {
    createLinearGradient: () => gradient,
    createRadialGradient: () => gradient,
    fillText(text, x, y) { texts.push({ text, x, y, font: this.font }) },
    measureText(text) { return { width: text.length * 22 } },
    roundRect(...args) { rects.push(args) },
    fillRect() {}, beginPath() {}, arc() {}, fill() {}, save() {}, restore() {},
    moveTo() {}, lineTo() {}, closePath() {}, ellipse() {}, stroke() {}, drawImage() {},
  }
  return { canvas: { getContext: () => ctx }, texts, rects }
}

test('story V3 keeps the exact dynamic scores, title, response counts and discreet domain', async () => {
  const previous = globalThis.Image
  // No network access or real logo needed for this layout test.
  globalThis.Image = class { set src(value) { this.onerror() } }
  try {
    for (const means of [[2, 2, 3, 2.75], [0, null, 1, 0.25]]) {
      const {canvas, texts, rects} = fakeCanvas()
      const channels = Object.fromEntries(CHANNELS.map((c,i) => [c,{mean:means[i], count:means[i]===null?0:i===2?3:4}]))
      const kind = means[1]===null?'partial':'two-close'
      // Choose only an actual supported title key; the rendering must use TITLES.
      const supportedKind = Object.hasOwn(TITLES,kind)?kind:Object.keys(TITLES)[0]
      await drawQuizStoryImage(canvas,{version:'3.0',kind:supportedKind,channels})
      assert.equal(canvas.width,1080)
      assert.equal(canvas.height,1920)
      assert.ok(texts.some(x=>x.text===TITLES[supportedKind]))
      for(const c of CHANNELS) {
        assert.ok(texts.some(x=>x.text===LABELS[c]))
        assert.ok(texts.some(x=>x.text===formatMean(channels[c].mean)))
        assert.ok(texts.some(x=>x.text===channels[c].count+'/4 réponses valides'))
      }
      const signature = texts.find(x=>x.text==='mediumia.fr')
      assert.equal(signature.y,1500)
      assert.match(signature.font,/31px/)
      assert.ok(!texts.some(x=>/ne mesure pas un don/.test(x.text)))
      const fills = rects.filter(r=>r[2]!==800).map(r=>r[2])
      for(const mean of means.filter(v=>v!==null&&v>0&&v<3)) assert.ok(fills.includes(800*mean/3))
      assert.ok(rects.every(r=>r[2]>=0&&r[2]<=800))
    }
  } finally { if(previous===undefined)delete globalThis.Image;else globalThis.Image=previous }
})

test('homepage and desktop/mobile navigation target the existing quiz route', async () => {
  const hero=await readFile(new URL('../src/components/CosmicLibraryHero.jsx',import.meta.url),'utf8')
  const nav=await readFile(new URL('../src/components/SiteNav.jsx',import.meta.url),'utf8')
  assert.match(hero,/href="\/quiz-sensibilite"/)
  assert.match(hero,/Faire mon test gratuitement/)
  assert.match(nav,/label: 'Test gratuit', href: '\/quiz-sensibilite'/)
  assert.equal((nav.match(/SITE_NAV_ITEMS\.map/g)||[]).length,2)
})
