// Découverte gratuite de l'Espace Élève (codes ESSAI-…), pilotée depuis l'Espace Pro.
//
// Toutes les règles (7 jours, 30 messages, une par adresse, plafonds) sont dans la base,
// migration 20261224214500_mediumia_trials.sql du dépôt mediumnia-app. Ici : seulement des
// appels à ses fonctions, réservées au serveur. Les droits des élèves ne sont jamais touchés.
import { randomInt } from 'node:crypto'

const ALPHABET = '23456789ABCDEFGHJKLMNPQRSTUVWXYZ' // sans 0/O ni 1/I
const UUID = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i
const LOGIN_URL = 'https://espace.mediumia.fr/login'

export function createTrialCode() {
  const block = () => Array.from({ length: 4 }, () => ALPHABET[randomInt(ALPHABET.length)]).join('')
  return `ESSAI-${block()}-${block()}-${block()}`
}

const text = (value, max) => (typeof value === 'string' ? value.trim().slice(0, max) : '')
const count = (value) => (Number.isInteger(value) ? value : null)
const invalid = { status: 400, body: { error: 'invalid_request' } }

async function call(db, name, params) {
  const { data, error } = await db.rpc(name, params)
  if (!error) return { data }
  // Fonction absente : la découverte n'est pas encore installée dans cette base.
  const missing = error.code === 'PGRST202' || error.code === '42883'
  if (!missing) console.error('[trial-admin]', name, error.code || 'unknown')
  return { failed: { status: 503, body: { error: missing ? 'trial_not_installed' : 'trial_admin_unavailable' } } }
}

export async function trialOverview({ db }) {
  const { data, failed } = await call(db, 'mediumia_trial_admin_overview')
  return failed || { status: 200, body: data }
}

// Chaque action renvoie `result`, le mot de la base (« enregistre », « deja_eleve »…).
export async function trialAction({ db, input }) {
  const id = UUID.test(input?.id) ? input.id : null
  const note = text(input?.note, 200) || null
  let name
  let params
  let code = null

  if (input?.op === 'settings') {
    const { enabled, dailyMessageCap, dailyCodeCap, monthlyBudgetUsd } = input
    name = 'mediumia_trial_admin_settings'
    params = {
      p_enabled: typeof enabled === 'boolean' ? enabled : null,
      p_daily_message_cap: count(dailyMessageCap),
      p_daily_code_cap: count(dailyCodeCap),
      p_monthly_budget_usd: Number.isFinite(monthlyBudgetUsd) ? monthlyBudgetUsd : null,
    }
    if (Object.values(params).every((v) => v === null)) return invalid
  } else if (input?.op === 'create') {
    code = createTrialCode()
    name = 'mediumia_trial_register_code'
    params = { p_code: code, p_email: text(input.email, 254), p_origin: 'manuel', p_note: note }
  } else if (input?.op === 'register') {
    name = 'mediumia_trial_register_code'
    params = { p_code: text(input.code, 64), p_email: text(input.email, 254), p_origin: 'regularisation', p_note: note, p_already_used: input.alreadyUsed === true }
  } else if (input?.op === 'decide' && id && typeof input.accept === 'boolean') {
    name = 'mediumia_trial_decide_review'
    params = { p_user_id: id, p_accept: input.accept, p_note: note }
  } else if (input?.op === 'stop' && id) {
    name = 'mediumia_trial_admin_stop'
    params = { p_trial_id: id }
  } else if (input?.op === 'remove' && id) {
    name = 'mediumia_trial_admin_remove_code'
    params = { p_code_id: id }
  } else return invalid

  const { data, failed } = await call(db, name, params)
  if (failed) return failed
  // Le code créé n'est montré qu'une fois : la base n'en garde que l'empreinte.
  if (code && data === 'enregistre') return { status: 200, body: { result: data, code, link: `${LOGIN_URL}#essai=${code}` } }
  return { status: 200, body: { result: data } }
}
