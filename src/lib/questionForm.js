// Guidance par e-mail : ce qu'il manque encore avant le paiement, dit précisément.
export function missingQuestionFields({ firstName, email, questions, contexts, count, rulesOk, waived }) {
  const missing = []
  const nth = (i) => (count > 1 ? ` ${i + 1}` : '')
  if (!firstName.trim()) missing.push('votre prénom')
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim())) missing.push('une adresse e-mail valide')
  for (let i = 0; i < count; i += 1) {
    if ((questions[i] || '').trim().length < 10) missing.push(`${count > 1 ? 'la' : 'votre'} question${nth(i)} (10 caractères minimum)`)
    if ((contexts[i] || '').trim().length < 20) missing.push(`le contexte${count > 1 ? ` de la question${nth(i)}` : ''} (20 caractères minimum)`)
  }
  if (!rulesOk || !waived) missing.push(rulesOk || waived ? 'la deuxième case à cocher' : 'les deux cases à cocher')
  return missing
}
