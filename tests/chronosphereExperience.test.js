import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { splitLevers, splitTwoPaths, twoPathCards, leverCards } from '../lib/chronosphereBlocks.js'
import { getChronosphereReading, READING_SECTION_TITLES } from '../lib/chronosphereReading.js'
import { buildChronosphereMaxSnapshot } from '../lib/chronosphereMaxSnapshot.js'
import { compareChronosphereSnapshots } from '../lib/chronosphereMaxCompare.js'
import { buildChronosphereEmail } from '../lib/chronosphereEmail.js'
import { STARS, toggleStar } from '../src/lib/chronosphereStars.js'
import { buildChronosphereCalendar } from '../src/lib/chronosphereCalendar.js'
import { requestChronosphereReading } from '../src/lib/chronosphereRequest.js'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')

// Forme exacte des lectures livrées : tout sur une seule ligne.
const PATHS = 'Si tu maintiens la dynamique actuelle, l’attente se prolonge. Le projet reste une idée. En revanche, si tu modifies l’élément clé, une étape devient possible. Elle se construit.'
const LEVERS = 'À faire maintenant : écris une première version. À préparer : un rendez-vous entre le 11 et le 17 février 2027. À ne pas forcer : une réponse autour du 23 mars 2027.'

const result = {
  theme: 'travail',
  cards: [{ number: 17, name: 'Carte', block: 'Bloc', density: 'Dense', gesture: 'Geste.', decree: 'Décret.' }],
  reading: {
    summary30s: 'Résumé.',
    sections: READING_SECTION_TITLES.map((title, index) => ({ title, content: index === 6 ? PATHS : index === 7 ? LEVERS : 'Texte.' })),
    realignmentAct: { gesture: 'Geste.', decree: 'Décret.' },
  },
}

test('les deux chemins et les trois leviers sont séparés, sans perdre un mot', () => {
  const paths = splitTwoPaths(PATHS)
  assert.equal(`${paths.current} ${paths.changed}`, PATHS)
  assert.match(paths.changed, /^En revanche, si tu modifies/)
  assert.deepEqual(twoPathCards(PATHS).map((card) => card.text), [
    'L’attente se prolonge. Le projet reste une idée.',
    'En revanche, si tu modifies l’élément clé, une étape devient possible. Elle se construit.',
  ])
  assert.deepEqual(leverCards(LEVERS).map((card) => card.text), [
    'Écris une première version.',
    'Un rendez-vous entre le 11 et le 17 février 2027.',
    'Une réponse autour du 23 mars 2027.',
  ])
})

test('un texte inattendu est laissé entier plutôt que mal découpé', () => {
  for (const value of ['', null, 'Un texte libre.', 'Si tu maintiens la dynamique actuelle, tout reste ainsi.']) assert.equal(splitTwoPaths(value), null)
  for (const value of ['', null, 'À préparer : un appel.', 'Intro. À faire maintenant : a. À préparer : b. À ne pas forcer : c.']) assert.equal(splitLevers(value), null)
})

test('la page, l’e-mail et la mémoire MAX reçoivent la même séparation, même pour une ancienne lecture', () => {
  const sections = getChronosphereReading(result).sections
  assert.equal(sections[6].content.split('\n\n').length, 2)
  assert.equal(sections[7].content.split('\n\n').length, 3)
  assert.equal(getChronosphereReading({ ...result, reading: { ...result.reading, sections } }).sections[7].content, sections[7].content)
  assert.match(buildChronosphereEmail(result).text, /une première version\.\n\nÀ préparer/)
  assert.deepEqual(buildChronosphereMaxSnapshot(result).levers.map((lever) => lever.key), ['now', 'prepare', 'doNotForce'])
  assert.equal(buildChronosphereMaxSnapshot(result).levers[0].text, 'écris une première version.')
})

test('MAX ne présente pas un changement de moteur comme un mouvement du ciel', () => {
  const snapshot = (engine, peak) => buildChronosphereMaxSnapshot({ ...result, engineVersion: engine, sky: { timing: { quality: 'porteuse', primary: { start: peak, peak, end: peak } } } })
  const moved = (a, b) => compareChronosphereSnapshots(a, b).facts.some((fact) => fact.kind === 'primary_window_moved')
  assert.equal(moved(snapshot('v2', '2027-01-01'), snapshot('v3', '2027-02-01')), false)
  assert.equal(moved(snapshot('v3', '2027-01-01'), snapshot('v3', '2027-02-01')), true)
})

test('l’e-mail d’un tirage offert ne parle plus d’un pack de trois', () => {
  const token = 'a'.repeat(43)
  assert.match(buildChronosphereEmail(result, { packToken: token, creditsRemaining: 0, creditsTotal: 1 }).html, /Votre tirage offert est maintenant utilisé/)
  assert.match(buildChronosphereEmail(result, { packToken: token, creditsRemaining: 0, creditsTotal: 3 }).html, /Votre pack de 3 tirages est maintenant terminé/)
})

test('la sphère porte les 58 nombres, tous distincts et assez espacés pour le doigt', () => {
  assert.deepEqual(STARS.map((star) => star.number), Array.from({ length: 58 }, (_, i) => i + 1))
  let nearest = Infinity
  STARS.forEach((a, i) => STARS.slice(i + 1).forEach((b) => { nearest = Math.min(nearest, Math.hypot(a.x - b.x, a.y - b.y)) }))
  assert.ok((nearest / 100) * 318 >= 24, `écart minimal ${((nearest / 100) * 318).toFixed(1)} px`)
})

test('toucher une étoile remplit puis libère les trois places, dans l’ordre', () => {
  let numbers = ['', '', '']
  for (const n of [17, 31, 44]) numbers = toggleStar(numbers, n)
  assert.deepEqual(numbers, ['17', '31', '44'])
  assert.deepEqual(toggleStar(numbers, 5), numbers)
  assert.deepEqual(toggleStar(toggleStar(numbers, 31), 5), ['17', '5', '44'])
})

test('l’agenda contient les périodes, sans thème, question ni donnée personnelle', () => {
  const timing = { primary: { start: '2027-02-11', end: '2027-02-28' }, alternatives: [{ start: '2027-01-08', end: '2027-01-14' }], caution: { start: '2026-12-30', end: '2026-12-31' } }
  const ics = buildChronosphereCalendar(timing, new Date('2026-12-25T10:00:00Z'))
  assert.equal(ics.match(/BEGIN:VEVENT/g).length, 3)
  assert.match(ics, /DTSTART;VALUE=DATE:20270211\r\nDTEND;VALUE=DATE:20270301/)
  assert.match(ics, /DTEND;VALUE=DATE:20270101/)
  assert.doesNotMatch(ics, /travail|naissance|@(?!mediumia\.fr)/i)
  assert.ok(ics.split('\r\n').every((line) => Buffer.byteLength(line) <= 75))
  assert.equal(buildChronosphereCalendar(null), null)
})

const reply = (status, body) => ({ status, ok: status < 400, json: async () => body })
async function run(answers) {
  const bodies = []
  let clock = 0
  const output = await requestChronosphereReading({ numbers: [1, 2, 3] }, {
    fetchImpl: async (_url, options) => {
      bodies.push(options.body)
      const answer = answers[Math.min(bodies.length - 1, answers.length - 1)]
      if (answer instanceof Error) throw answer
      return answer
    },
    wait: async (ms) => { clock += ms },
    now: () => clock,
  })
  return { output, bodies }
}

test('une coupure pendant la lecture renvoie exactement la même demande', async () => {
  const { output, bodies } = await run([new TypeError('Load failed'), reply(409, { error: 'draw_token_in_progress' }), reply(200, { reading: {} })])
  assert.equal(output.ok, true)
  assert.equal(bodies.length, 3)
  assert.equal(new Set(bodies).size, 1)
})

test('une vraie erreur n’est pas répétée, et l’attente a une fin', async () => {
  const refused = await run([reply(403, { error: 'draw_token_no_credits', message: 'x' })])
  assert.equal(refused.bodies.length, 1)
  const lost = await run([new TypeError('Load failed')])
  assert.equal(lost.output.ok, false)
  assert.match(lost.output.data.message, /Rien n’est perdu/)
  assert.ok(lost.bodies.length < 60)
})

test('le serveur s’arrête avant qu’une seconde demande puisse reprendre le tirage', () => {
  assert.ok(JSON.parse(read('vercel.json')).functions['api/oracle-interpret.js'].maxDuration < 300)
  assert.match(read('lib/oracleTimeline.js'), /profile\.birthTimeUnknown\) return res\.status\(400\)[^\n]*heure exacte de naissance est nécessaire/)
})

test('le brouillon reste dans l’onglet et disparaît avec la lecture', () => {
  const draft = read('src/lib/chronosphereDraft.js')
  assert.doesNotMatch(draft, /localStorage/)
  assert.match(read('src/components/ChronospherePage.jsx'), /if \(result\) \{ clearChronosphereDraft\(\); return \}/)
})

test('formulaire rempli sans offre : le bouton répond et montre l’étape manquante', () => {
  const page = read('src/components/ChronospherePage.jsx')
  assert.doesNotMatch(page, /disabled=\{[^}]*!selectedProduct/)
  assert.match(page, /if \(!selectedProduct\) \{\n\s+setOfferMissing\(true\)[\s\S]{0,120}return/)
  assert.match(page, /Il vous reste à choisir le tirage unique/)
})

test('un lien personnel collé dans une page déjà ouverte est repris', () => {
  const page = read('src/components/ChronospherePage.jsx')
  assert.match(page, /addEventListener\('hashchange', onHashChange\)/)
  assert.match(page, /\}, \[resumeRequest\]\)/)
})
