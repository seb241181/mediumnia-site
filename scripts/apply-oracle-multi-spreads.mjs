import { readFile, writeFile } from 'node:fs/promises'

const oracleTestPath = new URL('../src/components/OracleTest.jsx', import.meta.url)

function replaceRequired(source, before, after, label) {
  if (source.includes(after)) return source
  if (!source.includes(before)) throw new Error(`MediumIA Oracle multi-spreads patch drift: ${label}`)
  return source.replace(before, after)
}

let oracleTest = await readFile(oracleTestPath, 'utf8')

oracleTest = replaceRequired(
  oracleTest,
  `import { trackMediumiaMetric } from '../lib/mediumiaMetrics.js'`,
  `import { trackMediumiaMetric } from '../lib/mediumiaMetrics.js'
import {
  DEFAULT_ORACLE_SPREAD_ID,
  getOracleSpread,
  ORACLE_SPREADS,
} from '../data/oracleSpreads.js'`,
  'OracleTest spread imports',
)

oracleTest = replaceRequired(
  oracleTest,
  `  const [unsubscribeError, setUnsubscribeError] = useState(false)`,
  `  const [unsubscribeError, setUnsubscribeError] = useState(false)
  const [spreadId, setSpreadId] = useState(DEFAULT_ORACLE_SPREAD_ID)
  const spread = getOracleSpread(spreadId)`,
  'OracleTest spread state',
)

oracleTest = replaceRequired(
  oracleTest,
  `        body: JSON.stringify({ email: trimmedEmail, cardIds: ids }),`,
  `        body: JSON.stringify({ email: trimmedEmail, cardIds: ids, spreadId }),`,
  'OracleTest spread request',
)

oracleTest = replaceRequired(
  oracleTest,
  `                {['Ombre', 'Passage', 'Guérison'][idx]}`,
  `                {spread.positions[idx].label}`,
  'OracleTest dynamic position labels',
)

const formLine = `      <form onSubmit={handleSubmit} className="space-y-5">`
const spreadPicker = `${formLine}
        <details className="rounded-2xl border border-gold/25 bg-cream/60">
          <summary className="min-h-12 cursor-pointer px-4 py-3.5 font-georgia text-sm text-deep">
            Tirage : <strong>{spread.name}</strong> <span className="whitespace-nowrap text-gold underline underline-offset-4">Changer</span>
          </summary>
          <div className="grid gap-2 px-4 pb-4 sm:grid-cols-2">
            {ORACLE_SPREADS.map((option) => {
              const active = option.id === spreadId
              return (
                <button
                  key={option.id}
                  type="button"
                  onClick={() => setSpreadId(option.id)}
                  aria-pressed={active}
                  className={\`min-h-11 rounded-xl border-2 bg-white/75 px-4 py-2.5 text-left font-georgia text-sm text-deep transition-all \${active
                    ? 'border-gold/60 font-semibold'
                    : 'border-gold/20 hover:border-gold/45'
                  }\`}
                >
                  {option.name}
                </button>
              )
            })}
          </div>
          <p className="px-4 pb-4 font-georgia text-xs leading-relaxed text-mist">
            {spread.kind === 'free' ? 'Trois cartes lues ensemble, comme avec le jeu imprimé.' : spread.shortDescription}
          </p>
        </details>`

oracleTest = replaceRequired(
  oracleTest,
  formLine,
  spreadPicker,
  'OracleTest spread picker',
)

oracleTest = replaceRequired(
  oracleTest,
  `        <div className="mt-10 border-t border-gold/20 pt-8">
          <div className="grid grid-cols-3 gap-4 mb-8">`,
  `        <div className="mt-10 border-t border-gold/20 pt-8">
          <div className="mb-6 text-center">
            <p className="font-georgia text-xs uppercase tracking-[0.16em] text-gold">Structure choisie</p>
            <p className="mt-1 font-georgia text-base text-deep">{spread.name}</p>
          </div>
          <div className="grid grid-cols-3 gap-4 mb-8">`,
  'OracleTest result spread heading',
)

oracleTest = replaceRequired(
  oracleTest,
  `                <p className="font-georgia text-xs text-mist">{card.name}</p>`,
  `                <p className="font-georgia text-[11px] uppercase tracking-wide text-gold mb-1">{spread.positions[idx].label}</p>
                <p className="font-georgia text-xs text-mist">{card.name}</p>`,
  'OracleTest result position labels',
)

await writeFile(oracleTestPath, oracleTest)

let oracleApi = await readFile(new URL('../api/oracle-interpret.js', import.meta.url), 'utf8')

oracleApi = replaceRequired(
  oracleApi,
  "import oracleCards from '../src/data/oracleCards.json' with { type: 'json' }",
  "import oracleCards from '../src/data/oracleCards.json' with { type: 'json' }\nimport { getOracleSpread } from '../src/data/oracleSpreads.js'",
  'Oracle API spread import',
)

oracleApi = replaceRequired(
  oracleApi,
  'function buildOracleEmail(cards, interpretation) {',
  'function buildOracleEmail(cards, interpretation, spread) {',
  'Oracle email spread signature',
)

oracleApi = replaceRequired(
  oracleApi,
  '    const label = cardLabels[index]',
  '    const label = spread.positions[index].label',
  'Oracle email HTML position label',
)

oracleApi = replaceRequired(
  oracleApi,
  "    \`${cardLabels[index]} — n°${card.id} « ${card.name} »\`",
  "    \`${spread.positions[index].label} — n°${card.id} « ${card.name} »\`",
  'Oracle email text position label',
)

oracleApi = replaceRequired(
  oracleApi,
  "      <p style=\"margin:0 0 24px;color:#786f84;\">Oracle Au-de-l’Âme — guidance par Lumïa</p>",
  "      <p style=\"margin:0 0 8px;color:#786f84;\">Oracle Au-de-l’Âme — guidance par Lumïa</p>\n      <p style=\"margin:0 0 24px;color:#c9a84c;font-size:14px;\">${escapeHtml(spread.name)}</p>",
  'Oracle email spread name',
)

oracleApi = replaceRequired(
  oracleApi,
  '  const { cardIds, email } = req.body || {}',
  '  const { cardIds, email, spreadId } = req.body || {}\n  const spread = getOracleSpread(spreadId)',
  'Oracle API spread selection',
)

const oldCardLines = [
  '  const cardLines = cards.map((c, i) => {',
  "    const kw = c.keywords ? \` — mots-clés : ${c.keywords}\` : ''",
  '    return \`Carte ${i + 1} (${cardLabels[i]}) : n°${c.id} « ${c.name} »${kw}\`',
  "  }).join('\\n')",
].join('\n')

const newCardLines = [
  "  const isFreeSpread = spread.kind === 'free'",
  '  const cardLines = cards.map((c, i) => {',
  "    const kw = c.keywords ? \` — mots-clés : ${c.keywords}\` : ''",
  '    if (isFreeSpread) return \`Carte ${i + 1} : n°${c.id} « ${c.name} »${kw}\`',
  '    const position = spread.positions[i]',
  '    return \`Carte ${i + 1} (${position.label}) : n°${c.id} « ${c.name} »${kw}\\nSens de la position : ${position.meaning}\`',
  "  }).join('\\n\\n')",
].join('\n')

oracleApi = replaceRequired(
  oracleApi,
  oldCardLines,
  newCardLines,
  'Oracle API dynamic position lines',
)

oracleApi = replaceRequired(
  oracleApi,
  "Voici un tirage de 3 cartes de l'Oracle Au-de-l’Âme (structure : Ombre / Passage / Guérison) :\n${cardLines}",
  "Voici un tirage de 3 cartes de l'Oracle Au-de-l’Âme.\nMode choisi : ${spread.name}\n${spread.shortDescription}\n\n${cardLines}\n\n${isFreeSpread ? \"Il s'agit d'un tirage libre fidèle au jeu physique. N'attribue aucun rôle prédéfini aux cartes. Commence par le sens propre de chacune, puis observe leur résonance, leurs tensions et leur mouvement d'ensemble.\" : \"Il s'agit d'un tirage guidé numérique proposé par Lumïa. Interprète chaque carte selon le sens précis de sa position, puis relie les trois cartes dans une lecture cohérente.\"}",
  'Oracle API spread prompt header',
)

oracleApi = replaceRequired(
  oracleApi,
  "• Le passage / la bascule : la transformation proposée",
  "• Le mouvement intérieur : ce que cette carte met en circulation et comment elle dialogue avec les autres",
  'Oracle API spread interpretation axis',
)

oracleApi = replaceRequired(
  oracleApi,
  "Ajoute des transitions douces entre les cartes.",
  "N'affirme jamais connaître les pensées d'une autre personne et ne présente pas le tirage comme une prédiction certaine.\nAjoute des transitions douces entre les cartes.",
  'Oracle API reflective guardrail',
)

oracleApi = replaceRequired(
  oracleApi,
  '    const emailContent = buildOracleEmail(cards, interpretation)',
  '    const emailContent = buildOracleEmail(cards, interpretation, spread)',
  'Oracle email selected spread',
)

await writeFile(new URL('../api/oracle-interpret.js', import.meta.url), oracleApi)

console.log('MediumIA Oracle: physical free draw plus optional Lumia guided spreads applied')
