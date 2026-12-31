import { lazy, Suspense, useEffect, useState } from 'react'
import foret from '../enveloppe/images/foret-ordi-1280.webp'

// Invitation à ouvrir l'enveloppe, posée avec les découvertes gratuites de l'accueil.
// Ni fenêtre, ni bandeau : elle n'apparaît que pendant une campagne ouverte, plus bas
// que la prise de rendez-vous, et ne déplace donc rien sous le doigt du visiteur.
const Enveloppe = lazy(() => import('../enveloppe/Enveloppe.jsx'))
const DEMO = { seal: 'chronosphere', name: 'L’Enveloppe des Possibles', giftTitle: 'Un tirage ChronoSphère complet offert', intro: 'Une enveloppe vous attend.' }

export default function CampaignInvitation() {
  const [campaign, setCampaign] = useState(null)
  useEffect(() => {
    let active = true
    fetch('/api/rdv-config?campaignAction=banner')
      .then((response) => (response.ok ? response.json() : {}))
      .then((data) => {
        // Site d'essai sans base : l'invitation se voit quand même. Jamais sur mediumia.fr.
        const demo = data.configured === false && window.location.hostname.endsWith('.vercel.app')
        if (active) setCampaign(data.campaign || (demo ? DEMO : null))
      })
      .catch(() => {})
    return () => { active = false }
  }, [])
  if (!campaign) return null
  return (
    <section className="mx-auto max-w-6xl px-6 pt-16" aria-labelledby="enveloppe-invitation" data-campagne="invitation">
      <a href="/enveloppe?utm_source=site" className="group relative isolate flex flex-col items-center gap-7 overflow-hidden rounded-3xl border border-gold/60 px-6 pb-9 pt-12 text-center shadow-[0_16px_44px_rgba(26,21,53,.28)] sm:flex-row sm:gap-12 sm:px-12 sm:py-12 sm:text-left"
        style={{ background: '#0b1d42', color: '#fff6dc' }}>
        <img src={foret} alt="" loading="lazy" decoding="async" className="absolute inset-0 -z-10 h-full w-full object-cover" />
        <span className="absolute inset-0 -z-10" style={{ background: 'linear-gradient(180deg, rgba(4,8,26,.18), rgba(4,8,26,.72) 62%)' }} aria-hidden="true" />
        <span className="w-60 shrink-0 sm:w-72"><Suspense fallback={<span className="block aspect-[1200/705]" />}><Enveloppe simple seal={campaign.seal} /></Suspense></span>
        <span style={{ textShadow: '0 1px 12px #04081a, 0 0 4px #04081a' }}>
          <span className="block font-georgia text-lg italic">{campaign.intro}</span>
          <span id="enveloppe-invitation" role="heading" aria-level={2} className="mt-1 block font-georgia text-3xl font-medium leading-tight sm:text-4xl">{campaign.name}</span>
          <span className="mt-2 block font-georgia text-base">{campaign.giftTitle}</span>
          <span className="mt-6 inline-flex min-h-[48px] items-center rounded-full bg-gold px-7 font-georgia text-base font-bold text-deep transition-transform group-hover:translate-x-1" style={{ textShadow: 'none' }}>Découvrir l’enveloppe →</span>
        </span>
      </a>
    </section>
  )
}
