import { lazy, Suspense, useEffect, useState } from 'react'

// Invitation à ouvrir l'enveloppe, posée avec les découvertes gratuites de l'accueil.
// Ni fenêtre, ni bandeau : elle n'apparaît que pendant une campagne ouverte, plus bas
// que la prise de rendez-vous, et ne déplace donc rien sous le doigt du visiteur.
const Enveloppe = lazy(() => import('../enveloppe/Enveloppe.jsx'))
const DEMO = { name: 'L’Enveloppe des Possibles', giftTitle: 'Un tirage ChronoSphère complet offert', intro: 'Une enveloppe vous attend.' }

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
      <a href="/enveloppe?utm_source=site" className="group flex flex-col items-center gap-6 rounded-3xl border border-gold/60 px-6 py-8 text-center shadow-[0_16px_44px_rgba(26,21,53,.18)] sm:flex-row sm:gap-10 sm:px-10 sm:text-left"
        style={{ background: 'radial-gradient(circle at 20% 50%, #1b2a63, #070b22 75%)', color: '#f8e9bd' }}>
        <span className="w-44 shrink-0 sm:w-52"><Suspense fallback={<span className="block aspect-[3/2]" />}><Enveloppe small /></Suspense></span>
        <span>
          <span className="block font-georgia text-base italic opacity-85">{campaign.intro}</span>
          <span id="enveloppe-invitation" role="heading" aria-level={2} className="mt-1 block font-georgia text-3xl font-medium leading-tight">{campaign.name}</span>
          <span className="mt-2 block font-georgia text-base opacity-90">{campaign.giftTitle}</span>
          <span className="mt-5 inline-flex min-h-[48px] items-center rounded-full bg-gold px-7 font-georgia text-base font-bold text-deep transition-transform group-hover:translate-x-1">Découvrir l’enveloppe →</span>
        </span>
      </a>
    </section>
  )
}
