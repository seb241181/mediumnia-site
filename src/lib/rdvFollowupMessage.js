// Brouillon de relance : ne présume ni un refus bancaire, ni un débit.
export const UNFINISHED_SMS = "Bonjour, je me permets de revenir vers vous au sujet de votre demande de rendez-vous sur MediumIA, qui ne semble pas avoir été finalisée. Souhaitez-vous toujours prendre rendez-vous ? Si vous avez rencontré une difficulté lors du règlement, je peux vous accompagner. Si un montant a été débité, ne payez pas une seconde fois avant que nous ayons vérifié ensemble. Belle journée, Sébastien 😇"
export const PAYMENT_REVIEW_SMS = "Bonjour, votre demande de rendez-vous nécessite une vérification du règlement. Si vous avez déjà payé, ne réglez pas une seconde fois. Pouvez-vous revenir vers nous afin que nous puissions vérifier votre dossier ? Sébastien 😇"
export const BANK_REVIEW_SMS = "Bonjour, je reviens vers vous au sujet de votre demande de rendez-vous par virement. Si vous avez déjà effectué votre virement, ne payez pas une seconde fois. Nous allons vérifier le règlement et faire le point ensemble. Sébastien 😇"
export function followupMessage(kind) {
  return kind === 'payment_review' ? PAYMENT_REVIEW_SMS : kind === 'bank_review' ? BANK_REVIEW_SMS : UNFINISHED_SMS
}
export function smsRecipient(phone) {
  const cleaned=String(phone||'').replace(/[\s().-]/g,'').replace(/^00/,'+')
  return /^\+?\d{6,15}$/.test(cleaned)?cleaned:null
}
export function smsDraftHref(phone,body) {
  const recipient=smsRecipient(phone)
  return recipient ? 'sms:'+recipient+'?body='+encodeURIComponent(body) : null
}
