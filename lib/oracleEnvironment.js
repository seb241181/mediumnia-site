export function oracleEnvironment(env){
  if(env.SUPABASE_URL!==env.VITE_SUPABASE_URL)return null
  if(env.VERCEL_ENV==='preview'&&env.SUPABASE_URL==='https://wnbwhnqiulsdjcvkuwos.supabase.co'&&
     env.PAYPAL_ENV==='sandbox'&&/^https:\/\/mediumia-lumia-test-[a-z0-9-]+\.vercel\.app$/.test(oracleOrigin(env)))return 'sandbox'
  if(env.VERCEL_ENV==='production'&&env.SUPABASE_URL==='https://uotkpygeqqnekpolezts.supabase.co'&&
     env.PAYPAL_ENV==='live'&&env.PAYPAL_ORACLE_LIVE_APPROVED==='true'&&!env.ORACLE_CHECKOUT_TEST_ORIGIN&&
     env.VERCEL_PROJECT_PRODUCTION_URL==='mediumia.fr')return 'live'
  return null
}
export function oracleOrigin(env){
  return env.VERCEL_ENV==='production'?'https://mediumia.fr':env.ORACLE_CHECKOUT_TEST_ORIGIN||(env.VERCEL_URL?'https://'+env.VERCEL_URL:'')
}
