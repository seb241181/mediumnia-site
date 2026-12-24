import { useCallback, useEffect, useState } from 'react'

// Pilotage : découverte gratuite de l'Espace Élève (codes ESSAI-…). Les règles et les
// compteurs sont dans la base ; cet écran les affiche et envoie des actions simples.
// Aucun e-mail ne part d'ici.

const RESULTS = {
  enregistre: 'C’est enregistré.',
  refuse: 'Demande refusée.',
  arrete: 'Découverte arrêtée.',
  retire: 'Code retiré.',
}
const REFUSALS = {
  deja_eleve: 'Cette adresse a déjà un espace élève : elle n’a pas besoin de code.',
  essai_deja_utilise: 'Cette adresse a déjà eu sa découverte gratuite.',
  code_deja_enregistre: 'Ce code est déjà enregistré.',
  code_invalide: 'Code à vérifier. Il s’écrit ESSAI-XXXX-XXXX.',
  adresse_invalide: 'Adresse e-mail à vérifier.',
  valeur_invalide: 'Valeur trop haute ou négative. Maximum : 2 000 messages, 100 codes, 500 $.',
  introuvable: 'Déjà terminé ou introuvable.',
  aucune_demande: 'Cette demande a déjà été traitée.',
  trial_not_installed: 'La découverte vérifiée par le serveur n’est pas encore installée.',
  pilotage_forbidden: 'Réservé à l’administration MediumIA.',
}
const ORIGINS = { auto: 'code reçu par e-mail', historique: 'ancien code', regularisation: 'code régularisé', manuel: 'code créé ici' }
const STATES = { active: 'en cours', expired: 'terminée', exhausted: 'messages utilisés' }

const soon = (days) => new Date(Date.now() + days * 864e5).toISOString()
const DEMO = {
  settings: { enabled: true, daily_message_cap: 200, daily_code_cap: 30, monthly_budget_usd: 20 },
  today: { messages: 42, codes_sent: 3 },
  month: { spent_usd: 4.37 },
  pending: [{ user_id: 'demo-1', email: 'conference@exemple.fr', code: 'ESSAI-ABCD-EFGH', asked_at: soon(-1) }],
  trials: [
    { id: 'demo-2', email: 'visiteur@exemple.fr', state: 'active', messages_left: 18, messages_limit: 30, expires_at: soon(4), origin: 'auto' },
    { id: 'demo-3', email: 'autre@exemple.fr', state: 'exhausted', messages_left: 0, messages_limit: 30, expires_at: soon(2), origin: 'manuel', note: 'Conférence de Lille' },
  ],
  codes: [{ id: 'demo-4', origin: 'manuel', status: 'available', note: 'Salon de Lyon', created_at: soon(-2) }],
}

const day = (value) => (value ? new Date(value).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', timeZone: 'Europe/Paris' }) : '')
const dollars = (value) => Number(value || 0).toLocaleString('fr-FR', { style: 'currency', currency: 'USD', currencyDisplay: 'narrowSymbol' })

const FIELD = 'w-full rounded-xl border border-gold/30 bg-white px-3 py-2.5 font-georgia text-sm text-deep outline-none focus:border-gold/70'
const LABEL = 'mb-1 block font-georgia text-xs text-mist'
const PRIMARY = 'min-h-[44px] rounded-xl bg-deep px-5 font-georgia text-sm font-bold text-gold disabled:opacity-60'
const SMALL = 'min-h-[36px] rounded-lg border border-gold/30 px-3 font-georgia text-xs text-deep disabled:opacity-60'
const TITLE = 'font-georgia text-base font-semibold text-deep'

function Gauge({ label, value, max, format = (v) => Number(v).toLocaleString('fr-FR') }) {
  const share = max > 0 ? Math.min(100, (value / max) * 100) : 100
  return (
    <div>
      <p className="flex justify-between gap-3 font-georgia text-xs text-mist">
        <span>{label}</span><strong className="text-deep">{format(value)} / {format(max)}</strong>
      </p>
      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-gold/15" aria-hidden="true">
        <div className={`h-full rounded-full ${share >= 80 ? 'bg-red-700' : 'bg-gold'}`} style={{ width: `${share}%` }} />
      </div>
    </div>
  )
}

export default function TrialCodesAdmin({ session, demoMode = false }) {
  const [data, setData] = useState(demoMode ? DEMO : null)
  const [form, setForm] = useState({ email: '', note: '', code: '', known: false, alreadyUsed: false })
  const [limits, setLimits] = useState(null)
  const [created, setCreated] = useState(null)
  const [busy, setBusy] = useState(false)
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')

  const call = useCallback(async (body) => {
    const res = await fetch('/api/rdv-admin?action=trial-codes', {
      method: body ? 'POST' : 'GET',
      headers: { Authorization: `Bearer ${session?.access_token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      body: body ? JSON.stringify(body) : undefined,
      cache: 'no-store',
    })
    const answer = await res.json().catch(() => ({}))
    if (!res.ok) throw new Error(answer.error || 'trial_admin_unavailable')
    return answer
  }, [session?.access_token])

  const load = useCallback(async () => {
    if (demoMode || !session?.access_token) return
    try {
      const overview = await call()
      setData(overview)
    } catch (e) {
      setError(e.message)
    }
  }, [call, demoMode, session?.access_token])

  useEffect(() => { load() }, [load])

  async function act(body, question) {
    if (question && !window.confirm(question)) return false
    setMessage('')
    setError('')
    setCreated(null)
    if (demoMode) { setMessage('Démonstration : rien n’a été modifié.'); return false }
    setBusy(true)
    try {
      const answer = await call(body)
      if (REFUSALS[answer.result]) { setError(answer.result); return false }
      setMessage(RESULTS[answer.result] || RESULTS.enregistre)
      if (answer.code) setCreated(answer)
      await load()
      return true
    } catch (e) {
      setError(e.message)
      return false
    } finally {
      setBusy(false)
    }
  }

  async function submitCode(event) {
    event.preventDefault()
    const { email, note, code, known, alreadyUsed } = form
    if (await act(known ? { op: 'register', email, note, code, alreadyUsed } : { op: 'create', email, note })) {
      setForm({ email: '', note: '', code: '', known, alreadyUsed: false })
    }
  }

  async function submitLimits(event) {
    event.preventDefault()
    const body = { op: 'settings', monthlyBudgetUsd: Number(limits.budget), dailyMessageCap: Number(limits.messages), dailyCodeCap: Number(limits.codes) }
    if (await act(body)) setLimits(null)
  }

  const settings = data?.settings
  const set = (key) => (event) => setForm({ ...form, [key]: event.target.type === 'checkbox' ? event.target.checked : event.target.value })
  const setLimit = (key) => (event) => setLimits({ ...limits, [key]: event.target.value })
  const waiting = data?.pending?.length || 0

  return (
    <details className="rounded-2xl border border-gold/20 bg-white/65 p-4">
      <summary className="cursor-pointer font-georgia text-sm font-semibold text-deep">
        Découverte gratuite · codes d’essai{waiting > 0 && <span className="ml-2 rounded-full bg-gold px-2 py-0.5 text-xs text-white">{waiting} à vérifier</span>}
      </summary>

      <div className="mt-4 space-y-6" aria-busy={busy}>
        <p className="font-georgia text-xs leading-relaxed text-mist">7 jours et 30 messages, une fois par adresse e-mail. Les élèves ne sont jamais concernés par ces réglages.</p>
        {message && <p role="status" className="font-georgia text-sm text-deep">{message}</p>}
        {error && <p role="alert" className="font-georgia text-sm text-red-700">{REFUSALS[error] || 'Action impossible pour le moment. Réessayez.'}</p>}
        {created && (
          <div role="status" className="rounded-xl border border-gold/40 bg-[#fbf7ec] p-4 font-georgia text-sm text-deep">
            <p>Notez ce code maintenant : il ne sera plus affiché. Aucun e-mail n’est parti, transmettez-le vous-même.</p>
            <p className="mt-2 select-all break-all font-mono text-base">{created.code}</p>
            <p className="mt-1 select-all break-all text-xs text-mist">{created.link}</p>
          </div>
        )}
        {!data && !error && <p className="font-georgia text-xs text-mist">Chargement…</p>}

        {settings && (
          <section className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
              <h4 className={TITLE}>{settings.enabled ? 'Ouverte' : 'Fermée'}</h4>
              <button type="button" disabled={busy} className={SMALL} onClick={() => act({ op: 'settings', enabled: !settings.enabled }, settings.enabled ? 'Fermer la découverte gratuite ? Les essais en cours s’arrêtent tout de suite. Les élèves gardent leur coach.' : 'Rouvrir la découverte gratuite ?')}>
                {settings.enabled ? 'Fermer la découverte' : 'Rouvrir la découverte'}
              </button>
            </div>
            <Gauge label="Budget IA du mois" value={data.month?.spent_usd || 0} max={settings.monthly_budget_usd} format={dollars} />
            <Gauge label="Messages aujourd’hui" value={data.today?.messages || 0} max={settings.daily_message_cap} />
            <Gauge label="Codes envoyés aujourd’hui" value={data.today?.codes_sent || 0} max={settings.daily_code_cap} />
            {limits ? (
              <form onSubmit={submitLimits} className="grid gap-3 sm:grid-cols-3">
                <label><span className={LABEL}>Budget par mois ($)</span><input type="number" required min="0" max="500" step="0.5" value={limits.budget} onChange={setLimit('budget')} className={FIELD} /></label>
                <label><span className={LABEL}>Messages par jour</span><input type="number" required min="0" max="2000" value={limits.messages} onChange={setLimit('messages')} className={FIELD} /></label>
                <label><span className={LABEL}>Codes par jour</span><input type="number" required min="0" max="100" value={limits.codes} onChange={setLimit('codes')} className={FIELD} /></label>
                <div className="flex gap-2 sm:col-span-3">
                  <button type="submit" disabled={busy} className={PRIMARY}>Enregistrer</button>
                  <button type="button" className={SMALL} onClick={() => setLimits(null)}>Annuler</button>
                </div>
              </form>
            ) : (
              <button type="button" className={SMALL} onClick={() => setLimits({ budget: settings.monthly_budget_usd, messages: settings.daily_message_cap, codes: settings.daily_code_cap })}>Changer les limites</button>
            )}
          </section>
        )}

        {waiting > 0 && (
          <section>
            <h4 className={TITLE}>Codes à vérifier</h4>
            <p className="mt-1 font-georgia text-xs text-mist">Ces personnes ont saisi un code inconnu, reçu par SMS ou en conférence.</p>
            <ul className="mt-2 divide-y divide-gold/15">
              {data.pending.map((p) => (
                <li key={p.user_id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <p className="min-w-0 break-words font-georgia text-sm text-deep">{p.email}<span className="block text-xs text-mist">{p.code} · {day(p.asked_at)}</span></p>
                  <div className="flex gap-2">
                    <button type="button" disabled={busy} className={SMALL} onClick={() => act({ op: 'decide', id: p.user_id, accept: true }, `Accepter le code de ${p.email} ?`)}>Accepter</button>
                    <button type="button" disabled={busy} className={SMALL} onClick={() => act({ op: 'decide', id: p.user_id, accept: false }, `Refuser le code de ${p.email} ?`)}>Refuser</button>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}

        {settings && (
          <form onSubmit={submitCode} className="space-y-3">
            <h4 className={TITLE}>Donner un code</h4>
            <label className="flex min-h-[36px] items-center gap-2 font-georgia text-xs text-deep"><input type="checkbox" checked={form.known} onChange={set('known')} />J’ai déjà donné un code à cette personne</label>
            <div className="grid gap-3 sm:grid-cols-2">
              <label><span className={LABEL}>E-mail de la personne</span><input type="email" required value={form.email} onChange={set('email')} className={FIELD} autoComplete="off" /></label>
              {form.known && <label><span className={LABEL}>Code donné</span><input required value={form.code} onChange={set('code')} placeholder="ESSAI-XXXX-XXXX" className={FIELD} autoComplete="off" /></label>}
              <label><span className={LABEL}>Note pour vous repérer</span><input value={form.note} onChange={set('note')} maxLength={200} placeholder="Conférence de Lille" className={FIELD} autoComplete="off" /></label>
            </div>
            {form.known && <label className="flex min-h-[36px] items-center gap-2 font-georgia text-xs text-deep"><input type="checkbox" checked={form.alreadyUsed} onChange={set('alreadyUsed')} />Sa découverte est déjà terminée : ne pas la rouvrir</label>}
            <button type="submit" disabled={busy} className={PRIMARY}>{form.known ? 'Enregistrer ce code' : 'Créer un code'}</button>
          </form>
        )}

        {data?.codes?.length > 0 && (
          <section>
            <h4 className={TITLE}>Codes pas encore utilisés</h4>
            <ul className="mt-2 divide-y divide-gold/15">
              {data.codes.map((c) => (
                <li key={c.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <p className="min-w-0 break-words font-georgia text-sm text-deep">{c.note || 'Sans note'}<span className="block text-xs text-mist">{ORIGINS[c.origin]} · {day(c.created_at)}{c.status === 'blocked' ? ' · découverte déjà terminée' : ''}</span></p>
                  <button type="button" disabled={busy} className={SMALL} onClick={() => act({ op: 'remove', id: c.id }, 'Retirer ce code ? Il ne pourra plus être activé.')}>Retirer</button>
                </li>
              ))}
            </ul>
          </section>
        )}

        {data?.trials && (
          <section>
            <h4 className={TITLE}>Découvertes ouvertes</h4>
            {data.trials.length === 0 && <p className="mt-1 font-georgia text-xs text-mist">Aucune pour l’instant.</p>}
            <ul className="mt-2 divide-y divide-gold/15">
              {data.trials.map((t) => (
                <li key={t.id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                  <p className="min-w-0 break-words font-georgia text-sm text-deep">{t.email || 'Compte supprimé'}
                    <span className="block text-xs text-mist">{STATES[t.state] || t.state} · {t.messages_left} messages restants sur {t.messages_limit} · jusqu’au {day(t.expires_at)} · {ORIGINS[t.origin]}{t.note ? ` · ${t.note}` : ''}</span>
                  </p>
                  {t.state === 'active' && <button type="button" disabled={busy} className={SMALL} onClick={() => act({ op: 'stop', id: t.id }, `Arrêter la découverte de ${t.email} ? Elle ne pourra pas en avoir une autre.`)}>Arrêter</button>}
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </details>
  )
}
