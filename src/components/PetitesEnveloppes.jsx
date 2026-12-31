import { lazy, Suspense } from 'react'
import { useCampaignBanner } from '../lib/campaignBanner.js'
import '../styles/petites-enveloppes.css'

// De petites enveloppes flottent dans le premier écran de l'accueil (demande de Sébastien,
// 01/01/2027). Un seul lien pour les trois ; elles occupent des espaces libres, sans rien
// déplacer ni couvrir, et n'existent que pendant une campagne ouverte.
const Enveloppe = lazy(() => import('../enveloppe/Enveloppe.jsx'))

export default function PetitesEnveloppes() {
  const campaign = useCampaignBanner()
  if (!campaign) return null
  return (
    <a className="petites-enveloppes" href="/enveloppe?utm_source=site" data-campagne="flottantes" aria-label={`${campaign.intro} ${campaign.name} : ${campaign.giftTitle}`}>
      <Suspense fallback={null}>
        <span className="pe pe-grande">
          <span className="pe-appel"><Enveloppe simple seal={campaign.seal} /></span>
          <span className="pe-mot">{campaign.intro}</span>
        </span>
        <span className="pe pe-gauche"><Enveloppe simple seal={campaign.seal} /></span>
        <span className="pe pe-droite"><Enveloppe simple seal={campaign.seal} /></span>
      </Suspense>
    </a>
  )
}
