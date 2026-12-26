/* global process */
// Seule la version Production de mediumia.fr peut toucher la vraie base ou écrire à de
// vraies personnes. Une copie d'essai Vercel hérite de ses réglages : ce verrou les ignore.
const PRODUCTION_REF = 'uotkpygeqqnekpolezts'

export function productionDataBlocked(env = process.env) {
  if (!env.VERCEL_ENV || env.VERCEL_ENV === 'production') return false
  return [env.SUPABASE_URL, env.VITE_SUPABASE_URL, env.NEXT_PUBLIC_SUPABASE_URL]
    .some((url) => String(url || '').includes(PRODUCTION_REF))
}
