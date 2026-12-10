// Fenêtres de la rubrique « Rendez-vous » du secrétariat. Chaque fenêtre a son
// adresse (/rdv#planning…) : elle peut s'ouvrir seule dans un autre onglet ou
// une autre fenêtre du navigateur, par exemple sur un second écran.

import { SECRETARIAT_WINDOWS } from '../../lib/secretariatWindows.js'

export default function SecretariatWindowTabs({ value, onChange, pendingCount = 0 }) {
  function choose(id) {
    onChange(id)
    // Garde l'adresse à jour (sans recharger) pour pouvoir la copier ou l'ouvrir ailleurs.
    if (window.location.hash !== '#encaisser') {
      try { window.history.replaceState(null, '', `${window.location.pathname}${window.location.search}#${id}`) } catch { /* adresse inchangée */ }
    }
  }
  return (
    <nav aria-label="Fenêtres du secrétariat" className="rounded-2xl border border-gold/25 bg-white/70 p-2">
      <div className="grid grid-cols-2 gap-2 lg:grid-cols-4">
        {SECRETARIAT_WINDOWS.map(item => {
          const active = value === item.id
          return (
            <div key={item.id} className={`flex min-w-0 flex-col rounded-xl border ${active ? 'border-deep bg-deep text-cream' : 'border-gold/25 bg-white text-deep'}`}>
              <button type="button" aria-pressed={active} onClick={() => choose(item.id)}
                className="min-h-14 w-full rounded-xl px-3 py-2.5 text-left font-georgia focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold">
                <span className="flex items-center justify-between gap-2">
                  <span className={`text-base font-semibold ${active ? 'text-gold' : 'text-deep'}`}>{item.title}</span>
                  {item.id === 'demandes' && pendingCount > 0 && (
                    <span aria-label={`${pendingCount} demande${pendingCount > 1 ? 's' : ''} en attente`}
                      className="inline-flex h-6 min-w-6 shrink-0 items-center justify-center rounded-full bg-red-600 px-1.5 text-xs font-bold text-white">
                      {pendingCount > 99 ? '99+' : pendingCount}
                    </span>
                  )}
                </span>
                <span className={`mt-0.5 hidden text-xs sm:block ${active ? 'text-cream/75' : 'text-mist'}`}>{item.detail}</span>
              </button>
              <a href={`/rdv#${item.id}`} target="_blank" rel="noopener"
                className={`px-3 pb-2 font-georgia text-xs underline underline-offset-2 ${active ? 'text-cream/80' : 'text-mist hover:text-deep'}`}>
                Ouvrir dans une autre fenêtre
              </a>
            </div>
          )
        })}
      </div>
    </nav>
  )
}
