import { useState } from 'react'
import { supabase } from '../lib/supabase.js'
import { useAuth } from '../lib/useAuth.js'
import { emailCodeErrorMessage, isUnknownAccountError, passwordErrorMessage } from '../lib/accountView.js'

// Connexion des élèves sur le site (« Mes rencontres », « Mon parcours ») : même
// adresse et même mot de passe que l'espace élève. Le lien par e-mail reste en secours.
const field = 'w-full rounded-xl border border-gold/30 bg-white px-4 py-3 font-georgia text-base text-deep'
const label = 'mb-1.5 block font-georgia text-sm text-deep'

export default function StudentLogin({ returnPath }) {
  const { signIn, requestPasswordReset } = useAuth()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  const [sent, setSent] = useState('') // '' | password | link

  const address = () => {
    const value = email.trim().toLowerCase()
    if (/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(value)) return value
    setError('Indiquez l’adresse e-mail de votre espace élève.')
    return null
  }

  async function submit(event) {
    event.preventDefault()
    const value = address()
    if (!value) return
    if (!password) { setError('Saisissez votre mot de passe.'); return }
    setBusy(true)
    setError('')
    const { error: failed } = await signIn(value, password)
    setBusy(false)
    if (failed) setError(/invalid login credentials|invalid_credentials/i.test(`${failed.code} ${failed.message}`)
      ? 'Adresse e-mail ou mot de passe incorrect. Première connexion ? Choisissez d’abord votre mot de passe ci-dessous.'
      : passwordErrorMessage(failed))
  }

  async function choosePassword() {
    const value = address()
    if (!value) return
    setBusy(true)
    setError('')
    const { error: failed } = await requestPasswordReset(value, { redirectTo: `${window.location.origin}/mon-espace` })
    setBusy(false)
    if (failed) { setError(passwordErrorMessage(failed)); return }
    setSent('password')
  }

  async function sendLink() {
    const value = address()
    if (!value) return
    if (!supabase) { setError('Connexion indisponible pour le moment.'); return }
    setBusy(true)
    setError('')
    const { error: failed } = await supabase.auth.signInWithOtp({ email: value, options: { emailRedirectTo: `${window.location.origin}${returnPath}`, shouldCreateUser: false } })
    setBusy(false)
    // Adresse sans compte : même écran, pour ne pas révéler qui est élève.
    if (failed && !isUnknownAccountError(failed)) { setError(emailCodeErrorMessage(failed)); return }
    setSent('link')
  }

  if (sent) {
    return (
      <div className="rounded-3xl border border-gold/30 bg-white/80 p-6">
        <p role="status" className="font-georgia text-base leading-relaxed text-deep">
          Si un espace élève correspond à <strong className="break-all">{email.trim().toLowerCase()}</strong>, un e-mail vient d’y être envoyé. {sent === 'password' ? 'Ouvrez son lien, choisissez votre mot de passe, puis revenez sur cette page.' : 'Ouvrez son lien sur cet appareil.'}
        </p>
        <button type="button" onClick={() => { setSent(''); setError('') }} className="mt-4 min-h-[44px] font-georgia text-sm text-deep underline underline-offset-4">Retour à la connexion</button>
      </div>
    )
  }

  return (
    <form onSubmit={submit} noValidate className="rounded-3xl border border-gold/30 bg-white/80 p-6">
      <h2 className="font-georgia text-xl text-deep">Connexion</h2>
      <p className="mt-1 font-georgia text-sm text-mist">La même adresse et le même mot de passe que votre espace élève.</p>
      <div className="mt-4 space-y-4">
        <div>
          <label htmlFor="student-email" className={label}>Votre adresse e-mail</label>
          <input id="student-email" name="username" type="email" autoComplete="username" autoCapitalize="none" value={email} onChange={(e) => setEmail(e.target.value)} placeholder="vous@exemple.fr" className={field} />
        </div>
        <div>
          <label htmlFor="student-password" className={label}>Votre mot de passe</label>
          <input id="student-password" name="password" type="password" autoComplete="current-password" value={password} onChange={(e) => setPassword(e.target.value)} className={field} />
        </div>
      </div>
      {error && <p role="alert" className="mt-3 font-georgia text-sm text-red-700">{error}</p>}
      <button type="submit" disabled={busy} className="mt-4 min-h-[48px] w-full rounded-xl bg-deep px-5 py-3 font-georgia text-base font-bold text-gold disabled:opacity-60">{busy ? 'Un instant…' : 'Se connecter'}</button>
      <p className="mt-2 text-center font-georgia text-xs text-mist">Vous resterez connecté sur cet appareil.</p>
      <div className="mt-5 border-t border-gold/20 pt-4 text-center">
        <p className="font-georgia text-sm text-deep">Première connexion ou mot de passe oublié&nbsp;?</p>
        <button type="button" disabled={busy} onClick={choosePassword} className="min-h-[44px] font-georgia text-sm font-bold text-deep underline underline-offset-4">Choisir mon mot de passe</button>
        <button type="button" disabled={busy} onClick={sendLink} className="block min-h-[44px] w-full font-georgia text-xs text-mist underline underline-offset-4">Recevoir un lien de connexion par e-mail</button>
      </div>
    </form>
  )
}
