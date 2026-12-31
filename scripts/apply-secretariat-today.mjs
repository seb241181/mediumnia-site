import { readFile, writeFile } from 'node:fs/promises'

// Refonte du pilotage en secrétariat (10/12/2026).
// À lancer EN DERNIER : part du RdvDashboard.jsx déjà transformé par les autres
// scripts (apply-pilotage-dashboard, apply-lumia-assistant-console…).
//   - l'onglet « Aujourd'hui » (SecretariatToday) devient l'écran d'accueil ;
//   - les raccourcis #encaisser, ?vue=… et ?slug=… ouvrent toujours « Rendez-vous » ;
//   - les statistiques du site restent disponibles, repliées en bas.
// Idempotent : sans effet si déjà appliqué.

const path = new URL('../src/components/rdv/RdvDashboard.jsx', import.meta.url)
let source = await readFile(path, 'utf8')

if (source.includes('data-secretariat-mount="v1"')) {
  console.log('MediumIA secrétariat : déjà appliqué')
  process.exit(0)
}

function once(before, after, label) {
  if (source.split(before).length !== 2) throw new Error(`Secrétariat : ancre absente ou ambiguë : ${label}`)
  source = source.replace(before, after)
}

once(
  `import PilotageDashboard from './PilotageDashboard'`,
  `import PilotageDashboard from './PilotageDashboard'\nimport SecretariatToday from './SecretariatToday'\nimport NewsletterPanel from './NewsletterPanel'\nimport { makeSecretariatDemo } from '../../lib/secretariatDemo.js'`,
  'import',
)

once(
  `  const [workspace, setWorkspace] = useState('rdv')`,
  `  // Accueil : « Aujourd'hui ». Un lien direct (#encaisser, ?vue=agenda, ?slug=…) ouvre « Rendez-vous ».\n  const [workspace, setWorkspace] = useState(() => (window.location.hash || new URLSearchParams(window.location.search).has('vue') || new URLSearchParams(window.location.search).has('slug')) ? 'rdv' : 'pilotage')`,
  'workspace par défaut',
)

source = source.split(`{workspace === 'pilotage' ? 'Pilotage MediumIA' : 'MediumIA Rendez-vous'}`).join(`{workspace === 'pilotage' ? 'Secrétariat' : 'MediumIA Rendez-vous'}`)
source = source.split(`{workspace === 'pilotage' ? 'Comprendre les parcours pour décider quoi améliorer.' : 'Votre pratique. Votre agenda. Vos rendez-vous réunis.'}`)
  .join(`{workspace === 'pilotage' ? 'Votre journée, ce qui attend une réponse, la caisse.' : 'Votre pratique. Votre agenda. Vos rendez-vous réunis.'}`)

once(
  `            <button
              onClick={() => setWorkspace('rdv')}
              className={\`rounded-lg px-4 py-2.5 font-georgia text-xs transition-colors \${workspace === 'rdv' ? 'bg-deep text-gold' : 'text-mist hover:text-deep'}\`}
            >
              Rendez-vous
            </button>
            <button
              onClick={() => setWorkspace('pilotage')}
              className={\`rounded-lg px-4 py-2.5 font-georgia text-xs transition-colors \${workspace === 'pilotage' ? 'bg-deep text-gold' : 'text-mist hover:text-deep'}\`}
            >
              Pilotage MediumIA
            </button>`,
  `            <button
              onClick={() => setWorkspace('pilotage')}
              aria-pressed={workspace === 'pilotage'}
              className={\`min-h-11 rounded-lg px-4 py-2.5 font-georgia text-sm transition-colors \${workspace === 'pilotage' ? 'bg-deep text-gold' : 'text-mist hover:text-deep'}\`}
            >
              Aujourd’hui
            </button>
            <button
              onClick={() => setWorkspace('rdv')}
              aria-pressed={workspace === 'rdv'}
              className={\`min-h-11 rounded-lg px-4 py-2.5 font-georgia text-sm transition-colors \${workspace === 'rdv' ? 'bg-deep text-gold' : 'text-mist hover:text-deep'}\`}
            >
              Rendez-vous & réglages
            </button>`,
  'onglets',
)

once(
  `            <PilotageDashboard session={session} />
            <DefiStats session={session} />`,
  `            <div data-secretariat-mount="v1">
              <SecretariatToday
                session={session}
                practitionerId={(practitioners.find(p => p.slug === 'sebastien-seguin') || activePractitioner || practitioners[0])?.id}
                ownerFirstName={String((practitioners.find(p => p.slug === 'sebastien-seguin') || activePractitioner || practitioners[0])?.name || '').split(' ')[0]}
                onGo={(target, detail) => {
                  // Chaque bouton mène à l'écran existant qui fait l'action.
                  const owner = practitioners.find(p => p.slug === 'sebastien-seguin') || activePractitioner || practitioners[0]
                  if (owner) setActiveSlug(owner.slug)
                  setWorkspace('rdv')
                  setActivePanel(target === 'email' ? 'email' : 'rdv')
                  window.setTimeout(() => {
                    if (target === 'encaisser' && detail?.bookingId) {
                      window.dispatchEvent(new CustomEvent('mediumia:manual-payment', { detail: { bookingId: detail.bookingId } }))
                      // Encaissement terminé ou annulé : retour à « Aujourd'hui ».
                      window.addEventListener('mediumia:payment-closed', event => {
                        if (event.detail?.stay) return
                        setWorkspace('pilotage')
                        window.scrollTo({ top: 0 })
                      }, { once: true })
                    }
                    // La bonne demande (ou la bonne rubrique) s'ouvre et s'affiche.
                    if (target === 'demandes' && detail) { window.dispatchEvent(new CustomEvent('mediumia:open-request', { detail })); return }
                    // Un virement se confirme dans Règlements : la rubrique s'ouvre toute seule.
                    if (target === 'virements') { const el = document.getElementById('secretariat-virements'); if (el) { el.open = true; el.scrollIntoView({ behavior: 'smooth', block: 'start' }); return } }
                    if (target === 'proposer') window.dispatchEvent(new CustomEvent('mediumia:slot-offer'))
                    const anchor = { demandes: 'secretariat-demandes', encaisser: 'mediumia-accounting' }[target]
                    const element = anchor && document.getElementById(anchor)
                    if (element) element.scrollIntoView({ behavior: 'smooth', block: 'start' })
                    else window.scrollTo({ top: 0, behavior: 'smooth' })
                  }, 400)
                }}
              />
              <div className="mt-8"><NewsletterPanel session={session} /></div>
              <details className="mt-5 rounded-2xl border border-gold/25 bg-white/80 px-4 py-2 sm:px-5">
                <summary className="gestion-fold flex min-h-11 cursor-pointer items-center justify-between gap-3 font-georgia text-xl font-medium text-deep">Statistiques détaillées du site</summary>
                <div className="mt-4 space-y-6">
                  <PilotageDashboard session={session} />
                  <DefiStats session={session} />
                </div>
              </details>
            </div>`,
  'contenu du pilotage',
)

once(
  `          <PilotageDashboard demoMode />`,
  `          <SecretariatToday demoData={makeSecretariatDemo()} ownerFirstName="Sébastien" />
          <div className="mt-8"><CampaignsPanel demoMode /></div>
          <div className="mt-8"><NewsletterPanel demoMode /></div>
          <details className="mt-5 rounded-2xl border border-gold/25 bg-white/80 px-4 py-2 sm:px-5">
            <summary className="gestion-fold flex min-h-11 cursor-pointer items-center justify-between gap-3 font-georgia text-xl font-medium text-deep">Statistiques détaillées du site</summary>
            <div className="mt-4"><PilotageDashboard demoMode /></div>
          </details>`,
  'aperçu de démonstration',
)

await writeFile(path, source)
console.log('MediumIA secrétariat : page « Aujourd’hui » appliquée')
