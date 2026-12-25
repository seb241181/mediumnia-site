const TOTAL = 58

// Les 58 nombres en spirale régulière : toutes les étoiles sont visibles et
// assez espacées pour le doigt, sans hasard ni ordre conseillé.
export const STARS = Array.from({ length: TOTAL }, (_, index) => {
  const radius = 45 * Math.sqrt((index + 0.6) / TOTAL)
  const angle = index * 2.399963229728653
  return {
    number: index + 1,
    x: Number((50 + radius * Math.cos(angle)).toFixed(2)),
    y: Number((50 + radius * Math.sin(angle)).toFixed(2)),
  }
})

export function toggleStar(numbers, number) {
  const values = numbers.map((value) => String(value ?? ''))
  const selected = values.indexOf(String(number))
  if (selected >= 0) return values.map((value, index) => (index === selected ? '' : value))
  const free = values.indexOf('')
  if (free < 0) return values
  return values.map((value, index) => (index === free ? String(number) : value))
}
