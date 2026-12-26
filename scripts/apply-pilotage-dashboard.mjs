import { readFile, writeFile } from 'node:fs/promises'

const adminPath = new URL('../api/rdv-admin.js', import.meta.url)
const dashboardPath = new URL('../src/components/rdv/RdvDashboard.jsx', import.meta.url)

function replaceRequired(source, before, after, label) {
  if (source.includes(after)) return source
  if (!source.includes(before)) throw new Error(`MediumIA pilotage patch drift: ${label}`)
  return source.replace(before, after)
}

let admin = await readFile(adminPath, 'utf8')

const analyticsHandler = `// ── action=analytics ──────────────────────────────────────────────────────────

const PLATFORM_ADMIN_PRACTITIONER_SLUGS = ['sebastien-seguin']

function previewAnalytics(days) {
  const factor = days === 7 ? 0.28 : days === 90 ? 2.7 : 1
  const round = value => Math.max(0, Math.round(value * factor))
  const totals = {
    home_view: round(428),
    home_door_click: round(173),
    oracle_box_home_click: round(21),
    oracle_box_shop_click: round(9),
    oracle_box_draw_click: round(12),
    oracle_page_view: round(88),
    oracle_order_started: round(17),
    oracle_paypal_opened: round(11),
    oracle_paypal_cancelled: round(3),
    oracle_payment_refused: round(1),
    oracle_order_error: round(1),
    oracle_box_sold: round(6),
    gift_home_click: round(14),
    gift_shop_click: round(6),
    gift_page_view: round(52),
    gift_order_started: round(13),
    gift_paypal_opened: round(7),
    gift_paypal_cancelled: round(2),
    gift_order_error: round(1),
    gift_cards_sold: round(4),
    ecosystem_door_click: round(61),
    chronosphere_example_view: round(96),
    chronosphere_example_cta: round(41),
    chronosphere_payment_opened: round(24),
    question_view: round(36),
    question_payment_started: round(8),
    question_purchase_completed: round(3),
    rdv_view: round(96),
    rdv_booking_started: round(42),
    rdv_booking_completed: round(24),
    rdv_request_sent: round(4),
  }
  const home_doors = {
    oracle: round(58),
    chronosphere: round(67),
    reseau: round(24),
    formation: round(24),
  }
  const rdv_sources = {
    'home-hero': { views: round(28), started: round(14), completed: round(8), requests: round(1) },
    'home-consultations': { views: round(24), started: round(13), completed: round(8), requests: round(1) },
    'google-business': { views: round(17), started: round(7), completed: round(4), requests: 0 },
    solocal: { views: round(11), started: round(5), completed: round(2), requests: 0 },
    direct: { views: round(16), started: round(3), completed: round(2), requests: round(2) },
  }
  const daily = []
  const today = new Date()
  for (let offset = days - 1; offset >= 0; offset -= 1) {
    const date = new Date(today)
    date.setUTCDate(date.getUTCDate() - offset)
    const wave = 9 + ((offset * 7 + days) % 11)
    daily.push({ date: date.toISOString().slice(0, 10), total: wave })
  }
  return { preview: true, days, totals, home_doors, rdv_sources, daily }
}

async function handleAnalytics(req, res, supabase, userId) {
  if (req.method !== 'GET') return res.status(405).json({ error: 'Method not allowed' })

  const requestedDays = Number(req.query.days || 30)
  const days = [7, 30, 90].includes(requestedDays) ? requestedDays : 30

  // Preview shows a clearly labelled demo so the private interface can be reviewed
  // without reading or polluting production analytics.
  if (process.env.VERCEL_ENV && process.env.VERCEL_ENV !== 'production') {
    return res.status(200).json(previewAnalytics(days))
  }

  const { data: ownedAdmins, error: adminError } = await supabase
    .from('booking_practitioners')
    .select('id, slug')
    .eq('owner_id', userId)
    .in('slug', PLATFORM_ADMIN_PRACTITIONER_SLUGS)
    .limit(1)

  if (adminError) return res.status(500).json({ error: 'pilotage_access_error' })
  if (!ownedAdmins?.length) return res.status(403).json({ error: 'pilotage_forbidden' })

  const start = new Date()
  start.setUTCHours(0, 0, 0, 0)
  start.setUTCDate(start.getUTCDate() - (days - 1))
  const startDate = start.toISOString().slice(0, 10)

  const { data: rows, error } = await supabase
    .from('mediumia_event_daily_counts')
    .select('event_date, event_name, source, event_count')
    .gte('event_date', startDate)
    .order('event_date')

  if (error) return res.status(500).json({ error: 'pilotage_data_error', code: error.code })

  const totals = {}
  const home_doors = { oracle: 0, chronosphere: 0, reseau: 0, formation: 0 }
  const rdv_sources = {}
  const dailyMap = new Map()

  for (const row of rows || []) {
    const count = Number(row.event_count || 0)
    totals[row.event_name] = (totals[row.event_name] || 0) + count
    if (row.event_name === 'home_door_click' && row.source?.startsWith('home:')) {
      const target = row.source.slice(5)
      if (target in home_doors) home_doors[target] += count
    }
    if (row.source?.startsWith('rdv:') && ['rdv_view', 'rdv_booking_started', 'rdv_booking_completed', 'rdv_request_sent'].includes(row.event_name)) {
      const source = row.source.slice(4)
      const bucket = rdv_sources[source] || { views: 0, started: 0, completed: 0, requests: 0 }
      if (row.event_name === 'rdv_view') bucket.views += count
      else if (row.event_name === 'rdv_booking_started') bucket.started += count
      else if (row.event_name === 'rdv_booking_completed') bucket.completed += count
      else if (row.event_name === 'rdv_request_sent') bucket.requests += count
      rdv_sources[source] = bucket
    }
    dailyMap.set(row.event_date, (dailyMap.get(row.event_date) || 0) + count)
  }

  const daily = []
  for (let offset = 0; offset < days; offset += 1) {
    const date = new Date(start)
    date.setUTCDate(start.getUTCDate() + offset)
    const key = date.toISOString().slice(0, 10)
    daily.push({ date: key, total: dailyMap.get(key) || 0 })
  }
  totals.oracle_box_sold = await countOracleBoxesSold(supabase, start.toISOString())
  totals.gift_cards_sold = await countGiftCardsSold(supabase, start.toISOString())

  return res.status(200).json({ preview: false, days, totals, home_doors, rdv_sources, daily })
}

`

admin = replaceRequired(
  admin,
  `// ── Router principal ──────────────────────────────────────────────────────────`,
  `${analyticsHandler}// ── Router principal ──────────────────────────────────────────────────────────`,
  'analytics handler',
)

admin = replaceRequired(
  admin,
  `    case 'bookings':     return handleBookings(req, res, supabase, userId)`,
  `    case 'bookings':     return handleBookings(req, res, supabase, userId)\n    case 'analytics':    return handleAnalytics(req, res, supabase, userId)`,
  'analytics route',
)

const salesImport = "import { countOracleBoxesSold } from '../lib/oracleSalesCount.js'\n"
if (!admin.includes(salesImport)) admin = salesImport + admin
const giftImport = "import { countGiftCardsSold } from '../lib/giftSalesCount.js'\n"
if (!admin.includes(giftImport)) admin = giftImport + admin

await writeFile(adminPath, admin)

let dashboard = await readFile(dashboardPath, 'utf8')

dashboard = replaceRequired(
  dashboard,
  `import { useAuth } from '../../lib/useAuth'`,
  `import { useAuth } from '../../lib/useAuth'\nimport PilotageDashboard from './PilotageDashboard'\nimport DefiStats from './DefiStats'`,
  'pilotage import',
)

dashboard = replaceRequired(
  dashboard,
  `  const [activeSlug, setActiveSlug] = useState(null)`,
  `  const [activeSlug, setActiveSlug] = useState(null)\n  const [workspace, setWorkspace] = useState('rdv')`,
  'workspace state',
)

dashboard = replaceRequired(
  dashboard,
  `  // ── Auth loading ──────────────────────────────────────────────────────────`,
  `  const isPreviewPilotageDemo = new URLSearchParams(window.location.search).get('pilotage_demo') === '1'\n    && window.location.hostname.endsWith('.vercel.app')\n\n  if (isPreviewPilotageDemo) {\n    return (\n      <div className="min-h-screen bg-cream text-deep">\n        <header className="sticky top-0 z-40 border-b border-gold/20 bg-cream/95 backdrop-blur-sm">\n          <div className="mx-auto flex max-w-5xl items-center justify-between gap-4 px-6 py-4">\n            <span className="font-georgia text-sm font-semibold text-deep">MediumIA · Pilotage</span>\n            <button onClick={onBack} className="font-georgia text-xs text-mist hover:text-deep">← Retour au site</button>\n          </div>\n        </header>\n        <main className="mx-auto max-w-5xl px-6 pb-24 pt-10">\n          <div className="mb-8">\n            <p className="mb-2 font-georgia text-[11px] uppercase tracking-[0.24em] text-gold">APERÇU PRIVÉ</p>\n            <h1 className="font-georgia text-3xl font-medium leading-tight md:text-4xl">Pilotage MediumIA</h1>\n            <p className="mt-2 font-georgia text-mist">Démonstration visuelle sans connexion · aucune donnée réelle.</p>\n          </div>\n          <PilotageDashboard demoMode />\n        </main>\n      </div>\n    )\n  }\n\n  // ── Auth loading ──────────────────────────────────────────────────────────`,
  'preview demo gate',
)

dashboard = replaceRequired(
  dashboard,
  `  const activePractitioner = practitioners.find(p => p.slug === activeSlug)`,
  `  const activePractitioner = practitioners.find(p => p.slug === activeSlug)\n  const canSeePilotage = practitioners.some(p => p.slug === 'sebastien-seguin') || window.location.hostname.endsWith('.vercel.app')`,
  'pilotage access visibility',
)

const headingEnd = `        <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
          <p className="font-georgia text-gold tracking-[0.24em] text-[11px] uppercase mb-2">ESPACE PRO</p>
          <h1 className="font-georgia font-medium text-3xl md:text-4xl leading-tight mb-2">MediumIA Rendez-vous</h1>
          <p className="font-georgia text-mist">Votre pratique. Votre agenda. Vos rendez-vous réunis.</p>
          </div>
          <button type="button" onClick={onOpenLumia} className="min-h-10 rounded border border-gold/40 bg-deep px-4 py-2 font-georgia text-sm font-semibold text-gold">
            Parler à Lumia
          </button>
        </div>

        {/* Loading */}`

const headingWithTabs = `        <div className="mb-8 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
          <p className="font-georgia text-gold tracking-[0.24em] text-[11px] uppercase mb-2">ESPACE PRO</p>
          <h1 className="font-georgia font-medium text-3xl md:text-4xl leading-tight mb-2">{workspace === 'pilotage' ? 'Pilotage MediumIA' : 'MediumIA Rendez-vous'}</h1>
          <p className="font-georgia text-mist">{workspace === 'pilotage' ? 'Comprendre les parcours pour décider quoi améliorer.' : 'Votre pratique. Votre agenda. Vos rendez-vous réunis.'}</p>
          </div>
          {workspace !== 'pilotage' && (
            <button type="button" onClick={onOpenLumia} className="min-h-10 rounded border border-gold/40 bg-deep px-4 py-2 font-georgia text-sm font-semibold text-gold">
              Parler à Lumia
            </button>
          )}
        </div>

        {canSeePilotage && (
          <div className="mb-8 inline-flex rounded-xl border border-gold/25 bg-white/55 p-1">
            <button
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
            </button>
          </div>
        )}

        {workspace === 'pilotage' && canSeePilotage ? (
          <>
            <PilotageDashboard session={session} />
            <DefiStats session={session} />
          </>
        ) : (
          <>
        {/* Loading */}`

dashboard = replaceRequired(dashboard, headingEnd, headingWithTabs, 'pilotage tabs')

dashboard = replaceRequired(
  dashboard,
  `          </>\n        )}\n      </main>`,
  `          </>\n        )}\n          </>\n        )}\n      </main>`,
  'pilotage workspace close',
)

await writeFile(dashboardPath, dashboard)

console.log('MediumIA pilotage: private analytics dashboard applied')
