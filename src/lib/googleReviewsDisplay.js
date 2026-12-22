// Display rules for reviews (shared by the home page, /avis, Formation and the
// booking page). Kept out of ReviewsPage.jsx so that file only exports components.

// Formation testimonials live on the Formation page only: they are never mixed
// with consultation reviews (home, /avis).
export const isFormationReview = (review) => review?.offering === 'formation'
export const SITE_OFFERINGS = ['consultation', 'oracle', 'chronosphere', 'conference', 'autre']

export const GOOGLE_LINKS = { mapsUrl: 'https://g.page/r/CbFv2pHpBKtYEBM', writeUrl: 'https://g.page/r/CbFv2pHpBKtYEBM/review' }

export function dayLabel(value) {
  const date = new Date(value)
  return Number.isNaN(date.getTime()) ? '' : new Intl.DateTimeFormat('fr-FR', { day: 'numeric', month: 'long', year: 'numeric' }).format(date)
}

const reviewTime = (review) => Date.parse(review?.publishedAt || '') || 0

// Newest publication first (createTime, not the edit date); reviews without a
// known date keep Google's order.
export function sortGoogleReviews(reviews = []) {
  return reviews.map((review, index) => ({ review, index }))
    .sort((a, b) => (reviewTime(b.review) - reviewTime(a.review)) || (a.index - b.index))
    .map(({ review }) => review)
}

export function googleReviewDate(review) {
  if (review?.publishedAt) {
    const published = dayLabel(review.publishedAt)
    return review.updatedAt ? `${published} · modifié le ${dayLabel(review.updatedAt)}` : published
  }
  return review?.when || ''
}

// Avis d'une élève qui a gagné son accès au tirage de la conférence : le lecteur
// doit le savoir partout où cet avis est affiché. Le texte de l'avis reste intact.
export const RAFFLE_CONTEXT = 'Anaïs a découvert la formation grâce au tirage au sort de la conférence.'

export function googleReviewContext(review) {
  const author = String(review?.author || '').normalize('NFD').replace(/\p{M}/gu, '').trim().toLowerCase()
  return /^anais a\b/.test(author) && /formation/i.test(review?.text || '') ? RAFFLE_CONTEXT : null
}

// Imported, consented Google testimonials retain their original wording. The
// publication context is separate from the quotation and visible even when folded.
export function formationReviewContent(value, limit = 260) {
  const raw = String(value || '')
  const match = raw.match(/^(?:Extrait de l’avis Google|Avis Google) du ([^\n]+?) — accès à la formation remporté lors d’un tirage au sort\.\r?\n\r?\n([\s\S]+)$/u)
  const body = match ? match[2] : raw
  const context = match ? RAFFLE_CONTEXT : null
  const source = match ? 'Avis Google du ' + match[1] : null
  const long = body.length > limit
  const excerpt = long ? body.slice(0, limit).replace(/\s+\S*$/u, '').trimEnd() + '…' : body
  return { body, context, source, long, excerpt }
}
