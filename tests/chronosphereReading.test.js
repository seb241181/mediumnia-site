import test from 'node:test'
import assert from 'node:assert/strict'
import {
  CHRONOSPHERE_ENGINE_VERSION,
  CHRONOSPHERE_SCHEMA_VERSION,
  READING_SECTION_TITLES,
  parseLegacyChronosphereReading,
  readingToInterpretation,
  sansTiretsLongs,
  validateChronosphereReading,
} from '../lib/chronosphereReading.js'

function completeReading() {
  return {
    summary30s: 'Le tirage montre une dynamique claire et progressive.',
    direction: null,
    sections: READING_SECTION_TITLES.map((title) => ({ title, content: `Contenu ${title}` })),
    realignmentAct: { gesture: 'Poser une main sur le coeur.', decree: 'Je choisis mon axe.' },
  }
}

test('Chronosphere V2 exposes stable schema and engine versions', () => {
  assert.equal(CHRONOSPHERE_SCHEMA_VERSION, 'chronosphere-v2')
  assert.equal(CHRONOSPHERE_ENGINE_VERSION, 'chronosphere-999-58-v3')
})

test('structured V2 reading requires the 30-second summary, 9 sections and realignment act', () => {
  const validation = validateChronosphereReading(completeReading())
  assert.equal(validation.valid, true)
  assert.equal(validation.reading.sections.length, 9)
  assert.match(readingToInterpretation(validation.reading), /Résumé en 30 secondes/)
  assert.match(readingToInterpretation(validation.reading), /9\. La question que Chronosphère vous renvoie/)
})

test('structured V2 reading accepts conditional closure and why-now evidence', () => {
  const reading = completeReading()
  reading.closure = {
    stillOpen: 'Une décision reste ouverte.',
    mainLock: 'Le besoin de certitude.',
    opensAfterClosure: 'Un test concret.',
  }
  reading.whyNow = [
    {
      calculated: 'Jupiter trigone Mercure natal — orbe 1.2°.',
      interpretation: 'La période soutient la clarification symbolique.',
    },
  ]
  const validation = validateChronosphereReading(reading)
  assert.equal(validation.valid, true)
  assert.equal(validation.reading.closure.mainLock, 'Le besoin de certitude.')
  assert.equal(validation.reading.whyNow[0].calculated, 'Jupiter trigone Mercure natal, orbe 1.2°.')
  assert.match(readingToInterpretation(validation.reading), /Pourquoi maintenant/)
})

test('structured V2 reading rejects missing sections before storage', () => {
  const invalid = completeReading()
  invalid.sections = invalid.sections.slice(0, 8)
  const validation = validateChronosphereReading(invalid)
  assert.equal(validation.valid, false)
  assert.deepEqual(validation.missingSections, ['La question que Chronosphère vous renvoie'])
})

test('legacy interpretation remains readable without modifying historical data', () => {
  const legacy = `La tendance du tirage
Tendance favorable
Une dynamique claire ressort.

1. La photographie de l'instant
Le présent se clarifie.

2. La fréquence principale
La carte principale donne l'axe.`

  const reading = parseLegacyChronosphereReading(legacy, { gesture: 'Respirer.', decree: 'Je reviens à mon axe.' })
  assert.equal(reading.direction.label, 'Tendance favorable')
  assert.equal(reading.sections[0].title, "La photographie de l'instant")
  assert.equal(reading.realignmentAct.gesture, 'Respirer.')
})

test('aucun tiret long ne reste dans une lecture, même déjà enregistrée', () => {
  const cas = {
    'Un passage — pas une fin — demande un choix.': 'Un passage, pas une fin, demande un choix.',
    'Avance du 11–17 février 2027.': 'Avance du 11 au 17 février 2027.',
    'Agis en 2027 — 3 leviers suffisent.': 'Agis en 2027, 3 leviers suffisent.',
    '— Premier point\n— Second point': 'Premier point\nSecond point',
    'Tout est prêt. — Avance —': 'Tout est prêt. Avance',
    'Peut-être un rendez-vous.': 'Peut-être un rendez-vous.',
  }
  for (const [avant, apres] of Object.entries(cas)) assert.equal(sansTiretsLongs(avant), apres)

  const reading = completeReading()
  reading.summary30s = 'Une porte — la vôtre — s’ouvre.'
  reading.sections = reading.sections.map((section) => ({ ...section, content: `${section.content} — suite` }))
  reading.sections[7].content = 'À faire maintenant — écris. À préparer — appelle. À ne pas forcer — une réponse.'
  const { valid, reading: propre } = validateChronosphereReading(reading)
  assert.equal(valid, true)
  assert.doesNotMatch(JSON.stringify(propre) + readingToInterpretation(propre), /[–—]/)
  assert.equal(propre.sections[7].content, 'À faire maintenant : écris.\n\nÀ préparer : appelle.\n\nÀ ne pas forcer : une réponse.')
})
