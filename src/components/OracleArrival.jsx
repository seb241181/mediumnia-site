import { useEffect } from 'react'
import { trackMediumiaMetric } from '../lib/mediumiaMetrics.js'
import { isPaypalReturn, keepAnchorInView } from '../lib/oracleOffer.js'

/** Arrivée sur la page Oracle : une visite comptée, et l'ancre demandée à l'écran. */
export default function OracleArrival() {
  useEffect(() => {
    if (!isPaypalReturn(window.location.search)) trackMediumiaMetric('oracle_page_view', 'oracle')
    return keepAnchorInView()
  }, [])
  return null
}
