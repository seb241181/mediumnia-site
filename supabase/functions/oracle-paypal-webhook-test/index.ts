// Webhook PayPal Oracle — TEST et Sandbox uniquement. Voir lib/oracleWebhookTestEdge.js.
// Sans jeton Supabase (PayPal n'en a pas) : la signature PayPal est obligatoire.
// À supprimer avec le webhook Sandbox une fois la recette terminée.
import "jsr:@supabase/functions-js@2.119.0/edge-runtime.d.ts";
import "./process.ts";
import { createClient } from "npm:@supabase/supabase-js@2.116.0";
import { createOracleWebhookTestHandler } from "../../../lib/oracleWebhookTestEdge.js";

const env = Deno.env.toObject();
const db = env.SUPABASE_URL && env.SUPABASE_SERVICE_ROLE_KEY
  ? createClient(env.SUPABASE_URL, env.SUPABASE_SERVICE_ROLE_KEY, { auth: { persistSession: false } })
  : null;

Deno.serve(createOracleWebhookTestHandler({ env, db }));
