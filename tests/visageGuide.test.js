import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { ETAPES, QUESTIONS, TOLERANCE, choixAuToucher, etapeSuivante, etapesPour, nomChoix, portraitExemple, recitPortrait } from '../src/lib/visageGuide.js'

const reperes = JSON.parse(readFileSync(new URL('../src/data/visageGuideAudio.json', import.meta.url)))
const racine = new URL('../', import.meta.url)

test('chaque étape a sa voix et des repères qui suivent le déroulé', () => {
  for (const e of ETAPES) {
    assert.ok(statSync(new URL(`public/audio/visage-guide/${e.id}.mp3`, racine)).size > 20000, e.id)
    const r = reperes[e.id]
    assert.ok(r.duree > 3, e.id)
    if (e.type !== 'question') continue
    assert.deepEqual(r.options.map((o) => o.valeur), e.options.map((o) => o.valeur))
    r.options.forEach((o, i) => assert.ok(o.debut > (r.options[i - 1]?.debut || 0) && o.debut < r.duree))
  }
})

test('un toucher répond à la dernière proposition, avec une petite tolérance', () => {
  const o = reperes.forme.options
  assert.equal(choixAuToucher(o, o[0].debut - 0.1), null, 'avant la première proposition, rien')
  assert.equal(choixAuToucher(o, o[0].debut + 0.2), 'femme')
  assert.equal(choixAuToucher(o, o[1].debut + TOLERANCE - 0.1), 'femme', 'toucher un peu tardif')
  assert.equal(choixAuToucher(o, o[1].debut + TOLERANCE + 0.1), 'homme')
  assert.equal(choixAuToucher(o, reperes.forme.duree), 'lumiere')
})

test('l’âge n’est pas demandé pour une lumière, et la séance va jusqu’au bout', () => {
  assert.equal(etapeSuivante('forme', { forme: 'lumiere' }).id, 'regard')
  assert.equal(etapeSuivante('forme', { forme: 'femme' }).id, 'age')
  assert.equal(etapeSuivante('forme', {}).id, 'age')
  assert.equal(etapeSuivante('retour', {}), null)
  let e = ETAPES[0]; let n = 1
  while ((e = etapeSuivante(e.id, {}))) n += 1
  assert.equal(n, etapesPour({}).length)
})

test('le texte reprend seulement ce qui a été ressenti', () => {
  assert.deepEqual(recitPortrait({ forme: 'femme', age: 'age', cote: 'gauche', regard: 'tendresse', couleur: 'bleu', lieu: 'foret' }), [
    'Vous avez ressenti une femme très âgée, à votre gauche.', 'Ce qui s’en dégageait pour vous : de la tendresse.', 'Une lumière bleue l’entourait, dans une forêt.'])
  assert.deepEqual(recitPortrait({}), ['Vous avez ressenti une présence.'])
  assert.equal(recitPortrait({ forme: 'lumiere', age: 'age' })[0], 'Vous avez ressenti une lumière, sans visage.')
  assert.equal(nomChoix('couleur', undefined), 'Je ne sais pas')
})

test('aucun visage inventé, et chaque portrait d’exemple existe', () => {
  assert.equal(portraitExemple({}), 'lumiere')
  assert.equal(portraitExemple({ forme: 'homme' }), 'homme-mur')
  for (const forme of ['femme', 'homme']) for (const age of ['jeune', 'mur', 'age']) assert.ok(existsSync(new URL(`public/images/visage-guide/${portraitExemple({ forme, age })}.webp`, racine)))
})

test('textes : pas de tiret long, pas de promesse ni de défunt', () => {
  const fichiers = ['src/lib/visageGuide.js', 'src/components/visage/VisageGuidePage.jsx']
  for (const f of fichiers) assert.doesNotMatch(readFileSync(new URL(f, racine), 'utf8'), /[—–]/, f)
  const dit = ETAPES.flatMap((e) => e.type === 'recit' ? e.phrases.map((p) => p[0]) : [e.intro[0], ...e.options.map((o) => o.dire || '')]).join(' ')
  assert.doesNotMatch(dit, /défunt|avenir|prédi|garanti|guéri/i)
  assert.equal(QUESTIONS.length, 6)
})

test('la démonstration reste fermée sur le site public', () => {
  const s = readFileSync(new URL('src/components/visage/VisageGuide.jsx', racine), 'utf8')
  assert.match(s, /mediumia\\\.fr\$/)
  assert.match(s, /pas encore ouverte/)
})
