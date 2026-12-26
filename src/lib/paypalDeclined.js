// Carte refusée : un seul message, et PayPal rouvre le choix du moyen de paiement.
export const DECLINED_NOTICE = 'Votre carte a été refusée par PayPal ou par votre banque. Rien n’a été débité. Choisissez un autre moyen de paiement.'

export const isDeclined = (error) => error === 'paypal_instrument_declined'

// Vrai si PayPal a rouvert son choix de paiement sur la même commande.
export function reopenPayPal(result, actions) {
  if (!isDeclined(result?.error) || result.restartable !== true || typeof actions?.restart !== 'function') return false
  actions.restart()
  return true
}
