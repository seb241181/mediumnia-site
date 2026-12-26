import { readFile, writeFile } from 'node:fs/promises'

// Run AFTER the existing pilotage / funnel transformations. Do not remove their anchors.
const uiPath = new URL('../src/components/rdv/PilotageDashboard.jsx', import.meta.url)
const apiPath = new URL('../api/rdv-admin.js', import.meta.url)
function once(source, before, after, label) {
  if (source.split(before).length !== 2) throw new Error('Pilotage essentiel: ancre absente ou ambiguë : ' + label)
  return source.replace(before, after)
}

let ui = await readFile(uiPath, 'utf8')
let api = await readFile(apiPath, 'utf8')

const compact = `
      <section data-pilotage-essential="v1" className="space-y-4 rounded-2xl border border-gold/20 bg-white/65 p-5 md:p-6">
        <h3 className="font-georgia text-xl font-medium text-deep">L’essentiel</h3>
        <p className="font-georgia text-xs text-mist">Sur les {data?.days || days} derniers jours · événements mesurés, pas des personnes uniques.</p>
        <div className="grid gap-3 grid-cols-2 lg:grid-cols-4">
          <MetricCard eyebrow="Visites accueil" value={homeViews} />
          <MetricCard eyebrow="RDV réservés" value={rdvCompleted} />
          <MetricCard eyebrow="Quiz terminés" value={totals.quiz_completed} />
          <MetricCard eyebrow="Visites formation" value={totals.formation_view} />
        </div>
        <div className="rounded-xl border border-gold/20 p-4">
          <h4 className="font-georgia text-base font-semibold text-deep">Réservations en ligne</h4>
          <div className="mt-4 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
            <FunnelRow label="Visites RDV" value={rdvViews} reference={rdvViews} />
            <FunnelRow label="Créneaux choisis" value={funnelSlot} reference={rdvViews} />
            <FunnelRow label="Commandes PayPal" value={funnelArrhesOrders + funnelFullOrders} reference={rdvViews} />
            <FunnelRow label="RDV confirmés" value={funnelConfirmed} reference={rdvViews} />
          </div>
          <p className="mt-3 font-georgia text-xs text-mist">Une commande PayPal n’est pas un encaissement. Les étapes sont agrégées.</p>
        </div>
        <div className="rounded-xl border border-gold/20 p-4">
          <h4 className="font-georgia text-base font-semibold text-deep">Points de vigilance</h4>
          <details className="mt-3 rounded-lg bg-cream/60 p-3">
            <summary className="cursor-pointer font-georgia text-sm font-semibold text-deep">
              {Number(totals.rdv_funnel_paypal_error || 0)} erreur(s) signalée(s) sur le navigateur — voir le détail
            </summary>
            <div className="mt-3 space-y-3 font-georgia text-xs text-mist">
              <p>Ce compteur ne prouve pas un débit refusé. Les dates du compteur et le journal technique ci-dessous sont indépendants : aucune correspondance individuelle n’est affirmée.</p>
              {data?.preview ? <p>Démonstration : aucun journal réel consulté.</p> : !data?.checkout_diagnostics ? <p>Détail technique indisponible.</p> : <>
                <p className="font-semibold text-deep">Erreurs navigateur par jour (UTC)</p>
                {data.checkout_diagnostics.browser_days.length ? <ul className="space-y-1">
                  {data.checkout_diagnostics.browser_days.map(row => <li key={row.date}>{row.date} · {row.count} erreur(s)</li>)}
                </ul> : <p>Aucune erreur navigateur comptée sur la période.</p>}
                <p className="font-semibold text-deep">Journal technique (heures de Paris)</p>
                {!data.checkout_diagnostics.available ? <p>Journal momentanément indisponible.</p> : <>
                  {data.checkout_diagnostics.events.length ? <ul className="divide-y divide-gold/15">
                    {data.checkout_diagnostics.events.map((row, i) => <li key={i} className="py-2">
                      <span className="font-semibold text-deep">{row.label}</span>
                      <span className="block">{new Date(row.at).toLocaleString('fr-FR', { timeZone: 'Europe/Paris' })}</span>
                    </li>)}
                  </ul> : <p>Aucun incident technique journalisé sur la période.</p>}
                  {data.checkout_diagnostics.truncated && <p>Les 200 incidents les plus récents sont affichés.</p>}
                </>}
              </>}
            </div>
          </details>
          <p className="mt-3 font-georgia text-sm text-mist">{Number(totals.rdv_funnel_paypal_cancel || 0)} annulation(s) dans PayPal (clic Annuler, pas un remboursement).</p>
        </div>
      </section>

      <OracleSalesFunnel totals={totals} />
      <GiftSalesFunnel totals={totals} />

      <details className="rounded-2xl border border-gold/20 bg-white/65 p-4">
        <summary className="cursor-pointer font-georgia text-sm font-semibold text-deep">Inscriptions et ventes · détails</summary>
        <div className="mt-4"><CommercialPilotage session={session} demoMode={demoMode || Boolean(data?.preview)} /></div>
      </details>
      <details className="rounded-2xl border border-gold/20 bg-white/65 p-4">
        <summary className="cursor-pointer font-georgia text-sm font-semibold text-deep">Demandes d’avis · détails</summary>
        <div className="mt-4"><ReviewRequestPilotage session={session} demoMode={demoMode || Boolean(data?.preview)} /></div>
      </details>
      <details className="rounded-2xl border border-gold/20 bg-white/65 p-4">
        <summary className="cursor-pointer font-georgia text-sm font-semibold text-deep">Statistiques détaillées · parcours, conférences, origines et graphiques</summary>
        <div className="mt-4 space-y-6">
`
if (!ui.includes('data-pilotage-essential="v1"')) {
  ui = once(ui, 'const [days, setDays] = useState(30)', 'const [days, setDays] = useState(7)', 'période initiale')
  ui = once(ui, 'demoMode ? makePreviewData(30) : null', 'demoMode ? makePreviewData(7) : null', 'période démo')
  ui = once(ui, '      <CommercialPilotage session={session} demoMode={demoMode || Boolean(data?.preview)} />\n      <ReviewRequestPilotage session={session} demoMode={demoMode || Boolean(data?.preview)} />\n', '', 'cartes déplacées')
  ui = once(ui, '      {conferenceCard}\n\n      <section', compact + '      {conferenceCard}\n\n      <section', 'vue essentielle')
  ui = once(ui, '      <ProMembersAdmin session={session} demoMode={demoMode} />', '        </div>\n      </details>\n      <details className="rounded-2xl border border-gold/20 bg-white/65 p-4">\n        <summary className="cursor-pointer font-georgia text-sm font-semibold text-deep">Administration du réseau</summary>\n        <div className="mt-4"><ProMembersAdmin session={session} demoMode={demoMode} /></div>\n      </details>', 'fermeture détails')
}

const diagnostics = `
  // Diagnostic lecture seule, dans le handler analytics après contrôle propriétaire.
  // Les deux sources ne sont jamais rapprochées au niveau d’un visiteur.
  const browserDays = new Map()
  for (const row of rows || []) {
    if (row.event_name === 'rdv_funnel_paypal_error') {
      browserDays.set(row.event_date, (browserDays.get(row.event_date) || 0) + Number(row.event_count || 0))
    }
  }
  const checkout_diagnostics = {
    browser_days: Array.from(browserDays, ([date, count]) => ({ date, count })).sort((a, b) => b.date.localeCompare(a.date)),
    available: false, events: [], truncated: false,
  }
  try {
    const { data: checkoutRows, error: checkoutError } = await supabase
      .from('rdv_checkout_events')
      .select('created_at,error_code')
      .gte('created_at', start.toISOString())
      .lt('created_at', new Date(start.getTime() + days * 86400000).toISOString())
      .not('error_code', 'in', '(paypal_cancelled,paypal_restart)')
      .order('created_at', { ascending: false })
      .limit(201)
    if (!checkoutError) {
      const labels = {
        paypal_instrument_declined: 'Moyen de paiement refusé',
        slot_held: 'Créneau temporairement réservé',
        slot_unavailable: 'Créneau indisponible',
        daily_limit_reached: 'Limite quotidienne de RDV atteinte',
        paypal_sdk_load_failed: 'Chargement PayPal impossible',
        paypal_render_failed: 'Affichage PayPal impossible',
        paypal_onerror: 'Erreur PayPal signalée par le navigateur',
        capture_network_error: 'Connexion interrompue au règlement',
        create_network_error: 'Connexion interrompue à la création de commande',
        rate_limit_exceeded: 'Trop de tentatives rapprochées',
      }
      checkout_diagnostics.available = true
      checkout_diagnostics.truncated = (checkoutRows || []).length > 200
      checkout_diagnostics.events = (checkoutRows || []).slice(0, 200).map(row => ({
        at: row.created_at,
        label: Object.hasOwn(labels, row.error_code) ? labels[row.error_code] : 'Incident technique non classé',
      }))
    }
  } catch {
    // Une lecture du journal en échec ne doit pas rendre le pilotage indisponible.
  }

`
if (!api.includes('const checkout_diagnostics = {')) {
  const marker = '  return res.status(200).json({ preview: false, days, totals,'
  api = once(api, marker, diagnostics + '  return res.status(200).json({ preview: false, days, totals, checkout_diagnostics,', 'réponse analytics')
}
await writeFile(uiPath, ui)
await writeFile(apiPath, api)
console.log('MediumIA pilotage : vue essentielle et diagnostic en lecture seule')
