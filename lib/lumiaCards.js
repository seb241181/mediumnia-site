// Reconnaît les cartes d’un tirage physique raconté librement :
// « J’ai tiré la 17, la 3 et la 40 sur mon déménagement »,
// « cartes 5 et 12 », « n°8 », « Le miroir de l’âme et la 3 »…
// Les nombres qui ne désignent pas une carte (« 40 ans », « 3 cartes »,
// « le 12 décembre », « 2e fois », « 14h ») sont ignorés.
export const LUMIA_MAX_CARDS = 7
const MAX_NUMBER = 44

// Même texte sans accents, en gardant les majuscules : les positions
// correspondent caractère par caractère à normalize().
const fold = text => String(text || '')
  .normalize('NFD').replace(/[\u0300-\u036f]/g, '')
  .replace(/[’‘`´]/g, "'").replace(/\s+/g, ' ')
const normalize = text => fold(text).toLowerCase()

// French dictation may alternate digits and spelled-out numbers, including
// feminine « une » and compounds with spaces or hyphens.
const smallNumbers = ['zero','un','deux','trois','quatre','cinq','six','sept','huit','neuf',
  'dix','onze','douze','treize','quatorze','quinze','seize','dix-sept','dix-huit','dix-neuf']
const numberWords = new Map(smallNumbers.map((word, number) => [word, number]))
numberWords.set('une', 1)
for (const [tens, word] of [[20,'vingt'],[30,'trente'],[40,'quarante'],[50,'cinquante'],[60,'soixante']]) {
  numberWords.set(word, tens)
  numberWords.set(word+'-et-un', tens+1)
  numberWords.set(word+'-et-une', tens+1)
  for(let n=2;n<10;n++) numberWords.set(word+'-'+smallNumbers[n],tens+n)
}
// Recognize the remaining French compounds to reject out-of-range numbers.
for(let n=70;n<80;n++) {
  const suffix=n===71?'et-onze':smallNumbers[n-60]
  numberWords.set('soixante-'+suffix,n)
}
numberWords.set('quatre-vingts',80)
numberWords.set('quatre-vingt',80)
for(let n=81;n<100;n++) numberWords.set('quatre-vingt-'+smallNumbers[n-80],n)
numberWords.set('quatre-vingt-une',81)
// Include numbers above 44 in the matcher so that e.g. « quarante-cinq »
// is rejected as a whole, rather than mistaken for card 40 followed by 5.
const wordPattern = [...numberWords.keys()].sort((a,b)=>b.length-a.length)
  .map(word=>word.replaceAll('-', '[- ]+')).join('|')
const NUMBER = '(?:\\d{1,2}|'+wordPattern+')'
const NUM = '('+NUMBER+')'
const cardNumber = value => /^\d+$/.test(value) ? Number(value) : numberWords.get(value.replace(/[- ]+/g,'-'))
const SEP = "\\s*(?:,|;|/|&|\\+|-|–|—|\\bet\\b|\\bpuis\\b|\\bensuite\\b|\\bainsi que\\b|\\bavec\\b)\\s*(?:(?:la|le|l'|les|carte|cartes|n°|no\\.?|numero|#)\\s*)*"
const NOT_A_CARD = '(?![a-z]|\\d|[.,:]\\d|\\s*(?:h\\b|h\\d|ans?\\b|annees?\\b|euros?\\b|€|%|mois\\b|jours?\\b|semaines?\\b|heures?\\b|minutes?\\b|min\\b|kg\\b|km\\b|cm\\b|fois\\b|e\\b|er\\b|ere\\b|eme\\b|°|cartes?\\b|tirages?\\b|questions?\\b|enfants?\\b|personnes?\\b|janvier|fevrier|mars\\b|avril|mai\\b|juin|juillet|aout|septembre|octobre|novembre|decembre))'
// Une carte commence par un repère clair juste avant son numéro…
const ANCHORED = new RegExp("(?:\\bcartes?\\s*(?:n°|no\\.?|numero|numeros|#)?\\s*:?|\\bn°|\\bno\\.|\\bnumeros?\\s*:?|#|\\btir\\w*\\s*(?::\\s*)?(?:(?:les|la|le|l')\\s*)?(?:cartes?\\s*)?(?:n°\\s*)?:?|\\b(?:la|le|l')\\s*(?:carte\\s*)?(?:n°\\s*)?)\\s*" + NUM + NOT_A_CARD, 'g')
// …ou une liste d’au moins deux numéros ouvre le message (« 17, 3 et 40 : mon travail »).
const LEADING_LIST = new RegExp('^\\s*' + NUM + NOT_A_CARD + '(?=' + SEP + NUMBER + ')', 'g')
const CONTINUATION = new RegExp('^' + SEP + NUM + NOT_A_CARD)
// « nouveau tirage », « autre tirage » : les cartes écrites remplacent le tirage en cours.
const NEW_DRAW = /\b(?:nouveau tirage|nouvel tirage|autre tirage|nouvelle?s? cartes? pour)\b/

function titleMatchers(catalog) {
  return (catalog || []).flatMap(card => {
    const title = normalize(card.title).replace(/[^a-z0-9' ]/g, ' ').replace(/\s+/g, ' ').trim()
    const core = title.replace(/^(?:le |la |les |l')/, '').trim()
    if (!core) return []
    const escaped = core.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
    // Titre de plusieurs mots : reconnu tel quel. Titre d’un seul mot : seulement
    // précédé de « carte » (« la carte du Seuil »), pour éviter les mots courants.
    // Pas de lookbehind : non pris en charge avant iOS 16.4.
    if (core.includes(' ')) return [{ number: card.number, re: new RegExp('(^|[^a-z])' + escaped + '(?![a-z])', 'g') }]
    // Titre d’un seul mot : écrit avec sa majuscule (« La Voix », « Flamboiement »),
    // juste après « tiré » (« j’ai tiré la voix ») ou précédé de « carte ».
    const article = title.slice(0, title.length - core.length).trim()
    const art = article ? '(?:' + article.replace(/^l/, '[Ll]') + (article.endsWith("'") ? ' ?' : ' ') + ')' : ''
    const cap = escaped[0].toUpperCase() + escaped.slice(1)
    return [
      { number: card.number, re: new RegExp("(\\bcarte\\s+(?:du |de la |de l'|des |de |d')?|\\btir\\w*\\s+(?:(?:le|la|les|l') ?)?)" + escaped + '(?![a-z])', 'g') },
      { number: card.number, cased: true, re: new RegExp('((?:^|[^A-Za-z])' + art + ')' + cap + '(?![a-z])', 'g') },
    ]
  })
}

export function extractLumiaCards(message, catalog = []) {
  // Mask dates and negated draws, preserving offsets for title matching.
  const mask=m=>' '.repeat(m.length)
  const clean=fold(message)
    .replace(/\b\d{1,2}[/.-]\d{1,2}(?:[/.-]\d{2,4})?\b/gi,(m,i,s)=>/(?:cartes?|tirage)\s*:?\s*$/i.test(s.slice(0,i))?m:mask(m))
    .replace(/\ble \d{1,2}\b(?!\s*(?:,|et |puis ))/gi,mask)
    .replace(/\bpas (?:tire |pioche )?(?:la |le |carte )*(?:\d{1,2}\b|[^,.;!?]+?(?=,| mais |[.;!?]|$))/gi,mask)
  const text = normalize(clean)
  const cased = clean
  const list=text.match(/(?:^|\b(?:tire|cartes?|tirage)\s*:?\s*(?:la |les )?)(\d{1,2}(?:(?:\s*,\s*|\s+)\d{1,2})+)(?=\s*(?:$|[.!?]|pour\b|sur\b|et\b))/)
  const compact=list?.[1].trim().split(/[ ,]+/)||[]
  if(new RegExp('^'+NUMBER+'$').test(text.trim())&&cardNumber(text.trim())<=MAX_NUMBER)return [cardNumber(text.trim())]
  const found = []
  const add = (number, index) => {
    if (Number.isInteger(number) && number >= 0 && number <= MAX_NUMBER) found.push({ number, index })
  }
  if(compact.length>=2 && compact.every(n=>Number(n)<=MAX_NUMBER)) {
    const start=list.index+list[0].length-list[1].length
    for(const entry of list[1].matchAll(/\d+/g))add(Number(entry[0]),start+entry.index)
  }
  const takeList = (start, end, firstNumber) => {
    add(firstNumber, start)
    let rest = text.slice(end)
    let offset = end
    for (let m = rest.match(CONTINUATION); m; m = rest.match(CONTINUATION)) {
      add(cardNumber(m[1]), offset + m.index)
      offset += m[0].length
      rest = text.slice(offset)
    }
  }
  for (const m of text.matchAll(ANCHORED)) {
    const end = m.index + m[0].length
    const prefix = m[0].slice(0, -m[1].length)
    const rest = text.slice(end)
    if (/^(?:un|une)$/.test(m[1]) && !/(?:\bla\s+|\bcarte\s*|\bnumero\s*|n°\s*|#\s*)$/.test(prefix) &&
        /^\s+[a-z]/.test(rest) && !CONTINUATION.test(rest)) continue
    if (/^\s+(?:du journal|de l'actualite)\b/.test(rest) && m[1]==='une') continue
    takeList(m.index, end, cardNumber(m[1]))
  }
  for (const m of text.matchAll(LEADING_LIST)) takeList(m.index, m.index + m[0].length, cardNumber(m[1]))
  for (const { number, re, cased: useCase } of titleMatchers(catalog)) {
    for (const m of (useCase ? cased : text).matchAll(re)) add(number, m.index + m[1].length)
  }
  const ordered = []
  for (const { number } of found.sort((a, b) => a.index - b.index)) {
    if (!ordered.includes(number) && ordered.length < LUMIA_MAX_CARDS) ordered.push(number)
  }
  return ordered
}

export function isNewLumiaDraw(message) {
  return NEW_DRAW.test(normalize(message))
}

// Cartes envoyées avec le message : le tirage en cours, complété par les cartes
// écrites — ou remplacé si la personne annonce un nouveau tirage.
export function lumiaDraftCards(current, written, message) {
  if (written.length && isNewLumiaDraw(message)) return written.slice(0, LUMIA_MAX_CARDS)
  return [...current, ...written.filter(n => !current.includes(n))].slice(0, LUMIA_MAX_CARDS)
}
