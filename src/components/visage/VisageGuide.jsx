import { Suspense, lazy } from 'react'

const VisageGuidePage = lazy(() => import('./VisageGuidePage.jsx'))

// Démonstration réservée au TEST : tant que Sébastien n'a pas donné son accord,
// la page ne s'ouvre pas sur le site public, même si l'adresse est devinée.
const surSitePublic = () => typeof window !== 'undefined' && /(^|\.)mediumia\.fr$/.test(window.location.hostname)

export default function VisageGuide({ onBack }) {
  if (surSitePublic()) {
    return (
      <div className="min-h-screen bg-cream px-6 pt-32 text-center font-georgia text-deep">
        <p>Cette page n’est pas encore ouverte.</p>
        <button type="button" onClick={onBack} className="mt-6 rounded-xl bg-deep px-6 py-3 font-bold text-gold">Retour à l’accueil</button>
      </div>
    )
  }
  return <Suspense fallback={<div className="min-h-screen bg-cream" />}><VisageGuidePage onBack={onBack} /></Suspense>
}
