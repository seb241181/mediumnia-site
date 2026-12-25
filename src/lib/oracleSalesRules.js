// Libellés des causes : ce qui s'est passé, puis ce qu'il faut vérifier.
export const ORACLE_RULES={
  payment_blocked:['Paiement bloqué sans réponse de PayPal','Vérifie auprès de PayPal. Un paiement déjà encaissé sera rattaché à sa commande ; personne ne sera débité.'],
  access_missing:['Commande payée sans accès Lumïa','Vérifie l’adresse du bénéficiaire, puis attribue ou rétablis son accès.'],
  order_incomplete:['Commande payée incomplète','Il manque la TVA ou l’adresse de livraison. À compléter avant d’expédier.'],
  notice_failed:['Notification de paiement impossible à traiter','Compare cette commande avec le paiement dans PayPal.'],
  notice_missing:['Aucune notification PayPal 3 heures après un paiement','Contrôle le webhook dans PayPal : il est peut-être mal réglé.'],
  payment_slow:['Paiement plus long que d’habitude','Rien à faire pour l’instant. Les ventes fermeront s’il reste bloqué.'],
  payment_pending:['Paiement mis en attente par PayPal','PayPal vérifie ce paiement. N’expédie pas avant la confirmation.'],
  payment_declined:['Paiement refusé par PayPal','Le client n’a pas été débité. Il peut réessayer lui-même avec un autre moyen de paiement.'],
  notice_late:['Notification PayPal en retard','Rien à faire pour l’instant. Les ventes fermeront au bout de 3 heures.'],
  notice_unlinked:['Notification PayPal sans commande Oracle','Vérifie dans PayPal s’il s’agit d’un rendez-vous ou d’une formation.'],
  refund_unrecorded:['Remboursement non enregistré','Vérifie dans PayPal de quelle vente il s’agit. N’expédie pas une commande remboursée.'],
  approval_unpaid:['Client bloqué avant le paiement','Il a validé dans PayPal, mais n’a pas été débité. Son adresse est peut-être hors de France métropolitaine.'],
  recovery_late:['Robot de reprise en retard','Les notifications en attente ne sont plus reprises. Prévois un contrôle technique.'],
  order_uncreated:['Commande non créée chez PayPal','Le client n’a pas pu payer. À surveiller si cela se répète.'],
  address_review:['Adresse de livraison à vérifier','Contacte le client avant d’expédier.'],
}
// Causes qui portent sur une commande dont le paiement reste à confirmer.
export const RECONCILABLE=['payment_blocked','payment_slow','payment_pending','payment_declined']
export const RECONCILED={
  paid:'Paiement confirmé : la commande et l’accès Lumïa sont enregistrés.',
  paid_review:'Paiement confirmé, mais l’accès Lumïa reste à vérifier.',
  pending:'PayPal garde ce paiement en attente. N’expédie pas encore.',
  not_paid:'PayPal n’a rien encaissé pour cette commande.',
}
export const oracleRule=rule=>ORACLE_RULES[rule]||['Point à vérifier','Demande un contrôle technique.']
