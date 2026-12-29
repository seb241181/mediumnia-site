import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { demandeVisage, nettoyerDetail } from '../lib/visagePrompt.js'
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

test('deux lieux ou deux ressentis : le second toucher vise la proposition en cours', () => {
  assert.deepEqual(ETAPES.filter((e) => e.plusieurs).map((e) => [e.id, e.plusieurs]), [['lieu', 2], ['regard', 2]])
  const o = reperes.lieu.options
  assert.equal(choixAuToucher(o, o[0].debut + 1, []), 'foret')
  assert.equal(choixAuToucher(o, o[0].debut + 2, ['foret']), null, 'toucher deux fois la même réponse ne change rien')
  assert.equal(choixAuToucher(o, o[1].debut + 0.3, ['foret']), 'mer', 'toucher rapide sur la suivante')
  const s = readFileSync(new URL('src/components/visage/seance.js', racine), 'utf8')
  assert.match(s, /if \(etape\.plusieurs && deja\.length \+ 1 < etape\.plusieurs\) return true/)
})

test('l’âge n’est pas demandé pour une lumière, et la séance va jusqu’au bout', () => {
  assert.equal(etapeSuivante('forme', { forme: 'lumiere' }).id, 'regard')
  assert.equal(etapeSuivante('forme', { forme: 'femme' }).id, 'age')
  assert.equal(etapeSuivante('forme', {}).id, 'age')
  assert.equal(etapeSuivante('cheveux', { forme: 'femme' }).id, 'yeux', 'la barbe n’est demandée que pour un homme')
  assert.equal(etapeSuivante('cheveux', { forme: 'homme' }).id, 'barbe')
  assert.equal(etapeSuivante('retour', {}), null)
  let e = ETAPES[0]; let n = 1
  while ((e = etapeSuivante(e.id, {}))) n += 1
  assert.equal(n, etapesPour({}).length)
})

test('le texte reprend seulement ce qui a été ressenti', () => {
  assert.deepEqual(recitPortrait({ forme: 'femme', age: 'age', cote: 'gauche', regard: ['tendresse'], couleur: 'bleu', lieu: ['foret'] }), [
    'Vous avez ressenti une femme très âgée, à votre gauche.', 'Ce qui s’en dégageait pour vous : de la tendresse.', 'Une lumière bleue l’entourait, dans une forêt.'])
  assert.deepEqual(recitPortrait({ forme: 'homme', cote: 'derriere', vetement: 'tunique', cheveux: 'longs-bruns', barbe: 'longue', yeux: 'marron', regard: ['force', 'paix'], lieu: ['mer', 'foret'] }), [
    'Vous avez ressenti un homme, derrière vous.', 'Vous avez perçu une tunique, des cheveux longs et bruns, une longue barbe et des yeux marron.',
    'Ce qui s’en dégageait pour vous : de la force et de la paix.', 'La rencontre s’est faite entre la forêt et la mer.'])
  assert.equal(recitPortrait({ forme: 'femme', barbe: 'longue', lieu: ['etoiles', 'mer'] }).join(' '), 'Vous avez ressenti une femme. La rencontre s’est faite au bord de la mer, sous un ciel étoilé.')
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
  const dit = ETAPES.flatMap((e) => e.type === 'recit' ? e.phrases.map((p) => p[0]) : [...e.intro.map((p) => p[0]), ...e.options.map((o) => o.dire || '')]).join(' ')
  assert.doesNotMatch(dit, /défunt|avenir|prédi|garanti|guéri/i)
  assert.equal(QUESTIONS.length, 10)
  // Les détails libres sont annoncés dès l'accueil, puis avant d'ouvrir les yeux.
  assert.match(ETAPES[0].phrases.at(-1)[0], /À la fin, vous pourrez tous les ajouter/)
  assert.match(dit, /Vous l’ajouterez dans un instant/)
})

test('la démonstration reste fermée sur le site public', () => {
  const s = readFileSync(new URL('src/components/visage/VisageGuide.jsx', racine), 'utf8')
  assert.match(s, /mediumia\\\.fr\$/)
  assert.match(s, /pas encore ouverte/)
})

test('demande à l’IA : portrait réaliste, décor visible, rien d’inventé', () => {
  const d = demandeVisage({ lieu: ['foret', 'mer'], forme: 'homme', cheveux: 'longs-bruns', barbe: 'longue', yeux: 'marron', vetement: 'tunique', regard: ['force'] }, 'un médaillon en bois')
  for (const mot of [/Photorealistic/, /long brown hair, a long natural beard, warm brown eyes/, /linen tunic/, /forest.*meets.*sea shore/, /clearly visible on both sides/, /quiet strength/, /un médaillon en bois/, /no real or famous person/]) assert.match(d, mot)
  assert.doesNotMatch(demandeVisage({ forme: 'femme', barbe: 'longue' }), /beard/)
  assert.match(demandeVisage({ forme: 'lumiere', cheveux: 'blancs' }), /without any face/)
  assert.doesNotMatch(demandeVisage({ forme: 'lumiere', cheveux: 'blancs' }), /silver hair/)
  assert.doesNotMatch(demandeVisage({ forme: 'constructor', lieu: '__proto__', yeux: 'toString' }), /function|object/)
  assert.equal(nettoyerDetail('  a"b\n«c»  <d> ' + 'x'.repeat(900)).length, 400)
  assert.doesNotMatch(nettoyerDetail('a"b\n«c» <d>'), /["\n«»<>]/)
})
