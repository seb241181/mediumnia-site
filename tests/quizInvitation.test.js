import test from 'node:test'
import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import { CHANNELS, TITLES, scorePerception, SITUATIONS } from '../src/lib/quizPerceptionV3.js'
import { EXERCISES, QUIZ_CONSENT_VERSION, quizInvitation } from '../src/lib/quizInvitation.js'
import { buildFormationEmailSequence, formationLeadConsent } from '../lib/formationEmailLead.js'
import { buildOracleEmailSequence } from '../lib/oracleEmailSequence.js'

const read = (path) => readFileSync(new URL(`../${path}`, import.meta.url), 'utf8')
const token = 'q'.repeat(43)
const nowMs = Date.parse('2026-12-27T09:00:00Z')

test('chaque résultat possible reçoit une invitation, avec un exercice réel et sans tiret long', () => {
  const seen = new Set()
  const cases = [...CHANNELS.map((c) => ({ kind: 'one', tendencies: [c] })), { kind: 'two', tendencies: ['V', 'S'] }, ...Object.keys(TITLES).map((kind) => ({ kind, tendencies: [] })), null]
  for (const result of cases) {
    const { title, text, exercise } = quizInvitation(result)
    assert.ok(title && text)
    assert.ok(EXERCISES.some(({ id }) => id === exercise))
    assert.doesNotMatch(title + text, /[—–]|undefined|\bdon\b|médium/i)
    seen.add(title)
  }
  for (const c of CHANNELS) assert.notEqual(quizInvitation({ kind: 'one', tendencies: [c] }).title, quizInvitation(null).title)
  assert.ok(seen.size >= 8)
  assert.match(quizInvitation({ kind: 'two', tendencies: ['V', 'S'] }).text, /des images intérieures que des sensations dans le corps/)
})

test('l’invitation suit le vrai calcul du quiz', () => {
  const answers = Object.fromEntries(SITUATIONS.flatMap((s) => s.items).map(([id, channel]) => [id, channel === 'S' ? 3 : 0]))
  assert.equal(quizInvitation(scorePerception(answers, {})).exercise, 'feu')
  assert.equal(quizInvitation(scorePerception(Object.fromEntries(Object.keys(answers).map((id) => [id, 1])), {})).exercise, 'intention')
})

test('le résultat ne quitte pas l’appareil : seuls l’adresse, l’accord et sa version sont envoyés', () => {
  const page = read('src/components/QuizSensibilitePage.jsx')
  const bodies = [...page.matchAll(/body: JSON\.stringify\((\{.*\})\)/g)].map((match) => match[1])
  assert.deepEqual(bodies, ["{ email: email.trim().toLowerCase(), consent: true, origin: 'quiz', consentVersion: QUIZ_CONSENT_VERSION }"])
  assert.match(page, /Vos réponses ne sont pas envoyées au serveur/)
  assert.match(page, /découvrir à la fin la Formation, ChronoSphère et l’Oracle/)
  assert.ok(page.indexOf('<ExerciseLead result={r}/>') < page.indexOf('<ShareResult result={r}/>'), 'invitation avant le partage')
})

test('le nouveau dernier e-mail part seulement avec le consentement qui l’annonce', () => {
  assert.equal(formationLeadConsent('quiz', QUIZ_CONSENT_VERSION).consentVersion, QUIZ_CONSENT_VERSION)
  assert.equal(formationLeadConsent('quiz', QUIZ_CONSENT_VERSION).sequenceVersion, 'mediumia-3-exercises-v2')
  for (const [origin, shown] of [['quiz', undefined], ['quiz', 'autre'], [undefined, QUIZ_CONSENT_VERSION], ['formation', QUIZ_CONSENT_VERSION]]) {
    const consent = formationLeadConsent(origin, shown)
    assert.notEqual(consent.consentVersion, QUIZ_CONSENT_VERSION)
    assert.equal(consent.sequenceVersion, 'mediumia-3-exercises-v1')
    const last = buildFormationEmailSequence({ unsubscribeToken: token, nowMs, origin, shownConsent: shown })[2]
    assert.doesNotMatch(last.html + last.text, /ChronoSphère|story-email/)
    assert.match(last.text, /25 modules, 4 niveaux et 84 exercices/)
    assert.match(last.html, /Découvrir le Module 1 à 29 €/)
  }
})

test('après le quiz : toujours 3 e-mails, et trois chemins à la fin du dernier seulement', () => {
  const sequence = buildFormationEmailSequence({ unsubscribeToken: token, nowMs, origin: 'quiz', shownConsent: QUIZ_CONSENT_VERSION })
  const before = buildFormationEmailSequence({ unsubscribeToken: token, nowMs, origin: 'quiz' })
  assert.equal(sequence.length, 3)
  assert.deepEqual(sequence.slice(0, 2), before.slice(0, 2))
  const last = sequence[2]
  for (const body of [last.html, last.text]) {
    assert.match(body, /Feu Rouge|FEU ROUGE/)
    for (const link of ['/formation?src=story-email#formation-decouverte', '/chronosphere?src=story-email', '/oracle?src=story-email#tirage-gratuit']) assert.ok(body.includes('https://mediumia.fr' + link), link)
    assert.match(body, /vous n’en recevrez pas d’autre/)
    assert.match(body, /depuis le quiz MediumIA/)
    assert.match(body, /Se désinscrire/)
    assert.doesNotMatch(body, /[—–]/)
  }
  assert.equal(last.html.match(/Découvrir le Module 1/g).length, 1)
  assert.ok(buildOracleEmailSequence({ unsubscribeToken: token })[2].text.includes('25 modules'))
})

test('le Pilotage mesure l’invitation vue et les retours du dernier e-mail', () => {
  const analytics = read('lib/mediumiaAnalytics.js')
  assert.match(analytics, /'quiz_email_optin_view'/)
  const source = new RegExp(analytics.match(/STORY_SOURCE_RE = \/(.*)\/\n/)[1])
  assert.ok(source.test('story-email') && source.test('story-email:formation_purchase_completed'))
  assert.match(read('src/components/rdv/PilotageDashboard.jsx'), /Retours depuis le dernier e-mail/)
  assert.match(read('api/rdv-admin.js'), /'story-email': \{ visits: 0, events: \{\} \}/)
})
