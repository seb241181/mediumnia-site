// Lecture ChronoSphère complète : page MAX et espace client.
export default function FullReading({ reading }) {
  if (!reading?.sections?.length) return null
  return (
    <div className="mt-6 space-y-4">
      {reading.direction?.label && (
        <div className="rounded-2xl border border-gold/40 bg-white/80 p-4 md:p-5">
          <p className="font-georgia text-[10px] uppercase tracking-[0.16em] text-gold">La tendance du tirage</p>
          <p className="mt-2 font-georgia text-lg font-medium text-deep">{reading.direction.label}</p>
          {reading.direction.content && <p className="mt-2 whitespace-pre-line font-georgia text-sm leading-relaxed text-deep/80 md:text-base">{reading.direction.content}</p>}
        </div>
      )}
      {reading.closure && (
        <div className="rounded-2xl border border-gold/25 bg-white/80 p-4 md:p-5">
          <p className="font-georgia text-[10px] uppercase tracking-[0.16em] text-gold">Ce qui doit se terminer avant la suite</p>
          <dl className="mt-2 grid gap-2 font-georgia text-sm leading-relaxed text-deep/80 md:text-base">
            {reading.closure.stillOpen && <div><dt className="font-medium text-deep">Ce qui reste ouvert</dt><dd>{reading.closure.stillOpen}</dd></div>}
            {reading.closure.mainLock && <div><dt className="font-medium text-deep">Le verrou principal</dt><dd>{reading.closure.mainLock}</dd></div>}
            {reading.closure.opensAfterClosure && <div><dt className="font-medium text-deep">Ce que la clôture peut ouvrir</dt><dd>{reading.closure.opensAfterClosure}</dd></div>}
          </dl>
        </div>
      )}
      {reading.sections.map((section) => (
        <article key={section.id} className="rounded-2xl border border-gold/25 bg-white/80 p-4 md:p-6">
          <p className="font-georgia text-[10px] uppercase tracking-[0.16em] text-gold">{section.number} / {reading.sections.length}</p>
          <h3 className="mt-1 font-georgia text-xl font-medium leading-snug text-deep md:text-2xl">{section.title}</h3>
          <p className="mt-3 whitespace-pre-line break-words font-georgia text-[15px] leading-relaxed text-deep/85 md:text-base">{section.content}</p>
          {section.id === 'birth_sky_context' && reading.whyNow?.length > 0 && (
            <div className="mt-4 rounded-xl bg-gold/[.08] p-4">
              <p className="font-georgia text-[10px] uppercase tracking-[0.16em] text-gold">Pourquoi maintenant ?</p>
              <ul className="mt-2 grid gap-3">
                {reading.whyNow.map((item) => (
                  <li key={item.calculated} className="font-georgia text-sm leading-relaxed text-deep/80">
                    <span className="block font-medium text-deep">{item.calculated}</span>
                    {item.interpretation}
                  </li>
                ))}
              </ul>
            </div>
          )}
        </article>
      ))}
      {reading.realignmentAct && (
        <div className="rounded-2xl border border-gold/30 bloc-clair p-4 md:p-6">
          <p className="font-georgia text-[10px] uppercase tracking-[0.16em] text-gold">Acte de réalignement</p>
          {reading.realignmentAct.gesture && <p className="mt-2 whitespace-pre-line font-georgia text-sm leading-relaxed text-cream/85 md:text-base">{reading.realignmentAct.gesture}</p>}
          {reading.realignmentAct.decree && <p className="mt-3 whitespace-pre-line font-georgia text-base italic leading-relaxed text-gold md:text-lg">{reading.realignmentAct.decree}</p>}
        </div>
      )}
    </div>
  )
}
