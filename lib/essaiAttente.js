/* global process */
// TEMPORAIRE, branche codex/brevo-campaign-test uniquement. Ne jamais fusionner.
// Joue la tâche du matin sur la base TEST. mode=perdue : l’e-mail part, puis coupure avant de le noter.
// mode=refus : Brevo refuse. mode=journal&tag= : que dit le journal de Brevo ?
import { createHash } from "node:crypto"
import { sendWaitingLinks } from "./campaigns.js"
import { readBrevoLog } from "./brevoEmail.js"
import { getSupabaseAdmin } from "./supabaseAdmin.js"

export async function essaiAttente(req, res) {
  res.setHeader("Cache-Control", "no-store")
  const test = process.env.VERCEL_ENV === "preview" && process.env.VERCEL_GIT_COMMIT_REF === "codex/brevo-campaign-test" && String(process.env.SUPABASE_URL).includes("wnbwhnqiulsdjcvkuwos")
  if (!test || createHash("sha256").update(String(req.query.k)).digest("hex") !== "e76f468bbd4206c97190bba95479172efd9e2e754efbddb25d3649e4acede2dd") return res.status(404).end()
  const { mode, tag } = req.query
  if (mode === "version") return res.status(200).json({ v: 4 })
  if (mode === "journal") { const answer = await readBrevoLog({ since: req.query.depuis }); return res.status(200).json(String(tag).split(",").map((t) => answer(t, req.query.depuis))) }
  const db = getSupabaseAdmin()
  // Coupure juste après l'envoi : le résultat n'est jamais noté en base.
  const cut = new Proxy(db, { get: (target, key) => (key === "rpc" ? (name, args) => (name === "mediumia_campaign_wait_done" ? Promise.resolve({ data: null, error: null }) : target.rpc(name, args)) : typeof target[key] === "function" ? target[key].bind(target) : target[key]) })
  // Coupure juste AVANT l'envoi : réservé, rien n'est parti.
  if (mode === "avant") return res.status(200).json(await sendWaitingLinks(cut, { send: async () => ({ status: "sent" }) }))
  if (mode === "refus") return res.status(200).json(await sendWaitingLinks(db, { send: async () => ({ status: "error", httpStatus: 400 }) }))
  return res.status(200).json(await sendWaitingLinks(mode === "perdue" ? cut : db))
}
