/** Coffrets réellement payés sur la période, lus dans les commandes (sans donnée
 * personnelle). Renvoie null si la lecture échoue : on n'affiche jamais un faux zéro. */
export async function countOracleBoxesSold(supabase, sinceIso) {
  try {
    const { count, error } = await supabase
      .from('lumia_oracle_orders')
      .select('id', { count: 'exact', head: true })
      .eq('environment', 'live')
      .in('status', ['paid', 'paid_review'])
      .gte('captured_at', sinceIso)
    return error || typeof count !== 'number' ? null : count
  } catch {
    return null
  }
}
