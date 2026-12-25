const REFUSALS={
  forbidden:[403,'Accès réservé.'],
  note_required:[400,'Écris ce que tu as vérifié (10 à 500 caractères).'],
  incident_unavailable:[409,'Ce point a déjà été traité. Actualise la page.'],
  incidents_open:[409,'Un problème reste à vérifier. Les ventes restent fermées.'],
  already_open:[409,'Les ventes sont déjà ouvertes.'],
  not_closed_by_guard:[409,'Les ventes ont été fermées à la main : la réouverture se fait aussi à la main.'],
}
/** Owner-only: the caller has already checked the session; SQL checks the owner again. */
export async function oracleSalesGuard({db,action,actor,body}){
  if(action==='salesStatus'){
    const {data,error}=await db.rpc('lumia_oracle_guard_status')
    if(error?.code==='PGRST202')return {http:200,installed:false}
    if(error||!data)return {http:503,error:'Surveillance des ventes indisponible.'}
    return {http:200,installed:true,...data}
  }
  if(!actor)return {http:403,error:'Accès réservé.'}
  const note=typeof body?.note==='string'?body.note:''
  const id=body?.incidentId
  if(action==='salesResolve'&&!(Number.isSafeInteger(id)&&id>0))return {http:400,error:'Point à vérifier introuvable.'}
  if(!['salesResolve','salesReopen'].includes(action))return {http:404,error:'Action indisponible.'}
  const {data,error}=action==='salesResolve'
    ?await db.rpc('lumia_oracle_resolve_incident',{p_id:id,p_actor:actor,p_note:note})
    :await db.rpc('lumia_oracle_reopen_sales',{p_actor:actor,p_note:note})
  if(error){
    const [http,message]=REFUSALS[error.message]||[503,'Action non confirmée. Actualise avant de recommencer.']
    return {http,error:message}
  }
  return action==='salesReopen'?{http:200,stock:data}:{http:200,ok:true}
}
