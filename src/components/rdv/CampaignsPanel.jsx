import { useCallback, useEffect, useState } from 'react'
import { DEFAULT_APPEARANCE, EMAIL_PROVIDERS, LINK_SOURCES, PALETTES, PARTICLES, SEALS, campaignLink, cleanCampaign, quotaMessage, sourceLabel } from '../../../lib/campaignOptions.js'
import Enveloppe from '../../enveloppe/Enveloppe.jsx'
import Foret, { Lucioles } from '../../enveloppe/Foret.jsx'
import { paletteStyle } from '../../enveloppe/palette.js'

// Campagnes événementielles : réglages, chiffres, liens à publier, activation et arrêt.
// Aucune adresse e-mail n'est affichée ici : la base n'en garde que des empreintes.

const ERRORS = {
  name_invalid: 'Le nom doit contenir entre 3 et 80 caractères.',
  giftTitle_invalid: 'Le titre du cadeau doit contenir entre 3 et 80 caractères.',
  giftDescription_invalid: 'La description du cadeau doit contenir entre 3 et 400 caractères.',
  message_invalid: 'Le message doit contenir entre 10 et 2 000 caractères.',
  intro_invalid: 'La phrase d’accueil doit contenir entre 3 et 120 caractères.',
  openLabel_invalid: 'Le texte du bouton doit contenir entre 3 et 40 caractères.',
  dates_invalid: 'Vérifiez les dates : la fin doit suivre le début.',
  quota_invalid: 'Le nombre de cadeaux doit être compris entre 1 et 100 000.',
  quota_below_granted: 'Le nombre de cadeaux ne peut pas descendre sous ceux déjà donnés ou réservés.',
  daily_email_invalid: 'La limite de cadeaux par jour doit être comprise entre 0 et 5 000.',
  provider_invalid: 'Choisissez Resend ou Brevo.',
  brevo_not_configured: 'Brevo n’est pas encore configuré sur le serveur : ajoutez la clé avant de le choisir.',
  quotaMessage_invalid: 'Le message « journée complète » doit contenir entre 10 et 300 caractères, ou rester vide.',
  ai_budget_invalid: 'Le plafond IA doit être compris entre 0 et 1 000 $.',
  name_taken: 'Une campagne porte déjà ce nom. Choisissez-en un autre.',
}
const STATES = {
  draft: ['Brouillon', 'border-gold/40 bg-white text-mist'],
  upcoming: ['Prête, s’ouvrira toute seule', 'border-gold/60 bg-cream text-deep'],
  open: ['Ouverte', 'border-emerald-300 bg-emerald-50 text-emerald-900'],
  full: ['Tous les cadeaux sont donnés', 'border-gold/60 bg-cream text-deep'],
  paused: ['Suspendue', 'border-red-300 bg-red-50 text-red-900'],
  ended: ['Terminée', 'border-gold/40 bg-white text-mist'],
}
const field = 'w-full rounded-xl border border-gold/35 bg-white px-3 py-2.5 font-georgia text-base text-deep focus:border-gold focus:outline-none'
const label = 'mb-1 block font-georgia text-sm font-semibold text-deep'
const help = 'mt-1 font-georgia text-xs leading-relaxed text-mist'
const btn = 'inline-flex min-h-11 items-center justify-center rounded-lg border border-gold/40 bg-white px-4 py-2 font-georgia text-sm text-deep hover:bg-cream disabled:opacity-50'
const btnMain = 'inline-flex min-h-11 items-center justify-center rounded-lg bg-gold px-4 py-2 font-georgia text-sm font-semibold text-deep hover:opacity-90 disabled:opacity-50'
const btnStop = 'inline-flex min-h-11 items-center justify-center rounded-lg border border-red-700 bg-white px-4 py-2 font-georgia text-sm font-semibold text-red-800 hover:bg-red-50 disabled:opacity-50'
const fold = 'gestion-fold flex min-h-11 cursor-pointer items-center justify-between gap-3 px-4 py-2 font-georgia text-base text-deep'

const n = (value) => Number(value || 0).toLocaleString('fr-FR')
const euros = (cents) => (Number(cents || 0) / 100).toLocaleString('fr-FR', { style: 'currency', currency: 'EUR' })
const dollars = (micro) => `${(Number(micro || 0) / 1_000_000).toLocaleString('fr-FR', { minimumFractionDigits: 2, maximumFractionDigits: 2 })} $`
const share = (part, whole) => (whole ? `${Math.round((part / whole) * 100)} %` : '')
const day = (iso) => new Date(`${iso}T12:00:00Z`).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'UTC' }).replace(/^1 /, '1er ')

const EMPTY = { name: '', giftTitle: 'Un tirage ChronoSphère complet offert', giftDescription: 'Trois cartes choisies par vos nombres, reliées à votre thème natal et au ciel du moment.', message: '', appearance: DEFAULT_APPEARANCE, startDay: '', endDay: '', quota: 100, dailyEmailLimit: 30, aiBudgetUsd: 10, emailProvider: 'resend' }
// Chiffres fictifs de l'aperçu (?pilotage_demo=1 sur un site d'essai).
const DEMO = [{
  ...EMPTY, id: 'demo', slug: 'enveloppe-des-possibles', name: 'L’Enveloppe des Possibles', startDay: '2027-01-01', endDay: '2027-01-07', quota: 300, granted: 128, line: { reserved: 12, expired: 3, waiting: 8, uncertain: 1, uncertainSince: '2027-01-03T07:02:00Z' }, status: 'active', emergencyStop: false, state: 'open', aiBudgetUsd: 15,
  emailProvider: 'resend', message: 'Une nouvelle année s’ouvre devant vous. Et si les possibilités étaient plus nombreuses que vous ne l’imaginiez ?\n\nPour accompagner vos premiers pas en 2027, Sébastien et moi vous invitons à découvrir ChronoSphère.\n\nUn tirage vous est offert. Prenez le temps d’explorer ce qu’il pourrait éclairer dans votre cheminement.\n\nLumineuse année 2027.\n\nLumïa 💫',
  stats: {
    visits: 942, opens: 611, gifts: 128, draws: 97, buyers: 9, purchases: 11, purchasesCents: 21900, codesToday: 17,
    ai: { costMicrousd: 2_870_000, reservedMicrousd: 0, calls: 101, readings: 97, estimated: false },
    sources: [{ source: 'facebook', visits: 388, opens: 251, gifts: 52, draws: 41, buyers: 4 }, { source: 'instagram-pub', visits: 274, opens: 170, gifts: 31, draws: 22, buyers: 2 }, { source: 'tiktok', visits: 163, opens: 98, gifts: 19, draws: 13, buyers: 0 }, { source: 'site', visits: 117, opens: 92, gifts: 26, draws: 21, buyers: 3 }],
  },
}]

function Tile({ name, value, detail, children }) {
  return (
    <div className="rounded-xl border border-gold/25 bg-white p-3 sm:p-4">
      <dt className="font-georgia text-sm text-mist">{name}</dt>
      <dd className="mt-1 font-georgia text-2xl text-deep">{value}{children}<span className="mt-1 block text-xs leading-relaxed text-mist">{detail}</span></dd>
    </div>
  )
}

function Meter({ value, max, name }) {
  const width = max ? Math.min(100, (value / max) * 100) : 0
  return (
    <span role="meter" aria-label={name} aria-valuemin={0} aria-valuemax={max} aria-valuenow={Math.min(value, max)} className="mt-2 block h-2 overflow-hidden rounded-full bg-gold/20">
      <span className="block h-full rounded-full bg-gold" style={{ width: `${width}%` }} />
    </span>
  )
}

// Où en est chaque cadeau. Les nombres viennent de la base, qui décide seule des attributions.
function Stock({ campaign }) {
  const line = campaign.line
  if (!line) return <p role="alert" className="mt-4 font-georgia text-sm text-red-800">Les réservations n’ont pas pu être lues. Actualisez la page.</p>
  const rows = [
    ['Disponibles', campaign.quota - campaign.granted - line.reserved, 'ni donnés, ni réservés'],
    ['Réservés', line.reserved, 'promis par e-mail, personne d’autre ne peut les prendre'],
    ['Utilisés', campaign.stats.draws, `tirage fait, sur ${n(campaign.granted)} cadeau${campaign.granted > 1 ? 'x' : ''} attribué${campaign.granted > 1 ? 's' : ''}`],
    ['Expirés', line.expired, 'réservation non ouverte à temps, cadeau remis à disposition'],
    ['Envois incertains', line.uncertain, 'cadeau gardé, rien n’est renvoyé'],
    ['En attente', line.waiting, 'inscrits, servis dans l’ordre tant qu’il reste des cadeaux'],
  ]
  return (
    <section className="mt-5">
      <h4 className="font-georgia text-base text-deep">Suivi des cadeaux</h4>
      {line.uncertain > 0 && (
        <p role="alert" className="mt-2 rounded-xl border border-red-300 bg-red-50 p-3 font-georgia text-sm leading-relaxed text-red-900">
          À surveiller : {n(line.uncertain)} envoi{line.uncertain > 1 ? 's' : ''} sans confirmation{line.uncertainSince ? ` depuis le ${new Date(line.uncertainSince).toLocaleString('fr-FR', { timeZone: 'Europe/Paris', day: 'numeric', month: 'long', hour: '2-digit', minute: '2-digit' })}` : ''}. Le cadeau reste réservé et l’inscription gardée. Nouvelle vérification chaque matin chez Brevo ; aucun second e-mail ne part sans preuve que le premier n’est pas parti.
        </p>
      )}
      <dl className="mt-2 divide-y divide-gold/20 rounded-xl border border-gold/25 bg-white px-4">
        {rows.map(([name, value, detail]) => (
          <div key={name} className="flex items-baseline justify-between gap-4 py-2.5 font-georgia">
            <dt className="text-sm text-deep">{name}<span className="block text-xs leading-relaxed text-mist">{detail}</span></dt>
            <dd className="text-lg text-deep">{n(value)}</dd>
          </div>
        ))}
      </dl>
    </section>
  )
}

function Figures({ campaign }) {
  const s = campaign.stats
  if (!s) return <p role="alert" className="mt-4 font-georgia text-sm text-red-800">Les chiffres n’ont pas pu être lus. Actualisez la page.</p>
  const budget = campaign.aiBudgetUsd * 1_000_000
  return (
    <>
      <dl className="mt-4 grid grid-cols-2 gap-2.5 lg:grid-cols-3">
        <Tile name="Visiteurs" value={n(s.visits)} detail="une fois par visite, sans cookie" />
        <Tile name="Enveloppes ouvertes" value={n(s.opens)} detail={s.visits ? `${share(s.opens, s.visits)} des visiteurs` : ''} />
        <Tile name="Cadeaux attribués" value={`${n(campaign.granted)} / ${n(campaign.quota)}`} detail="liens ouverts"><Meter value={campaign.granted} max={campaign.quota} name="Cadeaux attribués" /></Tile>
        <Tile name="Tirages réalisés" value={n(s.draws)} detail={s.gifts ? `${share(s.draws, s.gifts)} des cadeaux` : ''} />
        <Tile name="Acheteurs ensuite" value={n(s.buyers)} detail={`${n(s.purchases)} achat${s.purchases > 1 ? 's' : ''}, toutes offres · ${euros(s.purchasesCents)}`} />
        <Tile name="Coût IA réel" value={dollars(s.ai.costMicrousd)} detail={`plafond ${n(campaign.aiBudgetUsd)} $${s.ai.estimated ? ' · en partie estimé' : ''}`}><Meter value={Number(s.ai.costMicrousd) + Number(s.ai.reservedMicrousd)} max={budget} name="Plafond IA utilisé" /></Tile>
      </dl>
      <Stock campaign={campaign} />
      <p className={help}>Les cadeaux sont à 0 € et n’entrent pas dans le chiffre d’affaires. Le coût IA est calculé sur la consommation réelle de chaque lecture, au tarif public.</p>
      {s.sources.length > 0 && (
        <div className="mt-4 overflow-x-auto" tabIndex={0} role="region" aria-label="Résultats par origine">
          <table className="w-full min-w-[30rem] font-georgia text-sm text-deep">
            <thead><tr className="border-b border-gold/40 text-left text-mist"><th className="py-2 pr-3 font-normal">Origine</th>{['Visiteurs', 'Ouvertes', 'Cadeaux', 'Tirages', 'Acheteurs'].map((h) => <th key={h} className="px-2 py-2 text-right font-normal">{h}</th>)}</tr></thead>
            <tbody>{s.sources.map((row) => (
              <tr key={row.source} className="border-b border-gold/15"><th scope="row" className="py-2 pr-3 text-left font-normal">{sourceLabel(row.source)}</th>{['visits', 'opens', 'gifts', 'draws', 'buyers'].map((key) => <td key={key} className="px-2 py-2 text-right tabular-nums">{n(row[key])}</td>)}</tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </>
  )
}

function Links({ slug }) {
  const [copied, setCopied] = useState('')
  async function copy(source) {
    try { await navigator.clipboard.writeText(campaignLink(slug, source)); setCopied(source) } catch { setCopied('') }
  }
  return (
    <div className="border-t border-gold/20 p-4">
      <p className={help}>Un lien par endroit où vous publiez. Il contient le nom du réseau et de la campagne, rien sur la personne. Aucune donnée ne part vers Facebook, Instagram ou TikTok.</p>
      <ul className="mt-3 divide-y divide-gold/15">
        {LINK_SOURCES.map((source) => (
          <li key={source} className="flex items-center justify-between gap-3 py-2">
            <span className="min-w-0 font-georgia text-sm text-deep">{sourceLabel(source)}<span className="block truncate text-xs text-mist">{campaignLink(slug, source)}</span></span>
            <button type="button" className={`${btn} shrink-0`} aria-label={`Copier le lien ${sourceLabel(source)}`} onClick={() => copy(source)}>{copied === source ? 'Copié ✓' : 'Copier'}</button>
          </li>
        ))}
      </ul>
    </div>
  )
}

function Preview({ form }) {
  const [play, setPlay] = useState(0)
  const look = form.appearance
  return (
    <div className="self-start lg:sticky lg:top-4">
      <div data-env-scene="" className="relative isolate overflow-hidden rounded-2xl px-5 pb-10 pt-8 text-center" style={{ ...paletteStyle(look.palette), background: '#0b1d42', color: '#fff6dc', textShadow: '0 1px 10px #04081a' }}>
        <Foret cadre palette={look.palette} level={look.particles} stage={play % 2 ? 'opening' : 'sealed'} />
        <p className="relative font-georgia text-2xl leading-tight">{form.name || 'Nom de la campagne'}</p>
        <p className="relative mb-12 mt-2 font-georgia text-sm italic">{look.intro}</p>
        <div className="mx-auto max-w-[260px]"><Enveloppe key={play} seal={look.seal} stage={play % 2 ? 'opening' : 'sealed'} /></div>
        <Lucioles avant level={look.particles} stage={play % 2 ? 'opening' : 'sealed'} />
        <p className="relative mx-auto mt-12 inline-block rounded-full px-6 py-2.5 font-georgia text-sm font-bold" style={{ background: 'var(--env-gold)', color: '#1a1535', textShadow: 'none' }}>{look.openLabel}</p>
      </div>
      <button type="button" className={`${btn} mt-2 w-full`} onClick={() => setPlay((value) => value + 1)}>{play % 2 ? 'Refermer l’enveloppe' : 'Voir l’ouverture'}</button>
    </div>
  )
}

function CampaignForm({ campaign, save, onDone, brevoReady }) {
  const id = campaign.id || 'nouvelle'
  const [form, setForm] = useState(campaign)
  const [busy, setBusy] = useState(false)
  const [notice, setNotice] = useState(null)
  const set = (key) => (event) => { setNotice(null); setForm((current) => ({ ...current, [key]: event.target.value })) }
  const look = (key) => (event) => { setNotice(null); setForm((current) => ({ ...current, appearance: { ...current.appearance, [key]: event.target.value } })) }
  const input = (key, name, props = {}, note = '') => (
    <div><label className={label} htmlFor={`campagne-${id}-${key}`}>{name}</label><input id={`campagne-${id}-${key}`} className={field} value={form[key]} onChange={set(key)} {...props} />{note && <p className={help}>{note}</p>}</div>
  )
  const choice = (key, name, options) => (
    <div><label className={label} htmlFor={`campagne-${id}-${key}`}>{name}</label><select id={`campagne-${id}-${key}`} className={field} value={form.appearance[key]} onChange={look(key)}>{Object.entries(options).map(([value, option]) => <option key={value} value={value}>{option.label || option}</option>)}</select></div>
  )
  async function submit(event) {
    event.preventDefault()
    const checked = cleanCampaign(form)
    if (checked.error) { setNotice({ bad: true, text: ERRORS[checked.error] }); return }
    setBusy(true); setNotice(null)
    try {
      await save({ ...checked.campaign, ...(campaign.id ? { id: campaign.id } : {}) })
      setNotice({ text: campaign.id ? 'Enregistré.' : 'Campagne créée en brouillon.' })
      onDone?.()
    } catch (error) { setNotice({ bad: true, text: ERRORS[error.message] || 'L’enregistrement n’a pas abouti. Réessayez dans un instant.' }) }
    setBusy(false)
  }
  return (
    <form onSubmit={submit} noValidate className="grid grid-cols-1 gap-6 border-t border-gold/20 p-4 lg:grid-cols-[minmax(0,1fr)_20rem]">
      <div className="min-w-0 space-y-4">
        {input('name', 'Nom de la campagne', { maxLength: 80 })}
        {input('giftTitle', 'Titre du cadeau', { maxLength: 80 })}
        <div><label className={label} htmlFor={`campagne-${id}-desc`}>Description du cadeau</label><textarea id={`campagne-${id}-desc`} className={field} rows={2} maxLength={400} value={form.giftDescription} onChange={set('giftDescription')} /><p className={help}>Le cadeau est toujours un tirage ChronoSphère complet. Ces textes le présentent.</p></div>
        <div className="grid gap-4 sm:grid-cols-2">
          {input('startDay', 'Premier jour', { type: 'date' })}
          {input('endDay', 'Dernier jour inclus', { type: 'date' })}
        </div>
        <p className={help}>De minuit le premier jour à minuit le soir du dernier jour, heure de Paris.</p>
        <div className="grid gap-4 sm:grid-cols-3">
          {input('quota', 'Nombre de cadeaux', { type: 'number', inputMode: 'numeric', min: Math.max(1, campaign.granted || 1), max: 100000 })}
          {input('dailyEmailLimit', 'Cadeaux par jour', { type: 'number', inputMode: 'numeric', min: 0, max: 5000 })}
          {input('aiBudgetUsd', 'Plafond IA ($)', { type: 'number', inputMode: 'numeric', min: 0, max: 1000 })}
        </div>
        <p className={help}>Chaque cadeau envoie un seul e-mail, avec son lien. Une personne connectée à son compte n’en reçoit aucun, mais compte aussi dans la limite du jour. La journée repart à 1 h (2 h en été).</p>
        <div>
          <label className={label} htmlFor={`campagne-${id}-emailProvider`}>Messagerie des cadeaux</label>
          <select id={`campagne-${id}-emailProvider`} className={field} value={form.emailProvider || 'resend'} onChange={set('emailProvider')}>
            <option value="resend">Resend, le même compte que les rendez-vous</option>
            <option value="brevo" disabled={!brevoReady}>{brevoReady ? 'Brevo, réservé aux envois promotionnels' : 'Brevo, pas encore configuré'}</option>
          </select>
          <p className={help}>{form.emailProvider === 'brevo'
            ? `Offre gratuite Brevo : ${EMAIL_PROVIDERS.brevo.free} e-mails par jour, partagés avec les nouvelles. Gardez la limite des cadeaux en dessous.`
            : `Offre gratuite Resend : ${EMAIL_PROVIDERS.resend.free} e-mails par jour, partagés avec vos rendez-vous, paiements et commandes. Gardez une limite basse, 30 par exemple.`} Les rendez-vous restent toujours sur Resend.</p>
        </div>
        <div><label className={label} htmlFor={`campagne-${id}-quotaMessage`}>Message quand la journée est complète</label><textarea id={`campagne-${id}-quotaMessage`} className={field} rows={3} maxLength={300} placeholder={quotaMessage(form)} value={form.appearance.quotaMessage || ''} onChange={look('quotaMessage')} /><p className={help}>Laissé vide, le texte grisé s’affiche. L’heure de reprise est ajoutée automatiquement.</p></div>
        <div><label className={label} htmlFor={`campagne-${id}-message`}>Message dans l’enveloppe</label><textarea id={`campagne-${id}-message`} className={field} rows={13} maxLength={2000} value={form.message} onChange={set('message')} /><p className={help}>Une ligne vide sépare deux paragraphes. Le message reste caché jusqu’au premier jour.</p></div>
        <div className="grid gap-4 sm:grid-cols-3">
          {choice('palette', 'Décor', PALETTES)}
          {choice('seal', 'Sceau', SEALS)}
          {choice('particles', 'Lucioles', PARTICLES)}
        </div>
        <div className="grid gap-4 sm:grid-cols-2">
          <div><label className={label} htmlFor={`campagne-${id}-intro`}>Phrase d’accueil</label><input id={`campagne-${id}-intro`} className={field} maxLength={120} value={form.appearance.intro} onChange={look('intro')} /></div>
          <div><label className={label} htmlFor={`campagne-${id}-open`}>Texte du bouton</label><input id={`campagne-${id}-open`} className={field} maxLength={40} value={form.appearance.openLabel} onChange={look('openLabel')} /></div>
        </div>
        <button type="submit" className={btnMain} disabled={busy}>{busy ? 'Enregistrement…' : campaign.id ? 'Enregistrer' : 'Créer en brouillon'}</button>
        {notice && <p role={notice.bad ? 'alert' : 'status'} className={`font-georgia text-sm ${notice.bad ? 'text-red-800' : 'text-emerald-800'}`}>{notice.text}</p>}
      </div>
      <Preview form={form} />
    </form>
  )
}

const ASK = {
  activate: (c) => [`Activer « ${c.name} » ? ${c.granted ? '' : `L’enveloppe s’ouvre du ${day(c.startDay)} au ${day(c.endDay)} inclus, pour ${n(c.quota)} cadeaux.`}`, 'Oui, activer'],
  suspend: () => ['Suspendre ? L’enveloppe se ferme tout de suite. Les cadeaux déjà reçus restent utilisables.', 'Oui, suspendre'],
  stop: () => ['Tout arrêter ? Plus aucun cadeau ni aucune lecture offerte, y compris pour les personnes qui ont déjà leur cadeau. Leur tirage n’est pas perdu\u00a0: il reviendra à la reprise.', 'Oui, tout arrêter'],
  resume: () => ['Lever l’arrêt d’urgence ? Les tirages offerts repartent.', 'Oui, reprendre'],
}

function Campaign({ campaign, act, save, brevoReady }) {
  const [asking, setAsking] = useState('')
  const [busy, setBusy] = useState(false)
  const [failed, setFailed] = useState(false)
  const [stateLabel, tone] = campaign.emergencyStop ? ['Arrêt d’urgence', STATES.paused[1]] : STATES[campaign.state]
  async function confirm() {
    setBusy(true); setFailed(false)
    try { await act(campaign.id, asking); setAsking('') } catch { setFailed(true) }
    setBusy(false)
  }
  const question = asking && ASK[asking](campaign)
  return (
    <section className="rounded-2xl border border-gold/40 bg-white/80 p-5 sm:p-6" aria-labelledby={`campagne-${campaign.id}`}>
      <p className={`inline-block rounded-full border px-3 py-1 font-georgia text-sm ${tone}`}>{stateLabel}</p>
      <h2 id={`campagne-${campaign.id}`} className="mt-2 font-georgia text-2xl font-medium text-deep">{campaign.name}</h2>
      <p className="mt-1 font-georgia text-sm text-mist">Du {day(campaign.startDay)} au {day(campaign.endDay)} inclus, heure de Paris</p>
      <div className="mt-3 flex flex-wrap gap-2">
        {campaign.status === 'active'
          ? <button type="button" className={btn} onClick={() => setAsking('suspend')}>Suspendre</button>
          : <button type="button" className={btnMain} disabled={campaign.state === 'ended'} onClick={() => setAsking('activate')}>Activer</button>}
        {campaign.emergencyStop
          ? <button type="button" className={btnMain} onClick={() => setAsking('resume')}>Lever l’arrêt d’urgence</button>
          : <button type="button" className={btnStop} onClick={() => setAsking('stop')}>Arrêt d’urgence</button>}
      </div>
      {question && (
        <div role="group" aria-label="Confirmation" className="mt-3 flex flex-wrap items-center gap-2 rounded-xl bg-cream p-3">
          <p className="basis-full font-georgia text-sm leading-relaxed text-deep">{question[0]}</p>
          <button type="button" className={asking === 'stop' ? btnStop : btnMain} disabled={busy} onClick={confirm}>{busy ? 'Un instant…' : question[1]}</button>
          <button type="button" className={btn} disabled={busy} onClick={() => { setAsking(''); setFailed(false) }}>Non</button>
          {failed && <p role="alert" className="basis-full font-georgia text-sm text-red-800">Rien n’a changé : l’opération n’a pas abouti. Réessayez dans un instant.</p>}
        </div>
      )}
      <Figures campaign={campaign} />
      <details className="mt-4 rounded-xl border border-gold/35 bg-white"><summary className={fold}>Liens à publier</summary><Links slug={campaign.slug} /></details>
      <details className="mt-3 rounded-xl border border-gold/35 bg-white"><summary className={fold}>Modifier la campagne</summary><CampaignForm campaign={campaign} save={save} brevoReady={brevoReady} /></details>
    </section>
  )
}

export default function CampaignsPanel({ session, demoMode = false }) {
  const token = session?.access_token
  const [campaigns, setCampaigns] = useState(demoMode ? DEMO : null)
  const [failed, setFailed] = useState('')
  const [creating, setCreating] = useState(false)
  const [brevoReady, setBrevoReady] = useState(false)

  const call = useCallback(async (body) => {
    const response = await fetch('/api/rdv-admin?action=campaigns', {
      method: body ? 'POST' : 'GET', cache: 'no-store',
      headers: { Authorization: `Bearer ${token}`, ...(body ? { 'Content-Type': 'application/json' } : {}) },
      ...(body ? { body: JSON.stringify(body) } : {}),
    })
    const json = await response.json().catch(() => ({}))
    if (!response.ok) throw new Error(json.error || 'unavailable')
    return json
  }, [token])
  const load = useCallback(async () => {
    if (demoMode || !token) return
    try { const next = await call(); setCampaigns(next.campaigns); setBrevoReady(next.brevoReady === true); setFailed('') } catch (error) { setFailed(error.message === 'pilotage_forbidden' ? 'hidden' : 'error') }
  }, [call, demoMode, token])
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load() }, [load])

  async function save(campaign) {
    if (demoMode) { setCampaigns((list) => list.map((c) => (c.id === campaign.id ? { ...c, ...campaign } : c))); return }
    await call({ op: 'save', ...campaign })
    await load()
  }
  async function act(id, action) {
    const change = { activate: { op: 'status', status: 'active' }, suspend: { op: 'status', status: 'suspended' }, stop: { op: 'emergency', stop: true }, resume: { op: 'emergency', stop: false } }[action]
    if (demoMode) {
      setCampaigns((list) => list.map((c) => {
        const next = { ...c, status: change.status || c.status, emergencyStop: change.stop ?? c.emergencyStop }
        return { ...next, state: next.emergencyStop || next.status !== 'active' ? 'paused' : 'open' }
      }))
      return
    }
    await call({ ...change, id })
    await load()
  }

  // Réservé à l'administration : invisible pour un autre praticien.
  if (failed === 'hidden') return null
  return (
    <div className="space-y-5" data-campagnes="v1">
      {demoMode && <p className="rounded-xl border border-dashed border-gold bg-cream px-4 py-3 font-georgia text-sm text-deep">Aperçu de la rubrique « Campagnes ». Chiffres fictifs, rien n’est enregistré.</p>}
      {failed && <p role="alert" className="font-georgia text-sm text-red-800">Les campagnes n’ont pas pu être lues. <button type="button" className="min-h-11 underline" onClick={load}>Réessayer</button></p>}
      {!campaigns && !failed && <p role="status" className="font-georgia text-sm text-mist">Chargement…</p>}
      {(campaigns || []).map((campaign) => <Campaign key={campaign.id} campaign={campaign} act={act} save={save} brevoReady={brevoReady} />)}
      {campaigns && !demoMode && (
        <details className="rounded-2xl border border-gold/35 bg-white/80" open={creating} onToggle={(event) => setCreating(event.currentTarget.open)}>
          <summary className={fold}>Créer une autre campagne</summary>
          {creating && <CampaignForm campaign={EMPTY} save={save} brevoReady={brevoReady} onDone={() => setCreating(false)} />}
        </details>
      )}
    </div>
  )
}
