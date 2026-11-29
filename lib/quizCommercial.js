import { QUIZ_CAMPAIGNS, QUIZ_EVENTS } from '../src/lib/quizCampaign.js'
import { readCommercialDetails } from './quizCommercialDetails.js'
const SOURCES = ['quiz', ...QUIZ_CAMPAIGNS.map(c => 'quiz:' + c)]
export function quizPeriod(period, now = new Date()) {
  const end = new Date(now); end.setUTCHours(0,0,0,0)
  const start = new Date(end)
  if (period === 'yesterday') { start.setUTCDate(start.getUTCDate()-1); end.setUTCDate(end.getUTCDate()-1) }
  else if (period === '7') start.setUTCDate(start.getUTCDate()-6)
  else if (period === '30') start.setUTCDate(start.getUTCDate()-29)
  else if (period === 'month') start.setUTCDate(1)
  else if (period !== 'today') return null
  return { start: start.toISOString().slice(0,10), end: end.toISOString().slice(0,10) }
}
export function summarizeQuiz(rows) {
  const empty = () => Object.fromEntries(QUIZ_EVENTS.map(e => [e,0]))
  const totals = empty()
  const sources = Object.fromEntries(SOURCES.map(s => [s,empty()]))
  for (const row of rows) {
    if (!QUIZ_EVENTS.includes(row.event_name) || !SOURCES.includes(row.source)) continue
    const n = Number(row.event_count)
    if (!Number.isSafeInteger(n) || n < 0) throw new Error('invalid_count')
    totals[row.event_name] += n
    sources[row.source][row.event_name] += n
  }
  return { totals, sources }
}
export async function getQuizCommercial({db,userId,method,period,environment=process.env.VERCEL_ENV}) {
  const fail=(status,error)=>({status,body:{error}})
  if (method !== 'GET') return fail(405,'method_not_allowed')
  if (!userId) return fail(401,'unauthorized')
  const bounds = quizPeriod(period)
  if (!bounds) return fail(400,'invalid_period')
  // Aucun accès aux compteurs réels depuis un aperçu.
  if (environment !== 'production') return fail(403,'preview_only')
  try {
    const owner=await db.from('booking_practitioners').select('id').eq('owner_id',userId).eq('slug','sebastien-seguin').limit(1)
    if(owner.error) return fail(503,'access_unavailable')
    if(!owner.data?.length) return fail(403,'forbidden')
    const rows=[]
    // Ordre stable par clé primaire. Pas de troncature silencieuse PostgREST.
    for(let offset=0;offset<10000;offset+=500) {
      const result=await db.from('mediumia_event_daily_counts')
        .select('event_date,event_name,source,event_count').gte('event_date',bounds.start).lte('event_date',bounds.end)
        .in('event_name',QUIZ_EVENTS).in('source',SOURCES)
        .order('event_date').order('event_name').order('source').range(offset,offset+499)
      if(result.error || !Array.isArray(result.data)) return fail(503,'counts_unavailable')
      rows.push(...result.data)
      if(result.data.length<500) {
        const details=await readCommercialDetails(db,bounds)
        return {status:200,body:{period,...bounds,...summarizeQuiz(rows),details}}
      }
    }
    return fail(503,'counts_incomplete')
  } catch { return fail(503,'counts_unavailable') }
}
