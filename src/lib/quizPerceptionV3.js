// MediumIA, Les Quatre Portes V3.0 — questionnaire exploratoire, seuils provisoires.
export const CHANNELS = ['V','A','S','C']
export const LABELS = { V:'Clairvoyance', A:'Clairaudience', S:'Clairsentience', C:'Clairconnaissance' }
export const FORMS = { V:'Images intérieures', A:'Mots ou sons intérieurs', S:'Sensations corporelles', C:'Idées ou impressions d’ensemble' }
export const FREQUENCIES = [[0,'Jamais'],[1,'Rarement'],[2,'Parfois'],[3,'Souvent'],['unknown','Je ne sais pas']]
export const SIGNALS = [['V','Une image ou une scène intérieure'],['A','Des mots ou un son intérieur'],['S','Une sensation dans le corps'],['C','Une idée ou une impression d’ensemble'],['multiple','Plusieurs en même temps'],['none','Rien de particulier'],['unknown','Je ne sais pas']]
export const SITUATIONS = [
 { title:'Un moment tranquille', signal:'Dans un moment tranquille', items:[
  [1,'V',"Une image ou une scène que je n’ai pas cherchée apparaît dans mon esprit."],
  [2,'C',"Une idée se présente déjà formée, sans que je l’aie construite pas à pas."],
  [3,'A',"Un mot, une phrase ou une mélodie que je n’ai pas cherchés me viennent en tête."],
  [4,'S',"Je remarque un changement de sensation dans mon corps, comme une chaleur, une détente ou une légère pression."]]},
 { title:'Un choix simple', signal:'Face à un choix simple', items:[
  [5,'S',"Je remarque une réaction physique, comme une tension ou une détente."],
  [6,'V',"Une image représentant l’une des possibilités se forme spontanément dans mon esprit."],
  [7,'C',"Une réponse se présente spontanément comme une idée déjà formée, sans image ni mots intérieurs identifiables."],
  [8,'A',"Une courte phrase se formule spontanément dans ma tête."]]},
 { title:'Quelqu’un me parle de sa vie', signal:'Quand quelqu’un vous parle de sa vie', items:[
  [9,'A',"Des mots ou une courte phrase me viennent intérieurement pendant que je l’écoute."],
  [10,'S',"Une sensation corporelle distincte se manifeste en moi pendant son récit."],
  [11,'V',"Des images de ce qu’elle raconte se forment dans mon esprit."],
  [12,'C',"Une impression d’ensemble sur sa situation prend forme d’un coup."]]},
 { title:'Je cherche une solution', signal:'Quand vous cherchez une solution', items:[
  [13,'C',"Une piste me vient tout à coup, avant que je puisse expliquer comment elle m’est venue."],
  [14,'A',"Des mots ou une courte phrase se présentent spontanément dans mon esprit."],
  [15,'S',"Je remarque spontanément une modification de ma respiration, de ma posture ou de mes sensations physiques."],
  [16,'V',"La solution se présente à moi sous la forme d’une image, d’un schéma ou d’une scène."]]}
]
export const TITLES = { exploratory:'Votre exploration commence', partial:'Un paysage en construction', discreet:'Une sensibilité à explorer', undifferentiated:'Un paysage perceptif non différencié', one:'Une porte privilégiée', two:'Deux portes proches', several:'Une sensibilité plurielle' }
export const DESCRIPTIONS = { exploratory:'Il manque trop de réponses pour dégager une tendance. Vous pouvez continuer à observer vos expériences, sans chercher à vous attribuer un canal.', partial:'Une forme de perception n’a pas pu être évaluée. Les valeurs disponibles sont affichées, mais aucun classement n’est établi.', discreet:'Vous indiquez remarquer ces expériences rarement ou jamais. Cela ne signifie ni absence de sensibilité ni manque de capacité.', undifferentiated:'Vos fréquences déclarées sont proches. Aucune forme ne se distingue nettement, quel que soit leur niveau.', one:'Une forme de perception est rapportée plus fréquemment selon les règles provisoires du questionnaire.', two:'Deux formes de perception présentent des fréquences proches parmi vos réponses.', several:'Plusieurs formes de perception présentent des fréquences proches parmi vos réponses.' }
// Plusieurs formes concrètes peuvent coexister ; les réponses sans précision sont exclusives.
export function toggleFirstSignal(current=[], key) {
 const selected=Array.isArray(current)?current:[current]
 if(!SIGNALS.some(([k])=>k===key))return selected
 if(selected.includes(key))return selected.filter(k=>k!==key)
 if(!CHANNELS.includes(key))return [key]
 return [...selected.filter(k=>CHANNELS.includes(k)),key]
}
export function scorePerception(answers={},signals={}) {
 const channels=Object.fromEntries(CHANNELS.map(c=>[c,{count:0,sum:0,mean:null}]))
 for(const [id,c] of SITUATIONS.flatMap(s=>s.items)){
   const v=answers[id]
   if(Number.isInteger(v)&&v>=0&&v<=3){channels[c].count++;channels[c].sum+=v}
 }
 for(const v of Object.values(channels))if(v.count>=3)v.mean=v.sum/v.count
 const available=CHANNELS.filter(c=>channels[c].mean!==null)
 let kind, tendencies=[]
 if(available.length<=2)kind='exploratory'
 else if(available.length===3)kind='partial'
 else if(available.every(c=>channels[c].sum<=channels[c].count))kind='discreet'
 else {
   const rank=[...available].sort((a,b)=>channels[b].sum*channels[a].count-channels[a].sum*channels[b].count)
   const top=channels[rank[0]]
   // Comparaison exacte des fractions, sans arrondi avant le seuil strict de 0,5.
   const near=c=>2*(top.sum*channels[c].count-channels[c].sum*top.count)<top.count*channels[c].count
   if(near(rank[rank.length-1]))kind='undifferentiated'
   else { tendencies=CHANNELS.filter(near);kind=tendencies.length===1?'one':tendencies.length===2?'two':'several' }
 }
 const first=Object.fromEntries(SIGNALS.map(([k])=>[k,0]))
 for(let i=0;i<4;i++){
   const raw=Array.isArray(signals[i])?signals[i]:[signals[i]]
   const concrete=[...new Set(raw.filter(k=>CHANNELS.includes(k)))]
   if(concrete.length){for(const k of concrete)first[k]++;if(concrete.length>1)first.multiple++}
   else {const k=raw.find(k=>['multiple','none','unknown'].includes(k));if(k)first[k]++}
 }
 return {version:'3.0',channels,kind,tendencies,first}
}
export const formatMean=value=>value===null?'Non évalué':value.toLocaleString('fr-FR',{minimumFractionDigits:2,maximumFractionDigits:2})+' / 3'
