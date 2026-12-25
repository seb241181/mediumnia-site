// Demande de lecture qui survit à une coupure (téléphone verrouillé, réseau).
// La même demande renvoyée ne consomme jamais un second tirage : le serveur
// reconnaît la demande et rend la lecture déjà en cours ou déjà terminée.
const RETRY_DELAY_MS = 5000
const MAX_WAIT_MS = 240000

export async function requestChronosphereReading(body, {
  headers = {},
  fetchImpl = (...args) => fetch(...args),
  wait = (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
  now = () => Date.now(),
} = {}) {
  const deadline = now() + MAX_WAIT_MS
  for (;;) {
    let response = null
    let networkError = null
    try {
      response = await fetchImpl('/api/oracle-interpret?mode=chronosphere', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', ...headers },
        body: JSON.stringify(body),
      })
    } catch (error) {
      networkError = error
    }
    const data = response ? await response.json().catch(() => null) : null
    const pending = Boolean(networkError)
      || data?.error === 'draw_token_in_progress'
      || (response.status === 504)
      || (response.ok && !data)
    if (!pending) return { ok: response.ok, data: data || {} }
    if (now() + RETRY_DELAY_MS > deadline) {
      return { ok: false, data: { message: 'Votre tirage est réservé, mais la connexion ne revient pas. Rien n’est perdu : relancez dans quelques minutes, avec les mêmes informations.' } }
    }
    await wait(RETRY_DELAY_MS)
  }
}
