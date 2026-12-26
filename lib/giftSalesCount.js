/** Cartes cadeaux réellement payées sur la période, lues côté serveur (sans donnée
 * personnelle). Renvoie null si la lecture échoue : on n'affiche jamais un faux zéro. */
export async function countGiftCardsSold(supabase, sinceIso) {
  try {
    const { count, error } = await supabase
      .from('gift_cards')
      .select('id', { count: 'exact', head: true })
      .eq('paypal_env', 'live')
      .gte('paid_at', sinceIso)
    return error || typeof count !== 'number' ? null : count
  } catch {
    return null
  }
}
