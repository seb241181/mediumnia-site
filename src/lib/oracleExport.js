export function oracleRows(lines,formatDate,sandbox=true){
  const value=c=>Number.isSafeInteger(c)?(c/100).toFixed(2).replace('.',','):'À vérifier'
  return lines.map(l=>[formatDate(l.date),'',sandbox?'Oracle TEST':'Oracle Au-delà de l’Âme',l.gross<0?'Remboursement':'Vente',sandbox?'PayPal Sandbox':'PayPal',
    value(l.gross),value(l.net),value(l.vat),'',/^[A-Z0-9_-]+$/i.test(l.ref||'')&&!l.ref.startsWith('-')?l.ref:'À vérifier',value(l.fee)])
}
