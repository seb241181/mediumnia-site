// Public price presentation only. Historical build scripts generate some of
// these pages; transform the final frontend source, never the API, checkout
// amounts, accounting, or database. No broad replacement in private screens.
const staticPages = new Set([
  'src/components/FormationPage.jsx',
  'src/components/OraclePage.jsx',
  'src/components/ChronosphereExamplePage.jsx',
  'src/components/ChronosphereMaxPage.jsx',
  'src/components/ConferencePassPage.jsx',
  'src/components/ConferencePassRequest.jsx',
  'src/components/ConferencesPage.jsx',
  'src/components/StartPracticePage.jsx',
  'src/components/QuizSensibilitePage.jsx',
  'src/components/FormationCreditNotice.jsx',
  'src/components/LegalPages.jsx',
  'src/data/boutiqueProducts.js',
])

export function labelPublicPrices(path, source) {
  let code = source
  if (staticPages.has(path)) {
    code = code.split('\n').map(line => {
      // Keep example refunds, fictional Sandbox amounts and prize values distinct.
      if (/^\s*\/\/|montant fictif|1,00 € de test|: '597 €'\s*$|Par exemple, pour une consultation/.test(line)) {
        // A Sandbox sentence may also contain the actual public MAX price.
        return line.replace(/production est configurée à 19,90 €(?![ \u00a0\u202f]*TTC)/g, 'production est configurée à 19,90 € TTC')
      }
      return line.replace(/(\d+(?:[,.]\d{1,2})?[ \u00a0\u202f]*€)(?![ \u00a0\u202f]*TTC|<\/span>\s*<span[^>]*>TTC)/g, '$1 TTC')
    }).join('\n')
  }
  // Existing formation money() is shared with account pages. Label only the
  // public offer expressions, including already-labelled totals without duplication.
  if (['src/components/FormationPage.jsx','src/components/BoutiqueEcommerce.jsx','src/components/ParcoursOffer.jsx','src/lib/parcoursOffer.js'].includes(path)) {
    code = code.replace(/(money\(offer\.(?:discoveryCents|stepCents|finalCents|capCents)\)\})(?![ \u00a0\u202f]*TTC)/g, '$1 TTC')
    // JSX expressions are inside braces; template literals use the same end brace.
    // Avoid TTC twice on separate markup if a previous page already labels the amount.
    code = code.replace(/(money\(offer\.\w+\)\}) TTC(?=<\/span>\s*<span[^>]*>TTC)/g, '$1')
  }
  // These local display helpers format euro cents, not payment payloads.
  if (['src/components/rdv/RdvDepositCheckout.jsx','src/components/FormationParcoursPage.jsx','src/components/QuestionPage.jsx','src/components/FormationCreditNotice.jsx'].includes(path)) {
    code = code.replace(/(\}\s*€)(?![ \u00a0\u202f]*TTC)(?=\x60)/g, '$1 TTC')
  }
  if (path === 'src/components/rdv/RdvPublic.jsx') {
    // Includes service price labels, deposit display, bank confirmation and balance.
    code = code.replace(/(\}\s*€)(?![ \u00a0\u202f]*TTC)(?=[\x60.<])/g, '$1 TTC')
  }
  if (path === 'src/components/GiftCardsPage.jsx') {
    // A redeemable balance is a credit, not a price: retain its original label.
    code = code.replace(/(money\((?:s\.priceCents|catalog\.coffretExtraCents|p\.cents)\)\})(?! TTC)/g, '$1 TTC')
    code = code.replace("price ? money(price) : '—'", "price ? money(price) + ' TTC' : '—'")
  }
  if (path === 'src/components/ConferencePassRequest.jsx') {
    code = code.replace(/(euros\(offer\.(?:normalAmountCents|amountCents)\)\})(?! TTC)/g, '$1 TTC')
  }
  if (path === 'src/components/ConferencePassPage.jsx') {
    // Show normal and discounted actual price, not the saving as a price.
    code = code.replace(/(formatPrice\(config\?\.offer\?\.(?:normalAmountCents \|\| 59700|displayAmountCents), currency\)\})(?! TTC)/g, '$1 TTC')
  }
  return code
}

export function publicPriceLabels() {
  return {
    name: 'mediumia-public-price-labels',
    enforce: 'pre',
    transform(code, id) {
      const match = id.split('?')[0].replace(/\\/g, '/').match(/(?:^|\/)(src\/.+)$/)
      if (!match) return null
      const next = labelPublicPrices(match[1], code)
      return next === code ? null : { code: next, map: null }
    },
  }
}
