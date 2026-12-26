/* global process */
// La suite tourne aussi pendant les mises en ligne, avec les vrais réglages : on les
// retire avant le premier test. Aucun test ne peut donc lire, écrire ou envoyer en vrai.
const SECRETS = /^(SUPABASE_|VITE_SUPABASE_|NEXT_PUBLIC_SUPABASE_|RESEND_|PAYPAL_|VITE_PAYPAL_|GOOGLE_|OPENAI_|ANTHROPIC_|CLAUDE_|CLE_API_|LUMIA_|ORACLE_|BOOKING_|EMAIL_QUESTIONS_|MARKETING_|CRON_|CALENDAR_|MEDIUMIA_|RDV_|TRIAL_|GUARDIAN_|AVAILABILITY_|VERCEL_)/
for (const key of Object.keys(process.env)) if (SECRETS.test(key)) delete process.env[key]
