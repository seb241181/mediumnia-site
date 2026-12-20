export function queueFixture(){
  const rows=[]
  function from(){
    let patch
    const filters=[]
    return {
      upsert(row){
        if(!rows.some(r=>r.environment===row.environment&&r.event_id===row.event_id))
          rows.push({...row,attempts:0,finished:false,next_at:''})
        return {}
      },
      select(){return this},order(){return this},limit(){return this},
      update(p){patch=p;return this},
      eq(k,v){filters.push(r=>r[k]===v);return this},
      lt(k,v){filters.push(r=>r[k]<v);return this},
      lte(k,v){filters.push(r=>r[k]<=v);return this},
      async maybeSingle(){
        const r=rows.find(x=>filters.every(f=>f(x)))
        if(!r)return {data:null}
        if(patch)Object.assign(r,patch)
        return {data:{...r}}
      }
    }
  }
  return {rows,from}
}
