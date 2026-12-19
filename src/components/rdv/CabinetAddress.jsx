import { CABINET_ADDRESS, CABINET_DIRECTIONS_URL, CABINET_PRACTITIONER_SLUG, isCabinetAppointment } from '../../lib/cabinetAddress.js'

// Encadré nuit / or — adresse du cabinet MediumIA. À utiliser uniquement
// pour les consultations en présence chez Sébastien (rendu via le helper
// `isCabinetAppointment`). N'apparaît jamais en visio, ni pour un autre
// praticien, ni dans les mentions légales.
export default function CabinetAddress({ compact = false, className = '' }) {
  return (
    <section
      aria-labelledby="cabinet-address-heading"
      className={`rounded-xl border border-gold/40 bg-cream/80 p-4 font-georgia text-deep shadow-sm ${compact ? '' : 'sm:p-5'} ${className}`}
    >
      <p id="cabinet-address-heading" className="font-georgia text-[11px] tracking-[0.18em] uppercase text-gold">
        Adresse du cabinet MediumIA
      </p>
      <p className="mt-1.5 font-georgia text-base font-semibold text-deep">{CABINET_ADDRESS.line1}</p>
      <p className="font-georgia text-base font-semibold text-deep">{CABINET_ADDRESS.city}</p>
      <p className="mt-2 font-georgia text-sm leading-relaxed text-mist">{CABINET_ADDRESS.hint}</p>
      <p className="mt-3">
        <a
          href={CABINET_DIRECTIONS_URL}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex min-h-11 items-center justify-center rounded-lg bg-deep px-4 py-2 font-georgia text-sm font-semibold text-gold transition-colors hover:bg-deep/90 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-gold"
        >
          Obtenir l&rsquo;itinéraire
        </a>
      </p>
    </section>
  )
}

// Variante conditionnelle — n'affiche rien hors du cabinet. Utile dans le
// parcours de réservation et les rendez-vous à venir.
export function CabinetAddressIfPresent({ practitionerSlug, modality, className = '' }) {
  if (!isCabinetAppointment({ practitionerSlug, modality })) return null
  return <CabinetAddress className={className} />
}

export { CABINET_PRACTITIONER_SLUG, isCabinetAppointment }
