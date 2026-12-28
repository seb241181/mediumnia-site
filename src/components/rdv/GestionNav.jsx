import { GESTION_SCREENS, SECRETARIAT_WINDOWS } from '../../lib/secretariatWindows.js'

// Menu unique des écrans de gestion. Les quatre fenêtres de travail ont leur
// adresse (/rdv#planning…) : elles peuvent s'ouvrir sur un second écran.

export default function GestionNav({ value, onChange, counts = {}, hidden = [] }) {
  const items = GESTION_SCREENS.filter(item => !hidden.includes(item.id))
  return (
    <nav aria-label="Écrans de gestion" className="mb-6">
      <div className="grid grid-cols-4 gap-1.5 max-[350px]:grid-cols-3 sm:flex sm:flex-wrap sm:gap-2">
        {items.map(item => {
          const active = value === item.id
          const count = Number(counts[item.id]) || 0
          return (
            <button key={item.id} type="button" aria-current={active ? 'page' : undefined} onClick={() => onChange(item.id)}
              className={`relative min-h-11 rounded-lg border px-1 py-2 text-center font-georgia text-sm transition-colors focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold sm:px-4 ${active ? 'border-deep bg-deep font-semibold text-gold' : 'border-gold/30 bg-white text-deep hover:bg-cream'}`}>
              {item.label}
              {count > 0 && (
                <span aria-label={`${count} à traiter`}
                  className="absolute -right-1 -top-1.5 inline-flex h-5 min-w-5 items-center justify-center rounded-full bg-red-600 px-1 text-xs font-bold leading-none text-white">
                  {count > 99 ? '99+' : count}
                </span>
              )}
            </button>
          )
        })}
      </div>
      {SECRETARIAT_WINDOWS.includes(value) && (
        <p className="mt-2 hidden text-right sm:block">
          <a href={`/rdv#${value}`} target="_blank" rel="noopener" className="font-georgia text-sm text-mist underline decoration-gold/50 underline-offset-4 hover:text-deep">Ouvrir dans une autre fenêtre</a>
        </p>
      )}
    </nav>
  )
}
