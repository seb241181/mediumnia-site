/* global process */
// TEMPORAIRE, branche codex/brevo-campaign-test uniquement. Ne jamais fusionner.
// Joue la tâche du matin de la liste d’attente, sur la base TEST seulement.
// Relancé après correction de la clé TEST.
import { createHash } from "node:crypto"
import { sendWaitingLinks } from "./campaigns.js"
import { getSupabaseAdmin } from "./supabaseAdmin.js"

export async function essaiAttente(req, res) {
  res.setHeader("Cache-Control", "no-store")
  const test = process.env.VERCEL_ENV === "preview" && process.env.VERCEL_GIT_COMMIT_REF === "codex/brevo-campaign-test" && String(process.env.SUPABASE_URL).includes("wnbwhnqiulsdjcvkuwos")
  if (!test || createHash("sha256").update(String(req.query.k)).digest("hex") !== "5ca65d9bd476fd5c9c7c5368be0bee4aea47fa15d4e112f2ebe75cf818ae9088") return res.status(404).end()
  return res.status(200).json(await sendWaitingLinks(getSupabaseAdmin()))
}
