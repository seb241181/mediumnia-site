/* global process */
// « Le Visage de votre Guide » : création du visage par l'IA d'images d'OpenAI.
// Démonstration : fermé en Production, ouvert seulement sur la copie de TEST.
// Les réponses ne sont pas enregistrées ; seule l'image est gardée quelques heures,
// pour la retrouver si le téléphone coupe la connexion pendant la création.
import { QUESTIONS } from '../src/lib/visageGuide.js'
import { demandeVisage, nettoyerDetail } from './visagePrompt.js'

const BASE_TEST = 'https://wnbwhnqiulsdjcvkuwos.supabase.co'
export const MODELE_VISAGE = 'gpt-image-2.6-sunburst'
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[1-8][0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/

export function visageOuvert(env = process.env) {
  return env.VERCEL_ENV === 'preview' && env.SUPABASE_URL === BASE_TEST
    && Boolean(env.OPENAI_API_KEY) && Boolean(env.VITE_SUPABASE_PUBLISHABLE_KEY)
}

// Seules les réponses proposées pendant la séance sont acceptées.
export function reponsesValides(brut) {
  const r = {}
  for (const q of QUESTIONS) {
    const permis = q.options.map((o) => o.valeur)
    const choisis = [...new Set([].concat(brut?.[q.id] ?? []))].filter((v) => permis.includes(v)).slice(0, q.plusieurs || 1)
    if (choisis.length) r[q.id] = q.plusieurs ? choisis : choisis[0]
  }
  return r
}

export async function dessinerVisage({ demande, apiKey, fetchImpl = fetch }) {
  try {
    const reponse = await fetchImpl('https://api.openai.com/v1/images/generations', {
      method: 'POST', signal: AbortSignal.timeout(165000),
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${apiKey}` },
      body: JSON.stringify({ model: MODELE_VISAGE, prompt: demande, n: 1, size: '1024x1280', quality: 'high', output_format: 'jpeg', output_compression: 90, background: 'opaque', moderation: 'auto' }),
    })
    const data = await reponse.json().catch(() => ({}))
    if (!reponse.ok) return { motif: `http_${reponse.status}_${data?.error?.code || data?.error?.type || 'inconnu'}` }
    const image = data?.data?.[0]?.b64_json
    if (!image) return { motif: 'image_absente' }
    return { image, jetons: data.usage?.total_tokens ?? null }
  } catch (erreur) {
    return { motif: erreur?.name === 'TimeoutError' ? 'delai_depasse' : 'reseau' }
  }
}

export async function handleVisageGuide(req, res, { env = process.env, fetchImpl = fetch } = {}) {
  res.setHeader('Cache-Control', 'no-store')
  if (!visageOuvert(env)) return res.status(404).json({ etat: 'ferme' })
  // Copie temporaire : un essai unique avec des réponses fixes. Ne jamais fusionner.
  if (req.method === 'GET' && req.query?.essai === '1') req = { method: 'POST', body: { id: req.query.id, detail: '', reponses: { lieu: ['foret', 'mer'], cote: 'droite', forme: 'homme', vetement: 'tunique', cheveux: 'longs-bruns', barbe: 'longue', yeux: 'marron', regard: ['force'], couleur: 'dore' } } }
  const base = async (nom, corps) => {
    const cle = env.VITE_SUPABASE_PUBLISHABLE_KEY
    const r = await fetchImpl(`${BASE_TEST}/rest/v1/rpc/visage_guide_${nom}`, { method: 'POST', headers: { 'Content-Type': 'application/json', apikey: cle }, body: JSON.stringify(corps) })
    if (!r.ok) throw new Error(`base_${nom}_${r.status}`)
    return r.json()
  }
  const id = String(req.method === 'GET' ? req.query?.id : req.body?.id || '')
  if (!UUID.test(id)) return res.status(400).json({ etat: 'echec' })
  try {
    if (req.method === 'GET') return res.status(200).json(await base('lire', { p_id: id }) || { etat: 'inconnu' })
    if (req.method !== 'POST') { res.setHeader('Allow', 'GET, POST'); return res.status(405).json({ etat: 'echec' }) }
    const place = await base('reserver', { p_id: id })
    if (place === 'complet') return res.status(200).json({ etat: 'complet' })
    if (place !== 'ok') return res.status(200).json(await base('lire', { p_id: id }) || { etat: 'inconnu' })
    const demande = demandeVisage(reponsesValides(req.body?.reponses), nettoyerDetail(req.body?.detail))
    const { image = null, jetons = null, motif = null } = await dessinerVisage({ demande, apiKey: env.OPENAI_API_KEY, fetchImpl })
    // Une image créée est rendue même si la base ne répond plus.
    await base('finir', { p_id: id, p_image: image, p_jetons: jetons, p_motif: motif }).catch((e) => console.error('[visage-guide]', e.message))
    if (!image) { console.error('[visage-guide] image non créée:', motif); return res.status(200).json({ etat: 'echec', motif }) }
    return res.status(200).json({ etat: 'pret', image })
  } catch (erreur) {
    console.error('[visage-guide]', erreur?.message)
    return res.status(502).json({ etat: 'echec' })
  }
}
