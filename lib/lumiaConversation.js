// Keep recent turns as complete user/assistant pairs, including each physical draw.
export function lumiaHistoryFromTurns(turns) {
  const pairs=turns.slice(-4).map(t=>[
    {role:'user',content:(t.cards?.length?'Cartes du tirage : '+t.cards.join(', ')+'.\n':'')+String(t.message).slice(0,1800)},
    {role:'assistant',content:String(t.answer).slice(0,4000)}
  ])
  while(pairs.length&&pairs.flat().reduce((sum,m)=>sum+m.content.length,0)>10000)pairs.shift()
  return pairs.flat()
}
