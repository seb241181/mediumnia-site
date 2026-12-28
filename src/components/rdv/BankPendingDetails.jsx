// Rendez-vous réservé, virement à faire : le RIB, le motif et la suite.
export default function BankPendingDetails({ result, title, when }) {
  if (result.onSite) return <OnSiteDetails result={result} title={title} when={when} />
  const mailed = ['sent', 'already_sent'].includes(result.emailStatus)
  const noAutoExpiry = result.noAutoExpiry === true
  const deadline = noAutoExpiry ? null : new Intl.DateTimeFormat('fr-FR', {
    dateStyle: 'full', timeStyle: 'short', timeZone: 'Europe/Paris',
  }).format(new Date(result.expiresAt))
  return (
    <>
      <p className="font-georgia text-xs uppercase tracking-[.16em] text-gold">Virement bancaire</p>
      <h1 className="mt-3 font-georgia text-2xl font-semibold">{noAutoExpiry ? <>Votre <span className="whitespace-nowrap">rendez-vous</span> est réservé</> : 'Créneau bloqué provisoirement'}</h1>
      {result.afterFailure && (
        <div className="mt-4 rounded-xl border-2 border-gold bg-white p-4 font-georgia leading-relaxed">
          <p className="text-base font-semibold">Le paiement n’est pas passé, mais votre <span className="whitespace-nowrap">rendez-vous</span> est bien enregistré.</p>
          {mailed && <p className="mt-2 text-sm">Vous allez recevoir un e-mail dans un instant avec le RIB. Si vous ne le trouvez pas, regardez dans vos spams.</p>}
        </div>
      )}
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
        {mailed ? (result.afterFailure ? '' : 'Le détail du virement a également été envoyé par e-mail. Vérifiez votre boîte de réception et les courriers indésirables (spams).') : 'Conservez les coordonnées et la référence ci-dessus : l’envoi de l’e-mail n’est pas encore confirmé.'} Si vous avez déjà effectué ce virement,
        ne le faites pas une seconde fois.
      </p>
    </>
  )
}

// Séance en présence : rendez-vous confirmé, réglé le jour même.
function OnSiteDetails({ result, title, when }) {
  return (
    <>
      <p className="font-georgia text-xs uppercase tracking-[.16em] text-gold">Votre rendez-vous</p>
      <h1 className="mt-3 font-georgia text-2xl font-semibold">Votre <span className="whitespace-nowrap">rendez-vous</span> est confirmé</h1>
      {result.afterFailure && <p className="mt-4 font-georgia text-base leading-relaxed">Le paiement par PayPal n’a pas fonctionné, mais votre rendez-vous est enregistré malgré tout.</p>}
      <div className="mt-5 space-y-2 rounded-xl border border-gold/20 bg-cream/70 p-5 text-sm">
        <p><strong>Prestation :</strong> {title}</p>
        <p><strong>Date :</strong> {when}</p>
        <p><strong>À régler le jour même :</strong> {(result.priceCents/100).toFixed(2).replace('.',',')} €</p>
      </div>
      <p className="mt-5 font-georgia text-sm leading-relaxed">Vous n’avez rien à payer maintenant. Le règlement se fait sur place, par carte bancaire, espèces ou chèque.</p>
      <p className="mt-4 font-georgia text-sm leading-relaxed text-mist">
        {['sent','already_sent'].includes(result.emailStatus) ? 'La confirmation vous a été envoyée par e-mail, avec l’adresse du cabinet. Vérifiez aussi les courriers indésirables (spams).' : 'Notez bien cette date : l’envoi de l’e-mail de confirmation n’est pas encore certain.'} Un empêchement ? Prévenez Sébastien au plus vite à contact@mediumia.fr.
      </p>
    </>
  )
}
