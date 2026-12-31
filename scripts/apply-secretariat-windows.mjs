import { readFile, writeFile } from 'node:fs/promises'

// Secrétariat en fenêtres (10/12/2026). À lancer APRÈS apply-secretariat-today.mjs.
// La rubrique « Rendez-vous » est découpée en quatre fenêtres :
//   Demandes · Planning (agenda) · Règlements (à encaisser) · Livre des comptes.
// Chaque fenêtre a son adresse (/rdv#demandes, #planning, #reglements, #livre)
// et peut s'ouvrir dans une fenêtre séparée du navigateur.
// Toutes restent montées (simplement masquées) : les boutons « Encaisser »
// d'une fenêtre ouvrent toujours la fenêtre de paiement, affichée par-dessus.
// Idempotent : sans effet si déjà appliqué.

const dashboardPath = new URL('../src/components/rdv/RdvDashboard.jsx', import.meta.url)
const accountingPath = new URL('../src/components/rdv/AccountingSection.jsx', import.meta.url)
let source = await readFile(dashboardPath, 'utf8')
let accounting = await readFile(accountingPath, 'utf8')

function once(text, before, after, label) {
  if (text.split(before).length !== 2) throw new Error(`Fenêtres du secrétariat : ancre absente ou ambiguë : ${label}`)
  return text.replace(before, after)
}

if (!accounting.includes('data-accounting-windows="v1"')) {
  accounting = once(accounting, `import { useEffect, useMemo, useState } from 'react'`,
    `import { useEffect, useMemo, useState } from 'react'\nimport { createPortal } from 'react-dom'`, 'import portail')
  accounting = once(accounting,
    `export default function AccountingSection({ practitionerId, session, services = [], showDailyPayments = true }) {`,
    `export default function AccountingSection({ practitionerId, session, services = [], showDailyPayments = true, showFollowUp = true }) {`,
    'signature')
  accounting = once(accounting,
    `      <RdvBalanceWatch practitionerId={practitionerId} session={session} />`,
    `      {showFollowUp && <RdvBalanceWatch practitionerId={practitionerId} session={session} />}`, 'soldes')
  accounting = once(accounting,
    `      <DepositSettlements practitionerId={practitionerId} session={session} onChanged={() => setDayNonce(value => value + 1)} />`,
    `      {showFollowUp && <DepositSettlements practitionerId={practitionerId} session={session} onChanged={() => setDayNonce(value => value + 1)} />}`, 'arrhes')
  // Fenêtres de saisie rendues dans <body> : visibles même depuis une autre fenêtre du secrétariat.
  accounting = once(accounting,
    `      {slotOfferOpen && <SlotOfferModal practitionerId={practitionerId} session={session} onClose={() => setSlotOfferOpen(false)} />}`,
    `      {slotOfferOpen && createPortal(<SlotOfferModal practitionerId={practitionerId} session={session} onClose={() => setSlotOfferOpen(false)} />, document.body)}`,
    'portail créneau')
  accounting = once(accounting,
    `      {manualPayment && (
        <ManualPaymentModal`,
    `      {manualPayment && createPortal(
        <ManualPaymentModal`, 'portail encaissement')
  accounting = once(accounting,
    `          onSaved={() => setRefreshNonce(value => value + 1)}
        />
      )}
    </section>`,
    `          onSaved={() => setRefreshNonce(value => value + 1)}
        />,
        document.body,
      )}
    </section>`, 'fin portail encaissement')
  accounting = once(accounting,
    `    <section id="mediumia-accounting" className="rounded-2xl border border-gold/25 bg-white/60 p-6">`,
    `    <section id="mediumia-accounting" data-accounting-windows="v1" className="rounded-2xl border border-gold/25 bg-white/80 p-4 sm:p-6">`,
    'marqueur')
  // Un encaissement saisi ailleurs (Règlements) met à jour le livre.
  accounting = once(accounting,
    `    window.addEventListener('mediumia:manual-payment', openFromBooking)`,
    `    window.addEventListener('mediumia:manual-payment', openFromBooking)\n    const refreshLedger = () => setDayNonce(value => value + 1)\n    window.addEventListener('mediumia:finance-saved', refreshLedger)`,
    'écoute finance')
  accounting = once(accounting,
    `    return () => window.removeEventListener('mediumia:manual-payment', openFromBooking)`,
    `    return () => { window.removeEventListener('mediumia:manual-payment', openFromBooking); window.removeEventListener('mediumia:finance-saved', refreshLedger) }`,
    'fin écoute finance')
  await writeFile(accountingPath, accounting)
}

if (source.includes('data-secretariat-windows="v1"')) {
  console.log('MediumIA secrétariat : fenêtres déjà appliquées')
  process.exit(0)
}

source = once(source, `import SecretariatToday from './SecretariatToday'`,
  `import SecretariatToday from './SecretariatToday'\nimport GestionNav from './GestionNav.jsx'\nimport { GESTION_SCREENS, SECRETARIAT_WINDOWS, initialSecretariatWindow } from '../../lib/secretariatWindows.js'\nimport RdvBalanceWatch from './RdvBalanceWatch.jsx'\nimport DepositSettlements from './DepositSettlements.jsx'`,
  'import onglets')

source = once(source, `  const [activePanel, setActivePanel] = useState('rdv')`,
  `  const [activePanel, setActivePanel] = useState('rdv')\n  const [rdvWindow, setRdvWindow] = useState(initialSecretariatWindow)`,
  'état fenêtre')

// Un seul menu pour tous les écrans, en haut, et le titre de l'écran ouvert.
source = once(source, `  const canSeePilotage = practitioners.some(p => p.slug === 'sebastien-seguin') || window.location.hostname.endsWith('.vercel.app')\n`,
  `  const canSeePilotage = practitioners.some(p => p.slug === 'sebastien-seguin') || window.location.hostname.endsWith('.vercel.app')
  const screen = workspace === 'pilotage' && canSeePilotage ? 'aujourdhui' : activePanel === 'rdv' ? rdvWindow : activePanel
  const screenInfo = GESTION_SCREENS.find(item => item.id === screen) || GESTION_SCREENS[1]
  function openScreen(id) {
    setWorkspace(id === 'aujourdhui' ? 'pilotage' : 'rdv')
    if (SECRETARIAT_WINDOWS.includes(id)) { setActivePanel('rdv'); setRdvWindow(id) }
    else if (id !== 'aujourdhui') setActivePanel(id)
    // Garde l'adresse à jour (sans recharger) pour pouvoir la copier ou l'ouvrir ailleurs.
    if (window.location.hash !== '#encaisser') {
      const hash = SECRETARIAT_WINDOWS.includes(id) ? \`#\${id}\` : ''
      try { window.history.replaceState(null, '', \`\${window.location.pathname}\${id === 'aujourdhui' ? '' : window.location.search}\${hash}\`) } catch { /* adresse inchangée */ }
    }
    window.scrollTo({ top: 0 })
  }\n`, 'choix de l’écran')
{
  const start = source.indexOf('        {/* Page heading */}')
  const end = source.indexOf(`        {workspace === 'pilotage' && canSeePilotage ? (`)
  if (start < 0 || end < start) throw new Error('Fenêtres du secrétariat : ancre absente : menu')
  source = source.slice(0, start) + `        {(canSeePilotage || practitioners.length > 0) && (
          <GestionNav value={screen} onChange={openScreen} counts={gestionCounts}
            hidden={[...(canSeePilotage ? [] : ['aujourdhui', 'campagnes']), !activePractitioner || activePractitioner.slug === 'sebastien-seguin' ? '' : 'email']} />
        )}
        <div className={screen === 'aujourdhui' ? 'sr-only' : 'mb-5 flex items-start justify-between gap-3'}>
          <div className="min-w-0">
            <h1 className="font-georgia text-2xl font-medium leading-tight sm:text-3xl">{screenInfo.title}</h1>
            <p className="mt-1 font-georgia text-sm leading-relaxed text-mist">{screenInfo.detail}</p>
          </div>
          {workspace !== 'pilotage' && (
            <button type="button" onClick={onOpenLumia} className="min-h-11 shrink-0 rounded-lg border border-gold/35 bg-white px-3 py-2 font-georgia text-sm text-deep hover:bg-cream">
              Parler à Lumia
            </button>
          )}
        </div>

` + source.slice(end)
}

// Les raccourcis de la page « Aujourd'hui » ouvrent la bonne fenêtre.
source = once(source, `                  setActivePanel(target === 'email' ? 'email' : 'rdv')`,
  `                  setActivePanel(target === 'email' ? 'email' : 'rdv')\n                  setRdvWindow({ agenda: 'planning', demandes: 'demandes', encaisser: 'reglements', virements: 'reglements' }[target] || 'demandes')`,
  'raccourcis Aujourd’hui')

const original = `                    {activePanel === 'rdv' && (
                      <>
                  <a href="/rdv?vue=agenda" className="inline-flex min-h-11 items-center rounded border border-gold/40 bg-white px-4 py-2 font-georgia text-sm font-semibold text-deep">Ouvrir mon agenda seul →</a>
                  {/* Agenda quotidien complet, y compris les horaires déjà passés aujourd'hui. */}
                  <BankTransferAdminPanel practitionerId={activePractitioner.id} session={session}
                    onChanged={() => { loadMe(session); loadAttention(session) }} />
                  <UnifiedAgenda key={activePractitioner.id} practitionerId={activePractitioner.id} session={session} onOpenLumia={onOpenLumia} />
                  <DailyPayments
                    practitionerId={activePractitioner.id}
                    session={session}
                  />
`
const replacement = `                    {activePanel === 'rdv' && (
                      <div data-secretariat-windows="v1" className="space-y-5">
                  {/* Planning : agenda complet, note du jour, recherche par téléphone. */}
                  <div className={rdvWindow === 'planning' ? 'space-y-5' : 'hidden'}>
                    <UnifiedAgenda key={activePractitioner.id} practitionerId={activePractitioner.id} session={session} onOpenLumia={onOpenLumia} />
                  </div>
                  {/* Règlements : ce qui reste à encaisser. */}
                  <div className={rdvWindow === 'reglements' ? 'space-y-5' : 'hidden'}>
                    <DailyPayments
                      practitionerId={activePractitioner.id}
                      session={session}
                    />
                    <RdvBalanceWatch practitionerId={activePractitioner.id} session={session} />
                    <DepositSettlements practitionerId={activePractitioner.id} session={session}
                      onChanged={() => window.dispatchEvent(new CustomEvent('mediumia:finance-saved'))} />
                    <BankTransferAdminPanel practitionerId={activePractitioner.id} session={session}
                      onChanged={() => { loadMe(session); loadAttention(session) }} />
                  </div>
                  <div className={rdvWindow === 'demandes' ? 'space-y-5' : 'hidden'}>
`
source = once(source, original, replacement, 'début de la rubrique Rendez-vous')

source = once(source, `                  {/* Visios à suivre : paiements vérifiés, dossiers réglés masqués de ce panneau uniquement. */}
                  <UpcomingVisioToCollect`,
`                  </div>
                  <div className={rdvWindow === 'reglements' ? 'space-y-5' : 'hidden'}>
                  {/* Visios à suivre : paiements vérifiés, dossiers réglés masqués de ce panneau uniquement. */}
                  <UpcomingVisioToCollect`, 'visios à régler')

source = once(source, `                  {/* Caisse accessible dans Rendez-vous (y compris /rdv#encaisser). */}
                  <AccountingSection
                    practitionerId={activePractitioner.id}
                    session={session}
                    services={activePractitioner.services || []}
                    showDailyPayments={false}
                  />

                      </>
                    )}`,
`                  </div>
                  {/* Livre des comptes (y compris /rdv#encaisser). */}
                  <div className={rdvWindow === 'livre' ? 'space-y-5' : 'hidden'}>
                  <AccountingSection
                    practitionerId={activePractitioner.id}
                    session={session}
                    services={activePractitioner.services || []}
                    showDailyPayments={false}
                    showFollowUp={false}
                  />
                  </div>
                      </div>
                    )}`, 'livre des comptes')

await writeFile(dashboardPath, source)
console.log('MediumIA secrétariat : fenêtres Rendez-vous, Planning, Règlements, Livre des comptes appliquées')
