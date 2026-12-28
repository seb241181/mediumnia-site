// Chaque passage au paiement crée une commande. Le secrétariat voit une ligne par
// personne, pas une par essai. Affichage seulement : rien n'est supprimé.
const OPENED = ['paid', 'in_progress', 'answered', 'manual_review']
const WEEK = 7 * 24 * 3600 * 1000
const person = (row) => String(row.email || row.id).trim().toLowerCase()
const asked = (row) => (Array.isArray(row.questions) ? row.questions : []).map((q) => String(q?.q || '').trim().toLowerCase()).join('|')

export function groupAttempts(rows = [], proofs = {}) {
  const opened = rows.filter((r) => OPENED.includes(r.status))
  const groups = new Map()
  for (const row of rows.filter((r) => r.status === 'payment_pending')) {
    // « Réglé ensuite » : même personne, demande payée dans la semaine ou même question déjà payée.
    const settled = opened.some((o) => person(o) === person(row) && (
      (asked(row) && asked(o) === asked(row))
      || (o.paid_at && Math.abs(new Date(o.paid_at) - new Date(row.created_at)) < WEEK)))
    // Un essai que PayPal dit encaissé reste toujours visible : c'est peut-être un double paiement.
    const captured = proofs[row.id]?.classification === 'capture_confirmed_readonly'
    const key = `${settled && !captured ? 'regle' : 'attente'}:${person(row)}`
    const group = groups.get(key) || { key, settled: settled && !captured, captured: false, rows: [] }
    group.rows.push(row)
    group.captured ||= captured
    groups.set(key, group)
  }
  const list = [...groups.values()].map((g) => {
    const all = g.rows.sort((a, b) => String(b.created_at).localeCompare(String(a.created_at)))
    // Une même question répétée n'est lue qu'une fois.
    const seen = new Set()
    const questions = all.flatMap((r) => (Array.isArray(r.questions) ? r.questions : [])).filter((q) => {
      const text = `${String(q?.q || '').trim().toLowerCase()}|${String(q?.context || '').trim().toLowerCase()}`
      return !seen.has(text) && seen.add(text)
    })
    return { ...g, rows: all, last: all[0], first: all[all.length - 1], questions }
  }).sort((a, b) => Number(b.captured) - Number(a.captured) || String(b.last.created_at).localeCompare(String(a.last.created_at)))
  return { waiting: list.filter((g) => !g.settled), settled: list.filter((g) => g.settled) }
}
