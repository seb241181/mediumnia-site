// Transmettre un accès Lumïa : le praticien à partir de l'adresse d'achat, ou
// l'acheteur connecté pour son propre compte. La base décide et verrouille.
export const TRANSFER_REFUSALS = {
  not_found: 'Aucun accès n’est enregistré à cette adresse d’achat. Vérifie l’orthographe ou la commande.',
  suspended: 'Cet accès est suspendu. Contrôle la commande avant tout transfert.',
  review: 'Cet accès demande une vérification à la main.',
  several: 'Plusieurs coffrets sont liés à cette adresse. À traiter à la main, pour ne pas retirer son propre accès à l’acheteur.',
  same: 'C’est déjà l’adresse de cet accès.',
  used: 'La personne qui a cet accès a déjà utilisé Lumïa. Il reste donc à elle, avec ses échanges.',
  already: 'La personne qui reçoit a déjà un accès Lumïa. Rien n’a été changé.',
  changed: 'L’accès a changé entre-temps. Refais la vérification.',
}
const BUYER_REFUSALS = {
  used: 'Tu as déjà utilisé Lumïa avec cet accès : il reste à toi, avec tes échanges. Réponds à Sébastien si tu souhaites quand même offrir ton oracle.',
  same: 'C’est déjà ton adresse. Indique celle de la personne à qui tu offres l’oracle.',
}
const BUYER_DEFAULT = 'Ce transfert demande une vérification. Écris à Sébastien, il s’en occupe avec toi.'

async function run(db, args) {
  const { data, error } = await db.rpc('lumia_transfer_access', args)
  if (error || !data?.state) throw Error('transfer_unavailable')
  return data
}

export async function ownerTransfer({ db, actor, body = {}, normalize, hash, commit }) {
  const from = normalize(body.from), to = normalize(body.to)
  if (!from || !to) return { http: 400, error: 'Vérifie les deux adresses e-mail.' }
  if (from === to) return { http: 400, error: 'Les deux adresses sont identiques.' }
  const serial = Number(body.serial)
  if (commit && (body.confirmed !== true || !Number.isSafeInteger(serial) || serial < 1)) return { http: 400, error: 'Fais d’abord la vérification, puis confirme l’accord de l’acheteur.' }
  const data = await run(db, { p_channel: 'owner', p_actor: actor, p_from_hash: hash(from), p_to_email: to, p_to_hash: hash(to), p_serial: commit ? serial : null })
  if (!['ready', 'done'].includes(data.state)) return { http: 409, state: data.state, error: TRANSFER_REFUSALS[data.state] || TRANSFER_REFUSALS.review }
  return { http: 200, ...data }
}

export async function buyerTransfer({ db, user, serial, body = {}, normalize, hash }) {
  const to = normalize(body.to)
  if (!to || normalize(body.again) !== to) return { http: 400, error: 'Écris deux fois la même adresse e-mail.' }
  if (body.confirmed !== true) return { http: 400, error: 'Confirme que tu transmets ton accès.' }
  const data = await run(db, { p_channel: 'buyer', p_actor: user.id, p_from_hash: null, p_to_email: to, p_to_hash: hash(to), p_serial: serial })
  if (data.state !== 'done') return { http: 409, error: BUYER_REFUSALS[data.state] || BUYER_DEFAULT }
  return { http: 200, state: 'done' }
}

// Une adresse qui a transmis son accès ne reçoit pas un second droit par erreur.
export async function hasGivenAway(db, emailHash) {
  const { data, error } = await db.from('lumia_access_transfers').select('id').eq('from_hash', emailHash).limit(1)
  if (error) throw Error('transfer_unavailable')
  return data.length > 0
}
