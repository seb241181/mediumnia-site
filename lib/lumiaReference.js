// Table de Sébastien, Liste_Cartes_Meditations_Lumi777. Numéros des cartes indépendants des pistes.
export const titles = ["L’Ancienne","La Porte d’Aube","L’Alignement Intérieur","Le Souffle Sacré","L’Étincelle","La Clef des Mondes","Vision Sacrée","Le Pont","Le Temple Caché","La Mue","Le Fil d’Or","L’Enfant du Dedans","L’Empreinte","Les Portes","La Voix","Le Témoin Silencieux","La Graine d’Étoile","Le Miroir de l’Âme","Voile Levé","L’Entrée du Temple","Le Cristal d’Alignement","Le Temple de l’Instant","La Clé Inversée","L’Écho du Futur","L’Art du Passage","Le Miroir Vivant","Les Noces Vibratoires","La Main de l’Invisible","La Vision Suspendue","L’Éclat de l’Instant","Le Miroir de la Vérité","Le Chant du Silence","Derrière le Miroir","Flamboiement","Au Bord du Vide","Le Troisième Regard","Quand l’Écran Disparaît","La Mémoire Dorée","Le Miroir de l’Invisible","Le Chant qui Guérit","L’Ultime Détachement","La Vibration","L’Épreuve Sacrée","Rappel d’Avant","L’Alliée Cachée"]
export const associations = [
  ["1 – L’Ancrage intérieur",[2,20,21]],
  ["2 – Le Souffle sacré",[3,9,31]],
  ["3 – L’Enfant intérieur",[11,39,43]],
  ["4 – Le Passage",[7,13,24]],
  ["5 – Le Mystère",[8,19,22]],
  ["6 – L’Éveil de l’Âme",[16,18,30]],
  ["7 – La Guérison",[4,39,12]],
  ["8 – La Mémoire",[0,37,43]],
  ["9 – Le Regard intérieur",[6,35,36]],
  ["10 – L’Invisible",[15,27,38]],
  ["11 – L’Union",[26,33,41]],
  ["12 – L’Épreuve sacrée",[42,40,44]]
]
const norm = text => String(text).normalize('NFC').replace(/[’‘]/g,"'").toLowerCase().trim()
export function validateMapping(ref) {
  const cards=ref.cards.map(([n,title,words])=>[n,n===6&&norm(title)==="la vision sacrée"?titles[n]:title,words])
  if (cards.some(([n,title]) => norm(title)!==norm(titles[n]))) throw Error('lumia_titles_invalid')
  for(const [label, numbers] of associations) {
    const strip=s=>norm(s).replace(/^(?:méditation\s*)?\d+\s*[-–—:.]\s*/, '')
    const item=ref.meditations.find(([title])=>strip(title)===strip(label))
    if(!item || item[1].length!==numbers.length || !numbers.every(n=>item[1].includes(n))) throw Error('lumia_meditations_invalid')
  }
  return {...ref,cards,meditations:associations}
}
export function meditationMap(cards) {
  return cards.map(number=>({carte:number,titre:titles[number],
    pistes:associations.filter(([,ids])=>ids.includes(number)).map(([label])=>label.split(' – ')[1])}))
}
