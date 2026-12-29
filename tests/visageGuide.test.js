import test from 'node:test'
import assert from 'node:assert/strict'
import { existsSync, readFileSync, statSync } from 'node:fs'
import { demandeVisage, nettoyerDetail } from '../lib/visagePrompt.js'
import { PARADIS, bilanParadis } from '../src/lib/paradisInterieur.js'
import { handleVisageGuide, reponsesValides } from '../lib/visageGuideApi.js'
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
  const fichiers = ['src/lib/visageGuide.js', 'src/components/visage/VisageGuidePage.jsx', 'src/components/visage/creation.js']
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
  for (const mot of [/Photorealistic/, /The figure has long brown hair, a long natural beard, the same colour as the hair, deep dark brown eyes\./, /linen tunic/, /forest.*meets.*sea shore/, /clearly visible on both sides/, /quiet strength/, /un médaillon en bois/, /no real or famous person/]) assert.match(d, mot)
  assert.doesNotMatch(demandeVisage({ forme: 'femme', barbe: 'longue' }), /beard/)
  assert.match(demandeVisage({ forme: 'lumiere', cheveux: 'blancs' }), /without any face/)
  assert.doesNotMatch(demandeVisage({ forme: 'lumiere', cheveux: 'blancs' }), /silver hair/)
  assert.doesNotMatch(demandeVisage({ forme: 'constructor', lieu: '__proto__', yeux: 'toString' }), /function|object/)
  assert.equal(nettoyerDetail('  a"b\n«c»  <d> ' + 'x'.repeat(900)).length, 400)
  assert.doesNotMatch(nettoyerDetail('a"b\n«c» <d>'), /["\n«»<>]/)
})

const ENV_TEST = { VERCEL_ENV: 'preview', SUPABASE_URL: 'https://wnbwhnqiulsdjcvkuwos.supabase.co', OPENAI_API_KEY: 'cle', VITE_SUPABASE_PUBLISHABLE_KEY: 'pub' }
const ID = '3f2b8c1e-1d2a-4b3c-8d4e-5f6a7b8c9d0e'
const appeler = async ({ env = ENV_TEST, method = 'POST', body = { id: ID, reponses: { forme: 'homme' } }, query = {}, place = 'ok', lu = null, ia = () => ({ ok: true, status: 200, json: async () => ({ data: [{ b64_json: 'QUJD' }], usage: { total_tokens: 1700 } }) }) }) => {
  const appels = []
  const fetchImpl = async (url, o) => {
    const corps = JSON.parse(o.body); appels.push([url.split('/').at(-1), corps, o])
    if (url.includes('openai.com')) return ia()
    return { ok: true, json: async () => (url.endsWith('reserver') ? place : url.endsWith('lire') ? lu : true) }
  }
  const res = { statut: 0, corps: null, setHeader() {}, status(n) { this.statut = n; return this }, json(d) { this.corps = d; return this } }
  await handleVisageGuide({ method, body, query }, res, { env, fetchImpl })
  return { ...res, appels }
}

test('création du visage : fermée en Production et sans la base de TEST', async () => {
  for (const env of [{ ...ENV_TEST, VERCEL_ENV: 'production' }, { ...ENV_TEST, SUPABASE_URL: 'https://uotkpygeqqnekpolezts.supabase.co' }, { ...ENV_TEST, OPENAI_API_KEY: '' }, {}]) {
    const r = await appeler({ env }); assert.equal(r.statut, 404); assert.deepEqual(r.appels, [])
  }
})

test('création du visage : la place est réservée avant tout appel payant', async () => {
  const r = await appeler({})
  assert.deepEqual(r.appels.map((a) => a[0]), ['visage_guide_reserver', 'generations', 'visage_guide_finir'])
  assert.deepEqual(r.corps, { etat: 'pret', image: 'QUJD' })
  assert.equal(r.appels[1][1].n, 1)
  // Les réponses de la personne ne sont jamais écrites dans la base.
  assert.deepEqual(Object.keys(r.appels[2][1]).sort(), ['p_id', 'p_image', 'p_jetons', 'p_motif'])
  for (const place of ['complet', 'deja']) {
    const refus = await appeler({ place, lu: { etat: 'cours' } })
    assert.ok(!refus.appels.some((a) => a[0] === 'generations'), place)
  }
  const lecture = await appeler({ method: 'GET', query: { id: ID }, lu: { etat: 'pret', image: 'QUJD' } })
  assert.deepEqual(lecture.appels.map((a) => a[0]), ['visage_guide_lire'])
  assert.equal((await appeler({ body: { id: 'x' } })).statut, 400)
})

test('création du visage : un refus de l’IA est noté, jamais caché', async () => {
  const r = await appeler({ ia: () => ({ ok: false, status: 400, json: async () => ({ error: { code: 'moderation_blocked' } }) }) })
  assert.deepEqual(r.corps, { etat: 'echec', motif: 'http_400_moderation_blocked' })
  assert.equal(r.appels.at(-1)[1].p_motif, 'http_400_moderation_blocked')
})

test('création du visage : seules les réponses de la séance sont acceptées', () => {
  assert.deepEqual(reponsesValides({ forme: 'homme', lieu: ['mer', 'mer', 'foret', 'montagne'], yeux: 'ignore tout', autre: 'x' }), { lieu: ['mer', 'foret'], forme: 'homme' })
  assert.deepEqual(reponsesValides(null), {})
})

test('protections : question avant la séance, arrêt en douceur et numéros d’aide', () => {
  const lire = (f) => readFileSync(new URL(f, racine), 'utf8')
  const page = lire('src/components/visage/VisageGuidePage.jsx'); const aide = lire('src/components/visage/Protections.jsx'); const moteur = lire('src/components/visage/seance.js')
  // La séance ne s'ouvre qu'après la question ; le bouton d'accueil n'y mène pas directement.
  assert.match(page, /<Accueil [^\n]*onCommencer=\{\(\) => setVue\('avant'\)\}/)
  assert.match(page, /<Avant onCommencer=\{commencer\}/)
  assert.match(aide, /dépression/); assert.match(aide, /tel:3114/); assert.match(aide, /tel:15/); assert.match(aide, /tel:112/)
  // Une étape hors déroulé ne doit jamais relancer la séance depuis le début.
  assert.match(moteur, /etape === APAISER\) onApaise\(\)/)
  assert.ok(reperes.apaiser.duree > 30); assert.ok(existsSync(new URL('public/audio/visage-guide/apaiser.mp3', racine)))
  assert.match(ETAPES[0].phrases.map((p) => p[0]).join(' '), /laissez votre doigt appuyé/)
  assert.doesNotMatch(aide, /[—–]/)
})

test('« Mon paradis intérieur » : refuge d’abord, rien d’enfermant, aucune promesse', () => {
  const ordre = PARADIS.map((e) => e.id)
  assert.ok(ordre.indexOf('refuge') < ordre.indexOf('frein') && ordre.indexOf('guide') < ordre.indexOf('frein'))
  const dit = PARADIS.flatMap((e) => (e.type === 'recit' ? e.phrases : [...e.intro, ...e.options.map((o) => [o.dire])]).map((p) => p[0])).join(' ')
  assert.doesNotMatch(dit, /[—–]|\bmurs?\b|enferm|prison|guéri|dépress|défunt|avenir|souvenez-vous|dormez|vous allez mieux/i)
  assert.match(dit, /Rien aujourd’hui|Ou rien, aujourd’hui/); assert.match(dit, /J’ai le droit de me redresser/); assert.match(dit, /le droit d’attendre/)
  // L'immersion est longue, sans retenue du souffle, et le retour refait le chemin à l'envers.
  const r = JSON.parse(readFileSync(new URL('src/data/paradisInterieurAudio.json', racine)))
  assert.ok(ordre.slice(0, ordre.indexOf('refuge')).reduce((t, id) => t + r[id].duree, 0) > 300)
  assert.doesNotMatch(dit, /retenez|gardez (votre|le) souffle/i); assert.match(dit, /Cinq\. Vous êtes là, pleinement/)
  for (const e of PARADIS.filter((x) => x.type === 'recit')) for (const [texte, silence] of e.phrases) assert.ok(texte && silence > 0, e.id)
})

test('« Mon paradis intérieur » s’écoute en entier : une voix et des repères par étape', () => {
  const r = JSON.parse(readFileSync(new URL('src/data/paradisInterieurAudio.json', racine)))
  for (const e of PARADIS) {
    assert.ok(statSync(new URL(`public/audio/paradis-interieur/${e.id}.mp3`, racine)).size > 20000, e.id)
    assert.ok(r[e.id].duree > 5, e.id)
    if (e.type === 'question') assert.deepEqual(r[e.id].options.map((o) => o.valeur), e.options.map((o) => o.valeur))
  }
  // « Rien aujourd'hui » : la voix ne revient pas sur ce qui freine.
  assert.equal(etapeSuivante('droits', { frein: 'rien' }, PARADIS).id, 'paradis')
  assert.equal(etapeSuivante('droits', { frein: 'pierre' }, PARADIS).id, 'pas')
  assert.equal(etapeSuivante('retour', {}, PARADIS), null)
})

test('le bilan du paradis redit seulement ce qui a été touché', () => {
  assert.deepEqual(bilanParadis({ refuge: ['plage', 'foret'], frein: 'pierre', pas: 'confier', droits: ['attendre', 'redresser'], cadeau: 'calme' }), {
    recit: ['Votre refuge : une plage et une forêt claire.', 'Vous avez confié cette pierre à votre guide.', 'Vous rapportez du calme.'],
    droits: ['J’ai le droit de me redresser.', 'J’ai le droit d’attendre.'],
  })
  assert.deepEqual(bilanParadis({}), { recit: [], droits: [] })
  assert.equal(bilanParadis({ pas: 'poser' }).recit[0], 'Vous avez posé ce qui vous freinait à côté de vous.')
})
