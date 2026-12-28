// Rendez-vous réservé, virement à faire : le RIB, le motif et la suite.
export default function BankPendingDetails({ result, title, when }) {
  const noAutoExpiry = result.noAutoExpiry === true
  const deadline = noAutoExpiry ? null : new Intl.DateTimeFormat('fr-FR', {
    dateStyle: 'full', timeStyle: 'short', timeZone: 'Europe/Paris',
  }).format(new Date(result.expiresAt))
  return (
    <>
      <p className="font-georgia text-xs uppercase tracking-[.16em] text-gold">Virement bancaire</p>
      <h1 className="mt-3 font-georgia text-2xl font-semibold">{noAutoExpiry ? 'Votre rendez-vous est réservé' : 'Créneau bloqué provisoirement'}</h1>
      <p className="mt-4 font-georgia text-sm leading-relaxed text-mist">
        {noAutoExpiry ? <>Votre créneau est conservé. <strong>Votre virement reste à vérifier.</strong> Sébastien vérifiera sa réception sur son compte bancaire.</> : <>Votre rendez-vous n’est <strong>pas encore confirmé</strong>. Sébastien confirmera la réservation après avoir vérifié la réception du virement sur son compte.</>}
      </p>
      <div className="mt-5 space-y-2 rounded-xl border border-gold/20 bg-cream/70 p-5 text-sm">
        <p><strong>Prestation :</strong> {title}</p>
        <p><strong>Date :</strong> {when}</p>
        <p><strong>Montant à virer :</strong> {(result.amountCents/100).toFixed(2).replace('.',',')} €</p>
        <p><strong>Titulaire :</strong> {result.holder}</p>
        <p className="break-all"><strong>IBAN :</strong> {result.iban}</p>
        {result.bic && <p><strong>BIC :</strong> {result.bic}</p>}
        <p className="break-all"><strong>Motif obligatoire :</strong> {result.reference}</p>
      </div>
      {result.instant && <p className="mt-5 rounded-xl bg-gold/10 px-4 py-3 font-georgia text-sm font-semibold leading-relaxed">
        Votre séance est proche : choisissez « virement instantané » dans votre banque et faites-le aujourd’hui.
      </p>}
      <p className="mt-5 font-georgia text-sm leading-relaxed">
        {noAutoExpiry ? <><strong>Aucune annulation automatique.</strong> Merci d’effectuer votre virement avant la séance. En cas de difficulté, contactez le secrétariat.</> : <><strong>Date limite de réception et validation : {deadline}.</strong> Passé ce délai, le créneau est automatiquement remis à disposition.</>}
      </p>
      <p className="mt-4 font-georgia text-sm leading-relaxed text-mist">
        {['sent','already_sent'].includes(result.emailStatus) ? 'Le détail du virement a également été envoyé par e-mail. Vérifiez votre boîte de réception et les courriers indésirables (spams).' : 'Conservez les coordonnées et la référence ci-dessus : l’envoi de l’e-mail n’est pas encore confirmé.'} Si vous avez déjà effectué ce virement,
        ne le faites pas une seconde fois.
      </p>
    </>
  )
}
