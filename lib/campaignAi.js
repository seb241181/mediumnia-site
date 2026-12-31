// Coût IA des tirages offerts par une campagne. Les lectures achetées ne passent
// jamais par ici : ni plafond, ni arrêt, ni comptage.
//
// Le coût vient du décompte de jetons renvoyé par le fournisseur, multiplié par son
// tarif public. Unité : millionième de dollar, soit exactement « dollars par million
// de jetons » appliqué à un jeton. Tarifs relevés en décembre 2026.
const PRICES = {
  'claude-sonnet-5': { input: 2, output: 10 },
  'gpt-6-luna': { input: 0.1, output: 0.5 },
}
const HIGHEST = { input: 2, output: 10 }
// Appel coupé sans décompte (réseau) : il a pu être facturé. On retient le maximum
// possible pour cette lecture (environ 8 000 jetons lus, 6 000 écrits).
export const UNKNOWN_CALL_MICROUSD = 76_000

export function aiCost(calls = []) {
  const sum = { costMicrousd: 0, inputTokens: 0, outputTokens: 0, estimated: false, models: [] }
  for (const call of calls) {
    if (call.model && !sum.models.includes(call.model)) sum.models.push(call.model)
    const input = Number(call.input); const output = Number(call.output)
    if (!Number.isFinite(input) || !Number.isFinite(output)) {
      sum.costMicrousd += UNKNOWN_CALL_MICROUSD
      sum.estimated = true
      continue
    }
    const price = PRICES[call.model] || HIGHEST
    if (!PRICES[call.model]) sum.estimated = true
    sum.inputTokens += input
    sum.outputTokens += output
    sum.costMicrousd += input * price.input + output * price.output
  }
  sum.costMicrousd = Math.ceil(sum.costMicrousd)
  return sum
}

export const isCampaignGift = (pack) => String(pack?.grant_reference || '').startsWith('campaign:')

// Réserve sa part du plafond avant l'appel. En cas de doute (base injoignable), on
// n'appelle pas l'IA : le crédit est rendu, la personne peut réessayer.
export async function reserveCampaignAi(supabase, drawId) {
  const { data, error } = await supabase.rpc('mediumia_campaign_ai_reserve', { p_draw_id: drawId })
  if (error || !data?.ok) {
    if (error) console.error('[campagnes] réservation IA impossible:', error.code || 'rpc_failed')
    throw new Error(data?.reason === 'too_many_attempts' ? 'campaign_ai_attempts' : 'campaign_ai_paused')
  }
  return data.usageId || null
}

// Ne lève jamais : une réservation non soldée reste comptée au maximum.
export async function settleCampaignAi(supabase, usageId, calls, succeeded) {
  if (!usageId) return
  const cost = aiCost(calls)
  try {
    const { error } = await supabase.rpc('mediumia_campaign_ai_settle', {
      p_usage_id: usageId,
      p_cost_microusd: cost.costMicrousd,
      p_input: cost.inputTokens,
      p_output: cost.outputTokens,
      p_models: cost.models.join(', '),
      p_estimated: cost.estimated,
      p_succeeded: succeeded,
    })
    if (error) console.error('[campagnes] coût IA non enregistré:', error.code || 'rpc_failed')
  } catch {
    console.error('[campagnes] coût IA non enregistré')
  }
}
