/* global process */
// TEMPORAIRE, branche de test codex/brevo-campaign-test uniquement. Ne jamais fusionner.
// Dit seulement ce qui est présent : aucune valeur de variable, aucune adresse de compte.
export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store')
  if (process.env.VERCEL_ENV !== 'preview' || process.env.VERCEL_GIT_COMMIT_REF !== 'codex/brevo-campaign-test') return res.status(404).end()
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
