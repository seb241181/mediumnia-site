import { useEffect, useState } from 'react'

// Campagne ouverte, telle que l'accueil peut l'annoncer. Le premier écran et l'invitation
// plus bas partagent la même demande : une seule lecture du serveur, renouvelée après une minute.
const DEMO = { seal: 'chronosphere', name: 'L’Enveloppe des Possibles', giftTitle: 'Un tirage ChronoSphère complet offert', intro: 'Une enveloppe vous attend.' }
let request = null
let askedAt = 0

function loadBanner() {
  if (request && Date.now() - askedAt < 60_000) return request
  askedAt = Date.now()
  request = fetch('/api/rdv-config?campaignAction=banner')
    .then((response) => (response.ok ? response.json() : {}))
    .then((data) => {
      // Site d'essai sans base : l'annonce se voit quand même. Jamais sur mediumia.fr.
      const demo = data.configured === false && window.location.hostname.endsWith('.vercel.app')
      return data.campaign || (demo ? DEMO : null)
    })
    .catch(() => null)
  return request
}

export function useCampaignBanner() {
  const [campaign, setCampaign] = useState(null)
  useEffect(() => {
    let active = true
    loadBanner().then((found) => { if (active) setCampaign(found) })
    return () => { active = false }
  }, [])
  return campaign
}
