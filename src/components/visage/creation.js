// Demande le visage au serveur. Si le téléphone coupe la connexion pendant la
// création, on retrouve la même image par son numéro : elle n'est jamais refaite.
const URL_API = '/api/oracle-interpret?mode=visage-guide'
const attendre = (ms) => new Promise((ok) => { setTimeout(ok, ms) })
const enImage = (d) => (d?.etat === 'pret' && d.image ? { etat: 'pret', src: `data:image/jpeg;base64,${d.image}` } : null)

export async function creerVisage({ id, reponses, detail, arrete = () => false }) {
  const fin = Date.now() + 200000
  try {
    const r = await fetch(URL_API, { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id, reponses, detail }) })
    const d = await r.json()
    if (enImage(d)) return enImage(d)
    if (d.etat === 'complet' || d.etat === 'ferme') return { etat: d.etat }
    if (d.etat === 'echec') return { etat: 'echec' }
  } catch { /* connexion coupée : on relit ci-dessous */ }
  let inconnus = 0
  while (Date.now() < fin && !arrete()) {
    await attendre(4000)
    try {
      const d = await (await fetch(`${URL_API}&id=${id}`)).json()
      if (enImage(d)) return enImage(d)
      if (d.etat === 'echec' || (d.etat === 'inconnu' && (inconnus += 1) > 2)) return { etat: 'echec' }
    } catch { /* réseau absent : on réessaie */ }
  }
  return { etat: 'echec' }
}

// « Enregistrer l'image » : feuille de partage sur téléphone, téléchargement ailleurs.
export async function garderImage(src) {
  const blob = await (await fetch(src)).blob()
  const fichier = new File([blob], 'le-visage-de-mon-guide.jpg', { type: 'image/jpeg' })
  if (matchMedia('(pointer: coarse)').matches && navigator.canShare?.({ files: [fichier] })) {
    try { await navigator.share({ files: [fichier] }) } catch { /* partage refermé */ }
    return
  }
  const lien = document.createElement('a'); lien.href = URL.createObjectURL(blob); lien.download = fichier.name
  lien.click(); setTimeout(() => URL.revokeObjectURL(lien.href), 10000)
}
