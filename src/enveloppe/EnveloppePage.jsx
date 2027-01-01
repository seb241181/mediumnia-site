import { useCallback, useEffect, useRef, useState } from 'react'
import { MARKETING_CONSENT_TEXT } from '../../lib/marketingConsentText.js'
import { DEFAULT_APPEARANCE, quotaMessage, reopenMessage } from '../../lib/campaignOptions.js'
import { readChronosphereDraft, writeChronosphereDraft } from '../lib/chronosphereDraft.js'
import { readAccount } from '../lib/accountSession.js'
import Enveloppe from './Enveloppe.jsx'
import Foret, { Lucioles } from './Foret.jsx'
import { paletteStyle } from './palette.js'
import { claimGift, claimWithAccount, countOnce, joinWaitlist, loadCampaign, memory, readArrival, remember, requestLink } from './api.js'

// Durée de l'ouverture, réglée sur les étapes d'enveloppe.css.
const OPENING_MS = 4250
// Animations réduites : la même ouverture en fondu, sans aucun déplacement.
const CALM_MS = 2000
const calm = () => Boolean(window.matchMedia?.('(prefers-reduced-motion: reduce)').matches)
// Un lien vient de partir : la personne qui revient sur la page retrouve sa place.
const WAIT_MS = 20 * 60_000
const awaitsLink = (saved = memory()) => Boolean(saved.email) && Date.now() - (saved.sentAt || 0) < WAIT_MS
const day = (iso, back = 0) => new Date(Date.parse(iso) - back).toLocaleDateString('fr-FR', { day: 'numeric', month: 'long', year: 'numeric', timeZone: 'Europe/Paris' }).replace(/^1 /, '1er ')
const FALLBACK = 'Le service est momentanément indisponible. Réessayez dans quelques instants.'

const CLOSED = {
  upcoming: (c) => `Cette enveloppe s’ouvrira le ${day(c.startsAt)}. Revenez à ce moment-là.`,
  paused: () => 'Cette enveloppe fait une pause. Revenez un peu plus tard.',
  ended: () => 'Cette enveloppe s’est refermée. Merci à toutes les personnes qui l’ont ouverte.',
}

function Message({ text }) {
  return <div className="env-message">{text.split(/\n{2,}/).map((p, i) => <p key={i} style={{ '--rang': i }}>{p}</p>)}</div>
}

// Adresse → e-mail avec un lien → cadeau. Une personne connectée à un compte vérifié passe
// directement au cadeau. Chaque étape est refaite et décidée par le serveur.
function Cadeau({ campaign, start, source, link, reload, demo }) {
  // Page rechargée pendant qu'on cherche l'e-mail : on y revient.
  const [pendingEmail] = useState(() => {
    const saved = memory()
    return !link && saved.slug === campaign.slug && awaitsLink(saved) ? saved.email : ''
  })
  const [step, setStep] = useState(link ? 'link' : pendingEmail ? 'sent' : 'offer')
  const [email, setEmail] = useState(pendingEmail)
  const [account, setAccount] = useState(null)
  const [byAccount, setByAccount] = useState(false)
  const [optIn, setOptIn] = useState(false)
  const [website, setWebsite] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [info, setInfo] = useState('')
  const [url, setUrl] = useState('')
  const [waiting, setWaiting] = useState(() => memory().waiting === campaign.slug)
  const titleRef = useRef(null)
  const moved = useRef(false)

  const go = (next) => { moved.current = true; setError(''); setInfo(''); setStep(next) }
  // À chaque étape, la lecture d'écran et le clavier repartent du titre.
  useEffect(() => { if (moved.current) titleRef.current?.focus() }, [step])
  useEffect(() => {
    if (link || demo) return undefined
    let cancelled = false
    readAccount().then((found) => { if (!cancelled) setAccount(found) })
    return () => { cancelled = true }
  }, [link, demo])

  async function run(action) {
    if (busy) return
    setBusy(true); setError(''); setInfo('')
    try { await action() } catch (failure) {
      setError(failure.text || FALLBACK)
      // Journée complète ou dernier cadeau parti : la page relit la campagne et l'annonce.
      if (['session_expired', 'daily_limit', 'full', 'available', 'last_day'].includes(failure.message)) reload()
      if (failure.message === 'account_required') { setAccount(null); go('email'); setError(failure.text) }
      if (failure.message === 'link_expired' && campaign.state === 'open') { go('email'); setError(failure.text) }
    }
    setBusy(false)
  }

  const send = (again) => run(async () => {
    await requestLink({ slug: campaign.slug, email, optIn, source, start, website })
    remember({ slug: campaign.slug, email: email.trim(), sentAt: Date.now() })
    if (again) setInfo('Un nouvel e-mail vient de partir. Utilisez le plus récent.')
    else go('sent')
  })

  const wait = () => run(async () => {
    await joinWaitlist({ slug: campaign.slug, email, source, start, website })
    remember({ waiting: campaign.slug })
    setWaiting(true)
  })

  function receive(result) {
    remember({ email: '', sentAt: 0 })
    setUrl(result.url)
    go(result.outcome === 'already_used' ? 'used' : 'ready')
  }
  const open = () => run(async () => {
    const result = await claimGift({ link: link || 'demo', start })
    if (email) writeChronosphereDraft({ ...readChronosphereDraft(), deliveryEmail: email.trim().toLowerCase() })
    receive(result)
  })
  const openWithAccount = () => run(async () => {
    const result = await claimWithAccount({ slug: campaign.slug, source, start, optIn }, account.token)
    setByAccount(true)
    receive(result)
  })

  const alert = error && <p className="env-erreur" role="alert">{error}</p>
  const consent = (
    <label className="env-case">
      <input type="checkbox" checked={optIn} onChange={(event) => setOptIn(event.target.checked)} />
      <span>{MARKETING_CONSENT_TEXT}<small>Facultatif. Votre cadeau ne dépend pas de ce choix.</small></span>
    </label>
  )
  const address = (
    <>
      <label className="env-champ">Votre adresse e-mail
        <input type="email" name="email" autoComplete="email" inputMode="email" autoCapitalize="none" spellCheck="false" maxLength={254} required value={email} onChange={(event) => setEmail(event.target.value)} />
      </label>
      <label className="env-piege" aria-hidden="true">Ne pas remplir<input type="text" name="website" tabIndex={-1} autoComplete="off" value={website} onChange={(event) => setWebsite(event.target.value)} /></label>
    </>
  )
  const canWait = Boolean(campaign.reopensAt && campaign.waitlist)
  // Déjà un cadeau : le compte le retrouve même quand plus aucune enveloppe n'est disponible.
  const mine = account && <button type="button" className="env-lien" disabled={busy} onClick={openWithAccount}>Retrouver le cadeau de mon compte</button>

  if (step === 'ready') return (
    <section className="env-cadeau">
      <h2 ref={titleRef} tabIndex={-1}>Votre tirage vous attend</h2>
      <p>Il est à vous. Choisissez vos trois nombres, prenez une respiration, et laissez venir votre question.</p>
      <a className="env-bouton" href={url}>Commencer mon tirage</a>
      <p className="env-note">{byAccount ? 'Pas maintenant ? Revenez sur cette page en étant connecté : votre cadeau vous attendra.' : 'Pas maintenant ? Gardez l’e-mail que vous venez de recevoir : son bouton vous ramènera ici pendant six mois.'}</p>
    </section>
  )
  if (step === 'used') return (
    <section className="env-cadeau">
      <h2 ref={titleRef} tabIndex={-1}>Votre tirage a déjà été fait</h2>
      <p>Votre lecture vous attend, vous pouvez la relire quand vous le souhaitez.</p>
      <a className="env-bouton" href={url || '/chronosphere'}>Revoir ma lecture</a>
    </section>
  )
  if (step === 'link') return (
    <section className="env-cadeau">
      <h2 ref={titleRef} tabIndex={-1}>{campaign.giftTitle}</h2>
      <p>{campaign.giftDescription}</p>
      {alert}
      <button type="button" className="env-bouton" disabled={busy} onClick={open}>{busy ? 'Un instant…' : 'Ouvrir mon cadeau'}</button>
    </section>
  )
  if (step === 'sent') return (
    <section className="env-cadeau">
      <h2 ref={titleRef} tabIndex={-1}>Regardez vos e-mails</h2>
      <p>Votre lien personnel arrive à <strong style={{ overflowWrap: 'anywhere' }}>{email.trim()}</strong>. Touchez « Ouvrir mon cadeau » dans cet e-mail. Regardez aussi dans les courriers indésirables.</p>
      {info && <p className="env-info" role="status">{info}</p>}
      {alert}
      {demo && <button type="button" className="env-bouton" onClick={() => go('link')}>Démonstration : ouvrir le lien reçu</button>}
      <p style={{ display: 'flex', flexWrap: 'wrap', gap: '0 22px' }}>
        <button type="button" className="env-lien" disabled={busy} onClick={() => send(true)}>Renvoyer l’e-mail</button>
        <button type="button" className="env-lien" disabled={busy} onClick={() => go('email')}>Changer d’adresse</button>
      </p>
    </section>
  )
  if (campaign.state === 'full') return (
    <section className="env-cadeau">
      <h2>Tous les cadeaux ont trouvé leur destinataire</h2>
      <p>Merci d’avoir ouvert cette enveloppe. Si vous avez déjà reçu votre cadeau, le bouton de votre e-mail fonctionne toujours.</p>
      {alert}
      <a className="env-bouton" href="/chronosphere">Découvrir ChronoSphère</a>
      {mine}
    </section>
  )
  if (campaign.todayFull) return (
    <section className="env-cadeau">
      <h2 ref={titleRef} tabIndex={-1}>Les enveloppes du jour sont parties</h2>
      <p>{quotaMessage(campaign)}</p>
      <p className="env-info">{reopenMessage(campaign)} Vous avez déjà reçu un lien ? Il fonctionne toujours.</p>
      {waiting ? (
        <p className="env-info" role="status"><strong>C’est noté, merci pour votre patience.</strong> Les e-mails partent le matin, dans l’ordre des inscriptions et dans la limite des cadeaux disponibles. Quand vous recevez le vôtre, votre enveloppe est réservée : il indique jusqu’à quand.</p>
      ) : canWait && (
        <form noValidate onSubmit={(event) => { event.preventDefault(); wait() }}>
          <p>Envie de ne pas manquer la vôtre ? Laissez votre adresse : dès qu’une enveloppe se libère, elle vous est réservée et votre lien personnel part par e-mail.</p>
          {address}
          {alert}
          <button type="submit" className="env-bouton" disabled={busy}>{busy ? 'Un instant…' : 'Me prévenir'}</button>
          <p className="env-note">Facultatif. Un seul e-mail, sans inscription aux actualités. Votre adresse est effacée dès l’envoi, ou à la fin de la campagne. <a href="/confidentialite" target="_blank" rel="noopener">Confidentialité</a></p>
        </form>
      )}
      {(waiting || !canWait) && alert}
      <a className={waiting || !canWait ? 'env-bouton' : 'env-lien'} href="/chronosphere">Découvrir ChronoSphère</a>
      {mine}
    </section>
  )
  if (step === 'offer') return (
    <section className="env-cadeau">
      <h2>{campaign.giftTitle}</h2>
      <p>{campaign.giftDescription}</p>
      <ul className="env-garanties">
        <li>Aucun paiement, aucune carte bancaire, aucun engagement.</li>
        <li>{campaign.quota.toLocaleString('fr-FR')} tirages offerts, jusqu’au {day(campaign.endsAt, 1)} inclus.</li>
        <li>Un nombre limité d’enveloppes s’ouvre chaque jour.</li>
      </ul>
      {account ? (
        <>
          <p className="env-note">Vous êtes connecté avec <strong style={{ overflowWrap: 'anywhere' }}>{account.email}</strong> : aucun e-mail à attendre.</p>
          {consent}
          {alert}
          <button type="button" className="env-bouton" disabled={busy} onClick={openWithAccount}>{busy ? 'Un instant…' : 'Recevoir mon tirage'}</button>
          <button type="button" className="env-lien" disabled={busy} onClick={() => { setOptIn(false); go('email') }}>Utiliser une autre adresse</button>
        </>
      ) : (
        <button type="button" className="env-bouton" onClick={() => go('email')}>Recevoir mon tirage</button>
      )}
    </section>
  )
  return (
    <form className="env-cadeau" noValidate onSubmit={(event) => { event.preventDefault(); send(false) }}>
      <h2 ref={titleRef} tabIndex={-1}>À quelle adresse vous écrire ?</h2>
      <p>Vous allez recevoir un seul e-mail, avec votre lien personnel pour ouvrir votre cadeau. Un seul cadeau par personne.</p>
      {address}
      {consent}
      {alert}
      <button type="submit" className="env-bouton" disabled={busy}>{busy ? 'Envoi…' : 'Recevoir mon lien'}</button>
      <p className="env-note">Votre adresse sert à vous envoyer ce lien. Pour la règle d’un cadeau par personne, nous n’en gardons qu’une empreinte illisible. <a href="/confidentialite" target="_blank" rel="noopener">Confidentialité</a></p>
    </form>
  )
}

export default function EnveloppePage() {
  const [arrival] = useState(() => readArrival())
  const [data, setData] = useState(null)
  const [failed, setFailed] = useState(false)
  // L'ouverture se joue à chaque visite, sauf si l'on vient chercher son cadeau.
  const [stage, setStage] = useState(() => (arrival.link || awaitsLink() ? 'open' : 'sealed'))
  const titleRef = useRef(null)
  const byHand = useRef(false)
  // Vrai seulement après une ouverture animée : la lumière se retire alors sur la lettre.
  const [lit, setLit] = useState(false)

  const load = useCallback(async () => {
    setFailed(false)
    try { setData(await loadCampaign(arrival.link.split('.')[0])) } catch { setFailed(true) }
  }, [arrival])
  // eslint-disable-next-line react-hooks/set-state-in-effect
  useEffect(() => { load() }, [load])

  const campaign = data?.campaign || null
  const readable = Boolean(campaign?.message)
  const slug = campaign?.slug
  useEffect(() => { if (slug) countOnce(slug, 'visit', arrival.source) }, [slug, arrival])
  useEffect(() => { if (campaign) document.title = `${campaign.name} | MediumIA` }, [campaign])

  const reveal = useCallback(() => { setStage('open'); window.scrollTo(0, 0) }, [])
  useEffect(() => {
    if (stage !== 'opening') return undefined
    const timer = setTimeout(reveal, calm() ? CALM_MS : OPENING_MS)
    return () => clearTimeout(timer)
  }, [stage, reveal])
  useEffect(() => { if (stage === 'open' && byHand.current) titleRef.current?.focus({ preventScroll: true }) }, [stage])

  function open() {
    byHand.current = true
    countOnce(slug, 'open', arrival.source)
    // Second appui pendant l'animation : la carte tout de suite.
    if (stage === 'opening') reveal()
    else { setLit(true); setStage('opening') }
  }

  const look = campaign?.appearance || DEFAULT_APPEARANCE
  const showLetter = campaign && stage === 'open' && (readable || arrival.link)
  return (
    <div className="env-page" data-env-scene="" style={paletteStyle(look.palette)}>
      <Foret palette={look.palette} level={look.particles} stage={showLetter ? 'open' : stage === 'opening' ? 'opening' : 'sealed'} />
      <header className="env-entete"><a href="/" aria-label="MediumIA, accueil"><span className="env-symbole" aria-hidden="true" />MediumIA</a></header>
      {data?.demo && <p className="env-demo">Démonstration : rien n’est envoyé ni attribué.</p>}
      <main className="env-scene-page">
        {showLetter ? (
          <article className="env-lettre">
            <span className="env-symbole" aria-hidden="true" />
            <h1 ref={titleRef} tabIndex={-1}>{campaign.name}</h1>
            {readable && !arrival.link && <Message text={campaign.message} />}
            <Cadeau campaign={campaign} start={data.start} source={arrival.source} link={arrival.link} reload={load} demo={Boolean(data.demo)} />
          </article>
        ) : (
          <>
            <div className={stage === 'opening' ? 'env-annonce env-efface' : 'env-annonce'}>
              <h1 className="env-titre">{campaign?.name || 'L’Enveloppe'}</h1>
              <p className="env-intro">{readable || !data ? look.intro : ' '}</p>
            </div>
            <Enveloppe stage={stage === 'open' ? 'sealed' : stage} seal={look.seal} label={look.openLabel} onOpen={readable ? open : undefined} />
            {readable && (stage === 'opening'
              ? <button type="button" className="env-lien env-passer" onClick={open}>Passer l’animation</button>
              : <button type="button" className="env-bouton env-ouvrir" onClick={open}>{look.openLabel}</button>)}
            {data && !readable && <p className="env-etat" role="status">{CLOSED[campaign?.state]?.(campaign) || 'Aucune enveloppe ne vous attend pour le moment.'}</p>}
            {failed && <p className="env-etat" role="alert">{FALLBACK} <button type="button" className="env-lien" onClick={load}>Réessayer</button></p>}
          </>
        )}
      </main>
      {!showLetter && <Lucioles avant level={look.particles} stage={stage} />}
      {stage === 'opening' && <span className="env-lumiere env-lumiere-opening" aria-hidden="true" />}
      {showLetter && lit && <span className="env-lumiere env-lumiere-open" aria-hidden="true" />}
      <footer className="env-liens"><a href="/rdv/sebastien-seguin">Prendre rendez-vous</a><a href="/chronosphere">ChronoSphère</a><a href="/confidentialite">Confidentialité</a></footer>
    </div>
  )
}
