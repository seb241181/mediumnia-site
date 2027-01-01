// Session de compte déjà ouverte sur le site, pour les pages légères (l'enveloppe) : la
// bibliothèque de connexion n'est chargée que si une session est déjà enregistrée. Lecture
// seule : rien n'est écrit sur l'appareil. Le serveur revérifie le jeton et l'adresse.
export async function readAccount() {
  try {
    const stored = [window.localStorage, window.sessionStorage].some((store) => Object.keys(store).some((key) => /^sb-.+-auth-token$/.test(key)))
    if (!stored) return null
    const { supabase } = await import('./supabase.js')
    const { data } = await supabase.auth.getSession()
    const session = data?.session
    return session?.user?.email && session.user.email_confirmed_at ? { email: session.user.email, token: session.access_token } : null
  } catch { return null }
}
