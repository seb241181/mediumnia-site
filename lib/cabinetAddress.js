// Adresse du cabinet MediumIA (consultations en présence, Sébastien Seguin).
// Centralisée ici pour n'avoir qu'un seul endroit à modifier.
// Ne concerne jamais les mentions légales (qui portent le SIRET et doivent
// être validées à part), ni les prestations en visio, ni les autres praticiens.

export const CABINET_ADDRESS = Object.freeze({
  line1: '1, impasse des Capucines',
  city: '59143 Lederzeele',
  hint: 'Mon bureau se situe tout au bout de l\u2019impasse.',
})

// Le slug du seul praticien concerné par cette adresse.
export const CABINET_PRACTITIONER_SLUG = 'sebastien-seguin'

// Chaîne compatible Google Agenda (champ `location`).
export const CABINET_LOCATION = `${CABINET_ADDRESS.line1}, ${CABINET_ADDRESS.city}`

// Lien d'itinéraire Google Maps (ouvre l'app par défaut sur mobile).
export const CABINET_DIRECTIONS_URL = `https://www.google.com/maps/dir/?api=1&destination=${encodeURIComponent(CABINET_LOCATION)}`

// Prestation en présence chez Sébastien ? Accepte toute forme de modalité
// (chaîne, tableau, objet booking/service), jamais une visio ou un autre praticien.
export function isCabinetAppointment({ practitionerSlug, modality } = {}) {
  if (!practitionerSlug || practitionerSlug !== CABINET_PRACTITIONER_SLUG) return false
  const values = Array.isArray(modality) ? modality : [modality]
  const set = new Set(values.filter(Boolean).map(value => String(value).trim().toLowerCase()))
  // Une prestation à modalité unique « in-person » ou le choix client « in-person ».
  if (set.has('video') || set.has('phone')) return set.has('in-person') && set.size === 1
  return set.has('in-person')
}

// Bloc HTML prêt à insérer dans un e-mail (nuit / or, Georgia).
export function cabinetAddressEmailHtml() {
  return `
  <div style="margin:18px 0;padding:16px 18px;border:1px solid #C9A84C;border-radius:12px;background:#FAFAF7;font-family:Georgia,'Times New Roman',serif;color:#1A1535;">
    <p style="margin:0 0 6px;font-size:11px;letter-spacing:0.15em;text-transform:uppercase;color:#C9A84C;font-weight:bold;">Adresse du cabinet MediumIA</p>
    <p style="margin:0;font-size:15px;font-weight:bold;">${CABINET_ADDRESS.line1}</p>
    <p style="margin:0 0 8px;font-size:15px;font-weight:bold;">${CABINET_ADDRESS.city}</p>
    <p style="margin:0 0 14px;font-size:14px;color:#4A3F6B;">${CABINET_ADDRESS.hint}</p>
    <p style="margin:0;"><a href="${CABINET_DIRECTIONS_URL}" style="display:inline-block;padding:10px 16px;border-radius:9px;background:#1A1535;color:#C9A84C;text-decoration:none;font-weight:bold;font-size:14px;">Obtenir l\u2019itin\u00e9raire</a></p>
  </div>`
}

// Bloc texte prêt à insérer dans la version brute de l'e-mail.
export function cabinetAddressEmailText() {
  return [
    'Adresse du cabinet MediumIA',
    CABINET_ADDRESS.line1,
    CABINET_ADDRESS.city,
    CABINET_ADDRESS.hint,
    `Itinéraire : ${CABINET_DIRECTIONS_URL}`,
  ].join('\n')
}
