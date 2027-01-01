/* global process */
// TEMPORAIRE, branche de test codex/brevo-campaign-test uniquement. Ne jamais fusionner.
// Dit seulement ce qui est présent : aucune valeur de variable, aucune adresse de compte.
import { createDecipheriv } from 'node:crypto'
import { sendBrevoEmail } from './brevoEmail.js'
import { buildGiftLinkEmail } from './campaigns.js'

// Un seul destinataire possible : adresse et lien chiffrés, clé connue du testeur seul.
const BOITE = 'R9_4Mxw_-dazdrDog4WuLHJom9o6v4C4xMsm0hNTO3iU2HF0tyFG8hkJ330pJsYgFMXwgs7zSXC_8ZYtHY4jPhM7tW19IMREato3JQuKlKt6uO9WrLjlFHGugJobbK7UtfhTL68cVaJmRZ4-Q5KZLwJyBB3Su1BfMiuviPUIzUaPBQapJrVkzTTuEdz1xaPIci6UTjXgxokQXBTuErlUyVBExxjsBt4yW59ZhFrVtHGo8_Gz_dxLAK4-fIXDOnwLcE_6IYuik6Y6av-0pKbvzWVEMV0SRbbBF_ZF2gn6Zn1ixt_JFcgAORPuLCDpi6mv79O3w6tN7LXalLYf1Y6XXFgr0qy_54BCW4FBvLYwRHM3DiU'
function ouvrir(cle) {
  try {
    const d = Buffer.from(BOITE, 'base64url'); const c = createDecipheriv('aes-256-gcm', Buffer.from(String(cle), 'base64url'), d.subarray(0, 12))
    c.setAuthTag(d.subarray(12, 28)); return JSON.parse(Buffer.concat([c.update(d.subarray(28)), c.final()]))
  } catch { return null }
}

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store')
  if (process.env.VERCEL_ENV !== 'preview' || process.env.VERCEL_GIT_COMMIT_REF !== 'codex/brevo-campaign-test') return res.status(404).end()
  const brevo = async (path) => {
    const r = await fetch(`https://api.brevo.com/v3${path}`, { headers: { 'api-key': process.env.BREVO_API_KEY.trim(), Accept: 'application/json' }, signal: AbortSignal.timeout(8000) })
    return { status: r.status, data: await r.json().catch(() => ({})) }
  }
  if (req.query.essaiBrevo === 'envoi') {
    const mot = ouvrir(req.query.k)
    if (!mot) return res.status(404).end()
    // N'utilise que la clé Brevo : la base réelle reste hors d'atteinte.
    const mail = buildGiftLinkEmail({ campaign: { name: 'L’Enveloppe des Possibles', giftTitle: 'Un tirage ChronoSphère complet offert', endsAt: '2027-01-07T23:00:00Z' }, link: mot.link, plainLink: true })
    const r = await sendBrevoEmail({ ...mail, ...(req.query.texte ? { html: undefined } : {}), to: mot.to, messageType: 'essai_cadeau' }, { env: { BREVO_API_KEY: process.env.BREVO_API_KEY, BREVO_FROM_EMAIL: process.env.BREVO_FROM_EMAIL || 'MediumIA <noreply@cadeaux.mediumia.fr>' } })
    return res.status(200).json(r)
  }
  if (req.query.essaiBrevo === 'clic') {
    const mot = ouvrir(req.query.k); const cible = String(req.query.u || '')
    if (!mot || !/^[A-Za-z0-9_-]{50,1500}$/.test(cible)) return res.status(404).end()
    // Comme un robot de messagerie : suit la redirection, sans JavaScript.
    const r = await fetch(`https://bddgbhge.r.bh.d.sendibt3.com/tr/cl/${cible}`, { redirect: 'manual', signal: AbortSignal.timeout(8000) })
    const lieu = r.headers.get('location') || ''; const corps = lieu ? '' : await r.text()
    return res.status(200).json({ status: r.status, redirection: Boolean(lieu), identique: lieu === mot.link, fragment: lieu.includes('#cadeau='), dansLaPage: corps.includes(mot.link), debut: lieu.split('#')[0] })
  }
  if (req.query.essaiBrevo === 'suivi') {
    if (!ouvrir(req.query.k)) return res.status(404).end()
    const [e, b] = await Promise.all([brevo('/smtp/statistics/events?limit=50&tags=essai_cadeau'), brevo('/smtp/blockedContacts?limit=1')])
    return res.status(200).json({ events: e.status, code: e.data.code, list: (e.data.events || []).map((x) => ({ event: x.event, date: x.date, reason: x.reason })), blocked: b.status, blockedCode: b.data.code })
  }
  const url = String(process.env.SUPABASE_URL || '')
  const out = {
    brevoKey: Boolean(process.env.BREVO_API_KEY), brevoFrom: Boolean(process.env.BREVO_FROM_EMAIL),
    brevoNames: Object.keys(process.env).filter((n) => /brevo|sendinblue|sib_/i.test(n)),
    database: !url ? 'absent' : url.includes('wnbwhnqiulsdjcvkuwos') ? 'test' : url.includes('uotkpygeqqnekpolezts') ? 'production' : 'autre',
    serviceKey: Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY), rateSecret: Boolean(process.env.RDV_RATE_LIMIT_SECRET),
    resendKey: Boolean(process.env.RESEND_API_KEY), aiKey: Boolean(process.env.ANTHROPIC_API_KEY),
  }
  if (process.env.BREVO_API_KEY) {
    const get = async (path) => {
      const r = await fetch(`https://api.brevo.com/v3${path}`, { headers: { 'api-key': process.env.BREVO_API_KEY.trim(), Accept: 'application/json' }, signal: AbortSignal.timeout(8000) })
      return { status: r.status, data: await r.json().catch(() => ({})) }
    }
    try {
      const [account, senders, domains] = await Promise.all([get('/account'), get('/senders'), get('/senders/domains')])
      out.brevo = {
        account: account.status, code: account.data.code, plan: (account.data.plan || []).map((p) => ({ type: p.type, credits: p.credits, creditsType: p.creditsType })),
        sender: senders.status, senderActive: (senders.data.senders || []).some((s) => s.email === 'noreply@cadeaux.mediumia.fr' && s.active),
        domain: domains.status, domainAuthenticated: (domains.data.domains || []).some((d) => d.domain_name === 'cadeaux.mediumia.fr' && d.authenticated),
      }
    } catch (error) { out.brevo = { error: error?.name || 'Error' } }
  }
  return res.status(200).json(out)
}
