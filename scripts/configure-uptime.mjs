import { pathToFileURL } from 'node:url'

export const monitors = [
  ['MediumIA — accueil', 'https://mediumia.fr/'],
  ['Lumïa — accès', 'https://mediumia.fr/lumia'],
  ['MediumIA — formation', 'https://mediumia.fr/formation'],
  ['MediumIA — application', 'https://mediumnia-app.vercel.app/'],
].map(([pronounceable_name, url]) => ({
  pronounceable_name, url, monitor_type: 'status', http_method: 'get',
  check_frequency: 180, request_timeout: 30, confirmation_period: 120,
  follow_redirects: true, remember_cookies: false, verify_ssl: true,
  email: true, sms: false, call: false, push: false,
}))

// Dry-run by default; no token, network request, account or subscription needed.
export async function configureUptime({ apply = false, token, teamId, fetchImpl = fetch } = {}) {
  if (!apply) return { applied: false, monitors }
  if (!token) throw Error('BETTERSTACK_API_TOKEN manquant ; ne jamais le coller dans le chat.')
  const endpoint = new URL('https://incidents.betterstack.com/api/v6/monitors')
  if (teamId) endpoint.searchParams.set('team_id', teamId)
  const headers = { Authorization: `Bearer ${token}`, 'Content-Type': 'application/json' }
  const existing = []
  let next = endpoint.href
  while (next) {
    const url = new URL(next, endpoint)
    if (url.origin !== endpoint.origin || url.pathname !== endpoint.pathname) throw Error('Pagination distante refusée')
    const response = await fetchImpl(url, { headers, redirect: 'error', signal: AbortSignal.timeout(30000) })
    if (!response.ok) throw Error(`Inventaire Better Stack indisponible (${response.status})`)
    const page = await response.json()
    if (!Array.isArray(page.data)) throw Error('Inventaire Better Stack invalide')
    existing.push(...page.data)
    next = page.pagination?.next || page.links?.next || null
  }
  const missing = monitors.filter(m => !existing.some(e => e.attributes?.url === m.url))
  if (existing.length + missing.length > 10) throw Error('Quota gratuit de 10 moniteurs dépassé ; aucune création.')
  const result = []
  for (const monitor of missing) {
    const response = await fetchImpl(endpoint, { method: 'POST', headers, body: JSON.stringify(monitor), redirect: 'error', signal: AbortSignal.timeout(30000) })
    if (!response.ok) throw Error(`Création interrompue (${response.status}) ; relancer après contrôle, les doublons seront ignorés.`)
    const created = await response.json()
    if (!created.data?.id) throw Error('Réponse de création invalide ; contrôler le tableau de bord avant de relancer.')
    result.push({ url: monitor.url, id: created.data.id })
  }
  return { applied: true, created: result, existing: monitors.length - missing.length }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  try {
    console.log(JSON.stringify(await configureUptime({ apply: process.argv.includes('--apply'),
      token: process.env.BETTERSTACK_API_TOKEN, teamId: process.env.BETTERSTACK_TEAM_ID }), null, 2))
  } catch (error) { console.error(error.message); process.exitCode = 1 }
}
