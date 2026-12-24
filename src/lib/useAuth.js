import { useCallback, useEffect, useState } from 'react'
import { supabase } from './supabase.js'

// Une connexion gardée par le navigateur peut avoir été fermée ailleurs : choisir
// un nouveau mot de passe ferme les autres connexions du compte. On le vérifie une
// fois par ouverture de page ; si elle est fermée, supabase-js l'oublie et prévient
// l'application, qui propose de se reconnecter. Une panne réseau ne déconnecte pas.
let sessionChecked = false
export function forgetClosedSession() {
  return supabase ? supabase.auth.getUser().then(() => null, () => null) : Promise.resolve(null)
}

/**
 * Authentification MediumIA Agents (Supabase email + mot de passe).
 * - restaure la session au chargement (getSession) ;
 * - suit les changements de session (onAuthStateChange) ;
 * - expose signUp / signIn / signOut.
 * Si Supabase n'est pas configuré (pas de variables Vite), reste inerte
 * sans jamais casser l'application.
 */
export function useAuth() {
  const [session, setSession] = useState(null)
  const [loading, setLoading] = useState(true)

  useEffect(() => {
    if (!supabase) {
      setLoading(false)
      return
    }
    let active = true
    supabase.auth.getSession().then(({ data }) => {
      if (!active) return
      setSession(data?.session ?? null)
      setLoading(false)
      if (data?.session && !sessionChecked) {
        sessionChecked = true
        forgetClosedSession()
      }
    })
    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession)
    })
    return () => {
      active = false
      listener?.subscription?.unsubscribe?.()
    }
  }, [])

  const signUp = useCallback(async (email, password, options) => {
    if (!supabase) return { data: null, error: new Error('Supabase non configuré') }
    return supabase.auth.signUp(options ? { email, password, options } : { email, password })
  }, [])

  const signIn = useCallback(async (email, password) => {
    if (!supabase) return { data: null, error: new Error('Supabase non configuré') }
    return supabase.auth.signInWithPassword({ email, password })
  }, [])

  const signOut = useCallback(async () => {
    if (!supabase) return { error: null }
    // Cet appareil et ce site seulement : l'espace élève, qui partage le même
    // compte, et les autres appareils restent connectés.
    return supabase.auth.signOut({ scope: 'local' })
  }, [])

  // Connexion sans mot de passe : un code (et un lien) envoyé par e-mail.
  // createAccount = true uniquement quand la personne a choisi de créer son
  // espace : aucun compte n'est jamais créé automatiquement.
  const sendEmailCode = useCallback(async (email, { createAccount = false, redirectTo } = {}) => {
    if (!supabase) return { data: null, error: new Error('Supabase non configuré') }
    return supabase.auth.signInWithOtp({
      email,
      options: { shouldCreateUser: createAccount, ...(redirectTo ? { emailRedirectTo: redirectTo } : {}) },
    })
  }, [])

  const verifyEmailCode = useCallback(async (email, code) => {
    if (!supabase) return { data: null, error: new Error('Supabase non configuré') }
    return supabase.auth.verifyOtp({ email, token: code, type: 'email' })
  }, [])

  // Changement d'adresse : Supabase envoie un lien à la nouvelle adresse ;
  // rien ne change tant qu'il n'a pas été cliqué.
  const requestEmailChange = useCallback(async (email, { redirectTo } = {}) => {
    if (!supabase) return { data: null, error: new Error('Supabase non configuré') }
    return supabase.auth.updateUser({ email: String(email || '').trim().toLowerCase() }, redirectTo ? { emailRedirectTo: redirectTo } : undefined)
  }, [])

  // Mot de passe : défini ou changé sur le compte connecté (même compte,
  // mêmes rendez-vous). Supabase Auth le stocke haché ; il ne transite
  // jamais par notre base ni par le stockage du navigateur.
  const setPassword = useCallback(async (password) => {
    if (!supabase) return { data: null, error: new Error('Supabase non configuré') }
    return supabase.auth.updateUser({ password })
  }, [])

  const requestPasswordReset = useCallback(async (email, { redirectTo } = {}) => {
    if (!supabase) return { data: null, error: new Error('Supabase non configuré') }
    return supabase.auth.resetPasswordForEmail(String(email || '').trim().toLowerCase(), redirectTo ? { redirectTo } : undefined)
  }, [])

  return { session, user: session?.user ?? null, loading, signUp, signIn, signOut, sendEmailCode, verifyEmailCode, requestEmailChange, setPassword, requestPasswordReset }
}
