// Lecture prudente des événements Google Agenda pour le suivi des encaissements.
// Fonctions pures, sans réseau. Règle : dans le doute, un événement est
// « à vérifier ». Il n'est jamais transformé en dette ni écarté en silence.

const BIDI_RE = /[\u200e\u200f\u202a-\u202e\u2066-\u2069]/g
export const plain = value => String(value || '').replace(BIDI_RE, '').replace(/<br\s*\/?>|<\/p>/gi, '\n').replace(/<[^>]*>/g, ' ')
  .replace(/&nbsp;|[\u00a0\u202f\u2009]/g, ' ').replace(/&amp;/g, '&').replace(/[ \t]+/g, ' ').trim()
export const fold = value => plain(value).normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[’`]/g, "'")

const AMOUNT = String.raw`(\d{1,4}(?:[.,]\d{1,2})?)`
const EURO = String.raw`(?:€|euros?\b|eur\b)`
const METHOD = String.raw`(especes?|liquide|cheques?|virements?|cb\b|carte)`
const METHOD_KEYS = [[/^(espece|liquide)/, 'cash'], [/^cheque/, 'check'], [/^virement/, 'transfer'], [/^(cb|carte)/, 'card']]
const methodKey = word => METHOD_KEYS.find(([re]) => re.test(word))?.[1] || 'other'
const cents = text => Math.round(Number(String(text).replace(',', '.')) * 100)

// Ce que le praticien a noté dans le titre : « 70€ espèce », « chèque 70€ »,
// « 20€ chèque 50€ espèce ». Un montant noté n'est pas une recette enregistrée.
export function notedPayment(title) {
  const text = fold(title)
  if (/en attente|a confirmer|a regler|a payer|non regle|impaye/.test(text)) return null
  const parts = []
  const rest = text.replace(new RegExp(`${AMOUNT}\\s*${EURO}?\\s*(?:en |par |de )?${METHOD}`, 'g'), (_, amount, method) => {
    parts.push({ cents: cents(amount), method: methodKey(method) }); return ' '
  })
  rest.replace(new RegExp(`${METHOD}\\s*(?:de )?${AMOUNT}\\s*${EURO}`, 'g'), (_, method, amount) => {
    parts.push({ cents: cents(amount), method: methodKey(method) }); return ' '
  })
  const valid = parts.filter(part => part.cents > 0)
  return valid.length ? { parts: valid, total_cents: valid.reduce((sum, part) => sum + part.cents, 0) } : null
}

// Montant écrit noir sur blanc : « Tarif : 140 € », « Total convenu : 80 € »,
// ou un seul montant en euros dans le titre. Deux montants différents : inconnu.
export function statedPrice(title, description) {
  const found = new Set()
  for (const match of fold(description).matchAll(new RegExp(`\\b(?:tarif|prix|total|montant)(?: convenu| ttc| du rendez-vous)*\\s*[:=]?\\s*${AMOUNT}\\s*${EURO}`, 'g'))) found.add(cents(match[1]))
  if (!found.size) {
    const inTitle = [...fold(title).matchAll(new RegExp(`${AMOUNT}\\s*${EURO}`, 'g'))]
    if (inTitle.length === 1) found.add(cents(inTitle[0][1]))
  }
  found.delete(0)
  return found.size === 1 ? [...found][0] : null
}

const SERVICE_FAMILIES = [
  [/degagement|nettoyage (?:energetique |de |d'une )*(?:maison|lieu)/, 'degagement'],
  [/liberation|desenvoutement/, 'liberation'],
  [/guidance|mediumnite|chemin de vie/, 'guidance'],
]
// « Guidance ou libération, à décider ensemble » : deux familles, aucune choisie.
const serviceFamilies = text => SERVICE_FAMILIES.filter(([re]) => re.test(text)).map(([, family]) => family)
const serviceFamily = text => serviceFamilies(text)[0] || null
const isVideo = text => /visio|a distance|video/.test(text)
const isOnSite = text => /cabinet|presence|presentiel|domicile/.test(text)

// Rapproche le texte d'une prestation du catalogue. Le tarif n'est proposé que
// si toutes les prestations possibles ont le même : sinon il reste inconnu.
export function matchCatalogue(text, services = []) {
  const families = serviceFamilies(fold(text))
  if (!families.length) return null
  const unknown = { service: null, usual_cents: null }
  if (families.length > 1) return unknown
  const [family] = families
  const same = services.filter(service => serviceFamily(fold(service.title)) === family)
  if (!same.length) return unknown
  const folded = fold(text)
  const precise = same.filter(s => isVideo(folded) ? isVideo(fold(s.title)) : isOnSite(folded) ? isOnSite(fold(s.title)) : false)
  const options = precise.length ? precise : same
  const prices = new Set(options.map(s => Number(s.price_cents) || 0))
  // Plusieurs séances dans un même événement : le tarif d'une seule tromperait.
  const several = /\bchacune?s?\b|\b(?:2|3|deux|trois) (?:rdv|rendez-vous|seances|personnes)\b/.test(folded)
  return { service: options[0], usual_cents: !several && prices.size === 1 && [...prices][0] > 0 ? [...prices][0] : null }
}

const BLOCK_RE = /^(?:indispo|indisponible|bloquee?s?\b|stop\b|disponible|disponibilite|jour ferme|fermee?\b|fermeture|conges?\b|vacances|repos\b|off\b|absente?\b|creneau (?:reserve|bloque)|urgence$)/
const CANCEL_RE = /\bannul(?:e|ee|es|ees|ation)\b/
const PERSONAL_RE = /\b(?:medecin|dentiste|veterinaire|veto|pneumologue|kine|hopital|irm|ophtalmo\w*|anniversaire|comptable|reunion|conference|assurance|soiree|patinoire|brocante|bric a brac|bitcoin|garagiste|controle technique|banque|notaire)\b/

const eventMs = bound => bound?.dateTime ? Date.parse(bound.dateTime) : NaN

export function eventBookingId(event) {
  const fromText = plain(event?.description).match(/Identifiant MediumIA\s*:\s*([0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12})/i)?.[1]
  if (fromText) return fromText.toLowerCase()
  const id = String(event?.id || '')
  return /^[0-9a-f]{32}$/.test(id) ? id.replace(/^(.{8})(.{4})(.{4})(.{4})(.{12})$/, '$1-$2-$3-$4-$5') : null
}

function displayName(title, description, reservio) {
  const labelled = plain(description).match(/(?:^|\n)\s*(?:client|contact)\s*:\s*([^\n/]{2,80})/i)?.[1]
  if (labelled) return labelled.trim()
  let text = plain(title)
    .replace(new RegExp(String.raw`(?:esp[eè]ces?|liquide|ch[eè]ques?|virement|cb|carte)?\s*\d{1,4}(?:[.,]\d{1,2})?\s*(?:€|euros?|(?=\s(?:esp[eè]ces?|liquide|ch[eè]ques?|virement|cb|carte)))\s*(?:esp[eè]ces?|liquide|ch[eè]ques?|virement|cb|carte)?`, 'gi'), ' ')
    .replace(/\((?:paiement|virement)[^)]*\)/gi, ' ').replace(/\s+-\s+rdv urgence/i, ' ').replace(/\s+/g, ' ').trim()
  if (!reservio) {
    // « Dégagement de lieu, Camille » : la virgule sépare la prestation du nom.
    const comma = text.match(/^([^,]+),\s*(.+)$/)
    if (comma && serviceFamily(fold(comma[1]))) text = comma[2]
    const parts = text.split(/\s+[—–·]\s+/).filter(Boolean)
    const names = parts.filter(part => !serviceFamily(fold(part)) && !/^(?:consultation|seance|visio|en presence|a distance|au cabinet|rdv|deplacement.*)$/.test(fold(part)))
    if (parts.length > 1 && names.length) text = names[0]
  }
  return text || null
}

const NAME_STOP = new Set(['rdv', 'visio', 'presence', 'cabinet', 'guidance', 'liberation', 'degagement', 'lieu', 'urgence', 'paiement', 'attente', 'virement', 'cheque', 'espece', 'especes', 'carte', 'maison', 'client', 'madame', 'monsieur'])
export const nameTokens = value => new Set(fold(value).split(/[^a-z]+/).filter(word => word.length >= 3 && !NAME_STOP.has(word)))
export function namesOverlap(a, b) {
  const left = nameTokens(a)
  return [...nameTokens(b)].some(word => left.has(word))
}

/**
 * Événement Google → { kind, ... }
 *  - identified : un rendez-vous client, sans ambiguïté
 *  - unclear    : peut-être un client, à vérifier
 *  - ignored    : personnel, indisponibilité, annulation, provisoire (avec le motif)
 */
export function readCollectionEvent(event, services = []) {
  const title = plain(event?.summary)
  const description = plain(event?.description)
  const titleKey = fold(title)
  const start = eventMs(event?.start)
  const end = eventMs(event?.end)
  const reservio = /app\.reservio\.com|reservio\.com\/#/.test(description)
  const serviceText = [title, reservio ? description.split('\n')[0] : description].join('\n')
  const catalogue = matchCatalogue(serviceText, services)
  const noted = notedPayment(title)
  const stated = statedPrice(title, description)
  const base = {
    event_id: String(event?.id || ''),
    title: title || 'Événement sans titre',
    customer_name: displayName(title, description, reservio),
    customer_email: reservio ? description.match(/[^\s,<>]+@[^\s,<>]+\.[a-z]{2,}/i)?.[0] || null : null,
    starts_at: Number.isFinite(start) ? new Date(start).toISOString() : null,
    ends_at: Number.isFinite(end) ? new Date(end).toISOString() : null,
    origin: reservio ? 'reservio' : 'google',
    service_title: reservio ? description.split('\n')[0].slice(0, 120) : catalogue?.service?.title || null,
    service_id: catalogue?.service?.id || null,
    stated_cents: stated,
    usual_cents: catalogue?.usual_cents ?? null,
    noted_payment: noted,
  }
  const ignored = reason => ({ ...base, kind: 'ignored', reason })
  if (!event?.id || event.status === 'cancelled') return ignored('cancelled')
  if (/^\[virement en attente\]/.test(titleKey) || String(event.id).startsWith('mdiabk')) return ignored('provisional')
  if (CANCEL_RE.test(titleKey)) return ignored('cancelled')
  if (BLOCK_RE.test(titleKey)) return ignored('unavailable')
  const phone = /\+?\d(?:[ .]?\d){8,}/.test(`${title}\n${description}`)
  const evidence = reservio || stated !== null || noted !== null || Boolean(catalogue) || /^consultation\b/.test(titleKey)
  if (!evidence) {
    if (!Number.isFinite(start) || !Number.isFinite(end)) return ignored('all_day')
    if (!title && !description) return ignored('untitled')
    if (event.transparency === 'transparent') return ignored('free')
    // Un numéro de téléphone peut être celui d'un client : on demande.
    if (PERSONAL_RE.test(titleKey) && !phone) return ignored('personal')
    if (end - start >= 4 * 3600_000) return ignored('long_block')
    return { ...base, kind: 'unclear' }
  }
  if (!Number.isFinite(start)) return ignored('all_day')
  // « Conférence… guidance » : un mot métier dans une description ne suffit pas.
  if (PERSONAL_RE.test(titleKey) && !reservio && stated === null && noted === null) return phone ? { ...base, kind: 'unclear' } : ignored('personal')
  return { ...base, kind: 'identified' }
}
