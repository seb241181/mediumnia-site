// Appel OpenAI partagé (Gardien, tirage offert, secours ChronoSphère).
// Même modèle et même réglage que Lumïa, déjà éprouvés en production.
export const OPENAI_TEXT_MODEL = 'gpt-6-luna'

// Modèles arrêtés par OpenAI (404) : une variable d'environnement restée sur l'un
// d'eux ne doit plus mettre un service en panne.
// https://developers.openai.com/api/docs/deprecations
const RETIRED = /^(gpt-5|gpt-5-mini|gpt-5-nano|gpt-5-pro|o3|o3-pro)(-\d{4}-\d{2}-\d{2})?$/

export function usableOpenAIModel(...candidates) {
  const wanted = candidates.map((value) => String(value || '').trim()).find((value) => value && !RETIRED.test(value))
  return wanted || OPENAI_TEXT_MODEL
}

export function textFromOpenAIResponse(data) {
  if (typeof data?.output_text === 'string' && data.output_text.trim()) return data.output_text.trim()
  return (data?.output || [])
    .filter((item) => item?.type === 'message')
    .flatMap((item) => item.content || [])
    .filter((part) => (part?.type === 'output_text' || part?.type === 'text') && part.text)
    .map((part) => part.text)
    .join('\n')
    .trim()
}

// Une question, une réponse. Ne lève pas : { text, reason }.
// `calls` (facultatif) reçoit le décompte de jetons de l'appel, réussi ou non.
export async function askOpenAIText({ apiKey, prompt, maxOutputTokens, model = OPENAI_TEXT_MODEL, fetchImpl = fetch, calls = [] }) {
  if (!apiKey) return { text: null, reason: 'no_api_key' }
  try {
    const response = await fetchImpl('https://api.openai.com/v1/responses', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({ model, store: false, reasoning: { effort: 'none' }, max_output_tokens: maxOutputTokens, input: [{ role: 'user', content: prompt }] }),
    })
    if (!response.ok) {
      const body = await response.json().catch(() => ({}))
      return { text: null, reason: `http_${response.status}_${body?.error?.code || body?.error?.type || 'unknown'}` }
    }
    const data = await response.json()
    calls.push({ model, input: data?.usage?.input_tokens, output: data?.usage?.output_tokens })
    if (data?.status === 'incomplete') return { text: null, reason: `incomplete_${data.incomplete_details?.reason || 'unknown'}` }
    const text = textFromOpenAIResponse(data)
    return { text: text || null, reason: text ? null : 'empty_response' }
  } catch (err) {
    calls.push({ model })
    return { text: null, reason: `network_${err?.code || err?.name || 'error'}` }
  }
}
