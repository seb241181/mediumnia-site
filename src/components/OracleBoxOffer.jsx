import { trackMediumiaMetric } from '../lib/mediumiaMetrics.js'
import { ORACLE_TOTAL_LABEL } from '../lib/oracleOffer.js'

/** À la fin du tirage offert : le coffret dont viennent les trois cartes. */
export default function OracleBoxOffer() {
  return (
    <aside aria-labelledby="oracle-box-offer-title" className="mt-9 flex flex-col items-center gap-5 rounded-2xl border-2 border-gold/60 bg-white p-5 text-center sm:flex-row sm:text-left">
      <img src="/images/oracle/cover.jpg" alt="" loading="lazy" decoding="async" className="w-32 shrink-0 rounded-xl border border-gold/50" />
      <div className="flex-1 font-georgia">
        <h3 id="oracle-box-offer-title" className="text-xl font-medium leading-snug text-deep">Vos trois cartes viennent de ce coffret</h3>
        <p className="mt-2 text-sm leading-relaxed text-mist">Les 45 cartes chez vous, et Lumïa pour accompagner vos tirages.</p>
        <p className="mt-2 text-sm text-deep"><strong className="text-lg">{ORACLE_TOTAL_LABEL}</strong> livraison comprise</p>
        <a
          href="#oracle-commande"
          onClick={() => trackMediumiaMetric('oracle_box_draw_click', 'oracle')}
          className="mt-3 inline-flex min-h-12 w-full items-center justify-center rounded-lg bg-gold px-6 text-sm font-bold text-deep sm:w-auto"
        >
          Voir le coffret →
        </a>
      </div>
    </aside>
  )
}
