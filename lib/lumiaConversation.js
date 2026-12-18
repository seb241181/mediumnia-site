// Contexte transmis à Lumïa : des paires complètes personne/Lumïa, avec chaque tirage.
// Le premier échange porte l’histoire et l’émotion de départ ; il reste toujours
// présent, avec les trois derniers échanges qui portent le fil en cours.
const USER_MAX = 1800
const LATEST_ANSWER_MAX = 4000
const OLDER_ANSWER_MAX = 1800
const TOTAL_MAX = 10000

const clip = (text, max) => text.length <= max ? text : text.slice(0, max - 1).trimEnd() + '…'
const size = pairs => pairs.flat().reduce((sum, m) => sum + m.content.length, 0)

export function lumiaHistoryFromTurns(turns) {
  const picked = turns.length > 4 ? [turns[0], ...turns.slice(-3)] : turns.slice()
  const pairs = picked.map((t, i) => [
    { role: 'user', content: (t.cards?.length ? 'Cartes du tirage : ' + t.cards.join(', ') + '.\n' : '') + String(t.message).slice(0, USER_MAX) },
    { role: 'assistant', content: clip(String(t.answer), i === picked.length - 1 ? LATEST_ANSWER_MAX : OLDER_ANSWER_MAX) },
  ])
  // Trop long : on retire d’abord les échanges du milieu, jamais le premier ni le dernier.
  while (pairs.length > 2 && size(pairs) > TOTAL_MAX) pairs.splice(1, 1)
  while (pairs.length > 1 && size(pairs) > TOTAL_MAX) pairs.shift()
  return pairs.flat()
}
