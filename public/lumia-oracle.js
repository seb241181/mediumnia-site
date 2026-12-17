const $=id=>document.getElementById(id)
let code='', catalog=[], selected=[], history=[], transcript=[],busy=false
const welcome='Bienvenue, âme douce. Je suis Lumïa, compagne de ton Oracle Au-delà de l’Âme. Lorsque tes cartes seront posées devant toi, transmets-moi leurs numéros dans l’ordre de ton tirage. Nous pourrons alors explorer ensemble ce que leurs symboles viennent éclairer.'
async function api(action,body={}) {
  const r=await fetch('/api/rdv-config?lumiaOracleAction='+action,{method:'POST',headers:{'Content-Type':'application/json','Authorization':'Bearer '+code},body:JSON.stringify(body),cache:'no-store'})
  const json=await r.json().catch(()=>({}))
  if(!r.ok)throw new Error(json.error||'Le service est momentanément indisponible.')
  return json
}
function bubble(role,content){const item=document.createElement('div');item.className='message '+role;const label=document.createElement('b');label.textContent=role==='user'?'Toi':'Lumïa';item.append(label,document.createTextNode(content));$('chat').append(item);$('chat').scrollTop=$('chat').scrollHeight}
function start(){history=[];transcript=[];$('chat').replaceChildren();bubble('assistant',welcome)}
function render(){const root=$('cards');root.replaceChildren();selected.forEach((n,i)=>{const c=catalog.find(c=>c.number===n);if(!c)return;const d=document.createElement('div');d.className='card';const image=document.createElement('img');image.src=c.image;image.alt=c.number+' — '+c.title;image.addEventListener('error',()=>{image.hidden=true});const label=document.createElement('span');label.textContent=c.number+' — '+c.title;const b=document.createElement('button');b.type='button';b.textContent='Retirer';b.disabled=busy;b.addEventListener('click',()=>{if(!busy){selected.splice(i,1);render()}});d.append(image,label,b);root.append(d)});$('addCard').disabled=busy||selected.length>=7;$('reset').disabled=busy;$('cardSelect').disabled=busy}
$('loginForm').addEventListener('submit',async e=>{e.preventDefault();$('loginButton').disabled=true;$('loginStatus').textContent='Ouverture de ton espace…';code=$('code').value.trim();try{const data=await api('catalog');catalog=data.cards;$('meditations').href=data.playlist;$('cardSelect').replaceChildren(...catalog.map(c=>new Option(c.number+' — '+c.title,String(c.number))));$('code').value='';$('login').hidden=true;$('space').hidden=false;start();render();$('message').focus()}catch(e){code='';$('loginStatus').textContent=e.message}finally{$('loginButton').disabled=false}})
$('addCard').addEventListener('click',()=>{const n=Number($('cardSelect').value);if(!busy&&selected.length<7&&!selected.includes(n)){selected.push(n);render()}})
$('reset').addEventListener('click',()=>{if(!busy&&(!transcript.length||confirm('Commencer un nouveau tirage ? Pense à exporter cet échange si tu souhaites le conserver.'))){selected=[];start();render();$('status').textContent=''}})
$('chatForm').addEventListener('submit',async e=>{e.preventDefault();const message=$('message').value.trim();if(busy||!message)return;busy=true;$('send').disabled=true;$('logout').disabled=true;render();$('status').textContent='Lumïa prépare sa réponse…';try{let context=history.slice(-8);while(context.reduce((s,m)=>s+m.content.length,0)>10000)context.shift();const data=await api('chat',{cards:selected,message,history:context});bubble('user',message);bubble('assistant',data.answer);history.push({role:'user',content:message},{role:'assistant',content:data.answer.slice(0,4000)});transcript.push({cards:[...selected],message,answer:data.answer});$('message').value='';$('status').textContent=data.incomplete?'La réponse a atteint sa limite de longueur. Tu peux demander de poursuivre.':''}catch(e){$('status').textContent=e.message}finally{busy=false;$('send').disabled=false;$('logout').disabled=false;render();$('message').focus()}})
$('export').addEventListener('click',()=>{const content='Lumïa — Au-delà de l’Âme\n'+new Date().toLocaleDateString('fr-FR')+'\n\n'+transcript.map(t=>'Cartes : '+t.cards.map(n=>{const c=catalog.find(c=>c.number===n);return n+' — '+c?.title}).join(', ')+'\n\nToi : '+t.message+'\n\nLumïa : '+t.answer).join('\n\n--------------------\n\n');const url=URL.createObjectURL(new Blob([content],{type:'text/plain;charset=utf-8'}));const a=document.createElement('a');a.href=url;a.download='mon-echange-lumia.txt';a.click();setTimeout(()=>URL.revokeObjectURL(url),1000)})
$('logout').addEventListener('click',()=>{if(busy)return;if(transcript.length&&!confirm('Effacer cet échange de cet onglet ?'))return;code='';catalog=[];selected=[];history=[];transcript=[];$('chat').replaceChildren();$('cards').replaceChildren();$('cardSelect').replaceChildren();$('message').value='';$('status').textContent='';$('loginStatus').textContent='';$('space').hidden=true;$('login').hidden=false;$('code').focus()})

// Les liens individuels portent le code dans le fragment : jamais envoyé au serveur dans l'URL.
// Retirer le fragment avant toute requête réseau liée à la session.
const personalCode=new URLSearchParams(window.location.hash.slice(1)).get('code')
if(personalCode!==null){
  window.history.replaceState(null,'',window.location.pathname+window.location.search)
  if(/^[0-9a-f]{32}\.[0-9a-f]{64}$/.test(personalCode)){
    $('code').value=personalCode
    $('loginForm').requestSubmit()
  } else {
    $('loginStatus').textContent='Ce lien personnel semble incomplet. Vérifie le lien reçu ou ton code.'
  }
}
