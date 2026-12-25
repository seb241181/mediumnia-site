// Découpe les deux sections que l'interprète rédige d'un seul tenant :
// « Si tu maintiens… Si tu modifies… » et « À faire maintenant : … À préparer : …
// À ne pas forcer : … ». Utilisé par la page, l'e-mail et la mémoire MAX, y
// compris pour les lectures déjà enregistrées. Aucun mot du texte n'est perdu.

const LEVERS = [
  { key: 'now', label: 'À faire maintenant', pattern: '[ÀA] faire maintenant' },
  { key: 'prepare', label: 'À préparer', pattern: '[ÀA] pr[ée]parer' },
  { key: 'doNotForce', label: 'À ne pas forcer', pattern: '[ÀA] ne pas forcer' },
]

function clean(value) {
  return String(value || '').replace(/\r\n/g, '\n').trim()
}

function capitalize(value) {
  return value ? value.charAt(0).toUpperCase() + value.slice(1) : ''
}

// Découpe en phrases sans « lookbehind » : les anciens iPhone ne le lisent pas.
function sentenceStarts(text) {
  const starts = [0]
  const boundary = /[.!?…]["»”]?\s+/g
  let match
  while ((match = boundary.exec(text))) starts.push(match.index + match[0].length)
  return starts.filter((start) => start < text.length)
}

export function splitTwoPaths(value) {
  const text = clean(value)
  if (!/^[^.!?…]{0,40}\bsi (?:tu|vous) maint(?:iens|enez)/i.test(text)) return null
  const starts = sentenceStarts(text)
  for (let index = 1; index < starts.length; index += 1) {
    const sentence = text.slice(starts[index], starts[index + 1] ?? text.length)
    if (/^[^.!?…]{0,60}\bsi (?:tu|vous) (?!maint)/i.test(sentence)) {
      return { current: text.slice(0, starts[index]).trim(), changed: text.slice(starts[index]).trim() }
    }
  }
  return null
}

export function splitLevers(value) {
  const text = clean(value)
  const found = LEVERS.map((lever) => {
    const match = new RegExp(`(^|[\\s•*-])${lever.pattern}\\s*[:：–—-]\\s*`, 'i').exec(text)
    return match ? { ...lever, start: match.index + match[1].length, contentStart: match.index + match[0].length } : null
  })
  if (found.some((item) => !item)) return null
  const ordered = [...found].sort((a, b) => a.start - b.start)
  const levers = ordered.map((item, index) => ({
    key: item.key,
    label: item.label,
    text: text.slice(item.contentStart, ordered[index + 1]?.start ?? text.length).replace(/[\s•*-]+$/, '').trim(),
  }))
  if (levers.some((item) => !item.text) || ordered[0].start > 2) return null
  return levers
}

const PATH_LEADS = {
  current: /^si (?:tu maintiens|vous maintenez) la dynamique actuelle\s*[,:.…–—-]*\s*/i,
  changed: /^si (?:tu modifies|vous modifiez) l[’']élément clé\s*[,:.…–—-]*\s*/i,
}

// Le titre de la carte porte déjà « Si tu maintiens la dynamique actuelle » :
// on ne le répète pas dans le texte, sauf s'il est formulé autrement.
export function twoPathCards(value) {
  const paths = splitTwoPaths(value)
  if (!paths) return []
  const formal = /^[^.!?…]{0,40}\bsi vous/i.test(paths.current)
  return [
    { label: 'Dynamique actuelle', title: formal ? 'Si vous maintenez la dynamique actuelle' : 'Si tu maintiens la dynamique actuelle', text: capitalize(paths.current.replace(PATH_LEADS.current, '')) },
    { label: 'Élément clé modifié', title: formal ? 'Si vous modifiez l’élément clé' : 'Si tu modifies l’élément clé', text: capitalize(paths.changed.replace(PATH_LEADS.changed, '')) },
  ]
}

export function leverCards(value) {
  return (splitLevers(value) || []).map(({ label, text }) => ({ label, text: capitalize(text) }))
}

// Même texte, avec un paragraphe par chemin ou par levier.
export function airSectionContent(sectionId, content) {
  if (sectionId === 'two_possible_paths') {
    const paths = splitTwoPaths(content)
    return paths ? `${paths.current}\n\n${paths.changed}` : content
  }
  if (sectionId === 'concrete_levers') {
    const levers = splitLevers(content)
    return levers ? levers.map((item) => `${item.label} : ${item.text}`).join('\n\n') : content
  }
  return content
}
