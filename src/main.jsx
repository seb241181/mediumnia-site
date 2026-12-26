import './lib/errorMonitoring.js'
import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import './index.css'
import App from './App.jsx'
import InfosPage from './components/InfosPage.jsx'
import ConferenceLivePage from './components/ConferenceLivePage.jsx'
import ConferenceCockpitPage from './components/ConferenceCockpitPage.jsx'
import ConferenceRehearsalTokenPage from './components/ConferenceRehearsalTokenPage.jsx'
import GlobalAccount from './components/GlobalAccount.jsx'
import SiteGuardian from './components/SiteGuardian.jsx'
import EmailPreferencesPage from './components/account/EmailPreferencesPage.jsx'
import AccountPage from './components/account/AccountPage.jsx'
import LumiaCollectorPage from './components/LumiaCollectorPage.jsx'
import AppErrorBoundary from './components/AppErrorBoundary.jsx'
import { supabase } from './lib/supabase.js'
import { installProOnboardingRedirect } from './lib/proOnboarding.js'
import { countSiteVisitOnce } from './lib/siteVisit.js'

const pathname = window.location.pathname
const isConferenceLiveRoute = pathname.startsWith('/live/')
const isConferenceCockpitRoute = pathname.startsWith('/pro/conference/')
const isConferenceRehearsalRoute = pathname.startsWith('/pro/conference-rehearsal/')

// Confirmation d'e-mail pendant le parcours Pro : retour vers /agents.
installProOnboardingRedirect(supabase)

// Compteur de visites du site (une fois par visite, sans cookie).
countSiteVisitOnce()

let page = <App />
if (pathname === '/infos' || pathname === '/infos/') page = <InfosPage />
if (isConferenceLiveRoute) page = <ConferenceLivePage />
if (isConferenceCockpitRoute) page = <ConferenceCockpitPage />
if (isConferenceRehearsalRoute) page = <ConferenceRehearsalTokenPage />
// Espace client : rendez-vous et règlements du compte connecté.
if (pathname === '/mon-espace' || pathname.startsWith('/mon-espace/')) page = <AccountPage />
const isLumiaRoute = pathname === '/lumia' || pathname === '/lumia/' || pathname === '/lumia.html'
if (isLumiaRoute) page = <LumiaCollectorPage />
// Liens des e-mails : confirmer son inscription aux actualités, ou se désinscrire.
if (pathname === '/preferences-email') page = <EmailPreferencesPage />

// Le Gardien : <App /> l'affiche déjà. Ici, les pages publiques servies hors de <App />
// (les écrans de conférence en direct et le cockpit n'en ont pas).
const isGuardianStandaloneRoute = isLumiaRoute
  || ['/infos', '/infos/', '/preferences-email', '/mon-espace'].includes(pathname)
  || pathname.startsWith('/mon-espace/')

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <AppErrorBoundary>{page}</AppErrorBoundary>
    {!isLumiaRoute && <AppErrorBoundary silent><GlobalAccount /></AppErrorBoundary>}
    {isGuardianStandaloneRoute && <AppErrorBoundary silent><SiteGuardian /></AppErrorBoundary>}
  </StrictMode>,
)
