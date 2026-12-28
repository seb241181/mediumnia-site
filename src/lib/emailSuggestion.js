// Faute de frappe probable dans une adresse e-mail (gmial.com, hotmail.con…).
// Simple proposition : l'adresse n'est jamais corrigée sans l'accord de la personne.
// Une adresse fausse, c'est une confirmation ou un RIB qui n'arrive jamais.

const KNOWN = [
  'gmail.com', 'googlemail.com', 'hotmail.com', 'hotmail.fr', 'hotmail.be', 'outlook.com', 'outlook.fr', 'outlook.be',
  'live.fr', 'live.com', 'live.be', 'msn.com', 'yahoo.fr', 'yahoo.com', 'yahoo.be', 'ymail.com', 'icloud.com', 'me.com', 'mac.com',
  'orange.fr', 'wanadoo.fr', 'free.fr', 'sfr.fr', 'neuf.fr', 'laposte.net', 'bbox.fr', 'numericable.fr', 'club-internet.fr',
  'aliceadsl.fr', 'cegetel.net', 'aol.com', 'aol.fr', 'gmx.fr', 'gmx.com', 'mail.com', 'email.com', 'mail.fr',
  'proton.me', 'protonmail.com', 'skynet.be', 'telenet.be', 'bluewin.ch',
]
// Variantes trop éloignées pour la comparaison, mais sans ambiguïté.
const ALIASES = { 'gmail.fr': 'gmail.com', 'gmail.be': 'gmail.com', 'icloud.fr': 'icloud.com', 'laposte.fr': 'laposte.net', 'wanadoo.com': 'wanadoo.fr' }

// Nombre de lettres à changer, en comptant deux lettres inversées pour une seule.
function distance(a, b) {
  const rows = Array.from({ length: a.length + 1 }, (_, i) => [i, ...Array(b.length).fill(0)])
  for (let j = 1; j <= b.length; j++) rows[0][j] = j
  for (let i = 1; i <= a.length; i++) {
    for (let j = 1; j <= b.length; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1
      rows[i][j] = Math.min(rows[i - 1][j] + 1, rows[i][j - 1] + 1, rows[i - 1][j - 1] + cost)
      if (i > 1 && j > 1 && a[i - 1] === b[j - 2] && a[i - 2] === b[j - 1]) rows[i][j] = Math.min(rows[i][j], rows[i - 2][j - 2] + 1)
    }
  }
  return rows[a.length][b.length]
}

export function suggestEmail(value) {
  const email = String(value || '').trim()
  const at = email.lastIndexOf('@')
  if (at < 1) return null
  const local = email.slice(0, at)
  const domain = email.slice(at + 1).toLowerCase()
  if (domain.length < 5 || KNOWN.includes(domain)) return null
  if (ALIASES[domain]) return `${local}@${ALIASES[domain]}`
  let best = null
  for (const known of KNOWN) {
    // Noms courts (sfr.fr, me.com…) : trop de vrais domaines leur ressemblent.
    if (known.length < 8) continue
    const gap = distance(domain, known)
    if (gap <= (known.length >= 10 ? 2 : 1) && (!best || gap < best.gap)) best = { known, gap }
  }
  return best ? `${local}@${best.known}` : null
}
