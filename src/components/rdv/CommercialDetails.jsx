import React from 'react'
const SOURCES = [['quiz_page','Questionnaire'],['formation_page','Formation'],['oracle_free_result','Oracle offert']]
const money = n => (n/100).toLocaleString('fr-FR',{style:'currency',currency:'EUR'})
const count = n => n.toLocaleString('fr-FR')
function Amount({label,bucket}){
  return <div className="rounded-xl border border-gold/20 p-3"><p className="text-xs text-mist">{label}</p><p className="mt-1 font-georgia text-xl tabular-nums text-deep">{money(bucket.cents)}</p><p className="text-xs text-mist">{count(bucket.count)} opération(s)</p></div>
}
export default function CommercialDetails({details}){
  if(!details)return <p className="mt-5 text-xs text-mist">Détail des inscriptions et paiements indisponible.</p>
  const {leads,purchases,journal,accounts}=details
  return <div className="mt-6 space-y-6 border-t border-gold/20 pt-6">
    <div>
      <h4 className="font-georgia text-lg text-deep">Demandes uniques enregistrées</h4>
      {!leads?.available?<p className="mt-2 text-xs text-mist">Inscriptions indisponibles.</p>:<>
        <p className="mt-2 font-georgia text-2xl tabular-nums text-deep">{count(leads.total)}</p>
        <div className="mt-3 overflow-x-auto"><table className="w-full text-left text-xs"><thead><tr className="border-b border-gold/20"><th className="py-2">Origine</th><th className="py-2 text-right">Actives</th><th className="py-2 text-right">En attente</th><th className="py-2 text-right">Échec</th><th className="py-2 text-right">Désinscrites</th></tr></thead><tbody>{SOURCES.map(([key,label])=><tr key={key} className="border-b border-gold/10"><th className="py-2 font-normal">{label}</th>{['active','pending','failed','unsubscribed'].map(status=><td key={status} className="text-right">{count(leads.sources[key][status])}</td>)}</tr>)}</tbody></table></div>
        <p className="mt-2 text-xs text-mist">Une ligne par adresse dédupliquée, date du consentement dans la période, état actuel de la séquence. Les essais peuvent être inclus ; actif ne garantit pas la livraison en boîte de réception.</p>
      </>}
    </div>
    <div>
      <h4 className="font-georgia text-lg text-deep">Comptes MediumIA</h4>
      {!accounts?.available?<p className="mt-2 text-xs text-mist">Compteurs de comptes indisponibles.</p>:<>
        <div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">
          {[[accounts.created,'Nouveaux comptes'],[accounts.confirmed,'Nouveaux comptes avec e-mail confirmé'],[accounts.total,'Comptes existants au total']].map(([n,label])=><div key={label} className="rounded-xl border border-gold/20 p-3"><p className="text-xs text-mist">{label}</p><p className="mt-1 font-georgia text-2xl tabular-nums text-deep">{count(n)}</p></div>)}
        </div>
        <p className="mt-2 text-xs text-mist">Créations dans la période sélectionnée (UTC), confirmation actuelle, comptes non anonymes. Le total est indépendant de la période. Toutes origines confondues, sans attribution publicitaire ; inscription aux exercices et création de compte sont distinctes.</p>
      </>}
    </div>
    <div>
      <h4 className="font-georgia text-lg text-deep">Formation · paiements LIVE enregistrés</h4>
      <p className="mt-1 text-xs text-mist">Achats ponctuels, montants bruts TTC capturés avant frais et remboursements. Aucune opération Sandbox.</p>
      {!purchases?.available?<p className="mt-2 text-xs text-mist">Achats ponctuels indisponibles.</p>:<>
        <div className="mt-3 grid gap-3 sm:grid-cols-2"><Amount label="Découverte" bucket={purchases.products.discovery}/><Amount label="Formation complète" bucket={purchases.products.full}/></div>
        <p className="mt-2 text-xs text-mist">Dont {count(purchases.products.discovery.refundedRecords+purchases.products.full.refundedRecords)} achat(s) marqué(s) remboursé(s) dans cette cohorte et {count(purchases.products.discovery.activationPending+purchases.products.full.activationPending)} activation(s) en attente ou en échec. Les tarifs historiques sont conservés.</p>
      </>}
      {!journal?.available?<p className="mt-3 text-xs text-mist">Journal des versements et remboursements indisponible.</p>:<div className="mt-3 grid gap-3 sm:grid-cols-3"><Amount label="Mensualités enregistrées" bucket={journal.monthly}/><Amount label="Compléments formation" bucket={journal.unlock}/><Amount label="Remboursements enregistrés" bucket={journal.refund}/></div>}
      <p className="mt-3 text-xs leading-relaxed text-mist">Les achats ponctuels proviennent du registre des captures ; le journal affiche uniquement les mensualités, compléments et remboursements, sans recopier les captures ponctuelles. Données internes non rapprochées du relevé PayPal ou bancaire ; aucun total net ni bénéfice calculé.</p>
    </div>
  </div>
}
