/* global process */
// TEMPORAIRE, branche codex/brevo-campaign-test uniquement. Ne jamais fusionner.
// Joue la tâche du matin sur la base TEST. mode=perdue : l’e-mail part, sa réponse est perdue.
// mode=refus : Brevo refuse. mode=journal&tag= : que dit le journal de Brevo ?
import { createHash } from "node:crypto"
import { sendWaitingLinks } from "./campaigns.js"
import { brevoAccepted, sendPromotion } from "./brevoEmail.js"
import { getSupabaseAdmin } from "./supabaseAdmin.js"

export async function essaiAttente(req, res) {
  res.setHeader("Cache-Control", "no-store")
  const test = process.env.VERCEL_ENV === "preview" && process.env.VERCEL_GIT_COMMIT_REF === "codex/brevo-campaign-test" && String(process.env.SUPABASE_URL).includes("wnbwhnqiulsdjcvkuwos")
  if (!test || createHash("sha256").update(String(req.query.k)).digest("hex") !== "45ba51c11eed89207c259327405f9209adac88502544a9e72e739b3df4500f67") return res.status(404).end()
  const { mode, tag } = req.query
  if (mode === "journal") return res.status(200).json({ accepted: await brevoAccepted(String(tag)) })
  const send = mode === "perdue" ? async (mail, provider) => { await sendPromotion(mail, provider); return { status: "error", uncertain: true } }
    : mode === "refus" ? async () => ({ status: "error", httpStatus: 400 }) : sendPromotion
  return res.status(200).json(await sendWaitingLinks(getSupabaseAdmin(), { send }))
}
