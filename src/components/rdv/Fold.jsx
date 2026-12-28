import { useEffect, useState } from 'react'
import { card, foldTitle, heading } from './gestionUi.js'

// Rubrique dépliante des écrans de gestion : titre, nombre, contenu.
// `open` l'ouvre d'office (un problème à voir) ; ensuite, la personne décide.
export default function Fold({ title, count, open: needsAttention = false, id, children }) {
  const [open, setOpen] = useState(needsAttention)
  useEffect(() => { if (needsAttention) setOpen(true) }, [needsAttention])
  return (
    <details id={id} open={open} onToggle={event => setOpen(event.currentTarget.open)} className={`scroll-mt-24 ${card} !py-2`}>
      <summary className={foldTitle}>
        <h3 className={`min-w-0 ${heading}`}>{title}{count !== undefined && count !== null && <span className="font-normal text-mist"> ({count})</span>}</h3>
      </summary>
      <div className="space-y-3 pb-3 pt-1">{children}</div>
    </details>
  )
}
