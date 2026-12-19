-- Synchronisation Google Agenda des demandes de virement (`rdv_booking_holds`).
--
-- Dès la demande déposée, un événement Google provisoire est créé en couleur
-- JAUNE BANANE (colorId 5) avec le titre « [Virement en attente] Prénom Nom ».
-- À la validation (`confirm_rdv_bank_booking_request`), le MÊME événement est
-- transformé en événement définitif (couleur neutre, titre service, description
-- complète). À l'annulation, le même événement est supprimé.
--
-- Aucune expiration automatique n'est ajoutée : les demandes de virement
-- restent persistantes jusqu'à validation ou annulation explicite.
--
-- Colonnes ajoutées :
--  - google_event_id            : identifiant de l'événement Google (NULL = aucun)
--  - google_sync_status         : pending | synced | retry | review | cancelled
--  - google_sync_error          : code texte court du dernier échec Google
--  - google_sync_attempt_count  : incrémenté à chaque essai (observabilité)
--  - google_sync_updated_at     : horodatage de la dernière mise à jour
--
-- Droits inchangés (RLS déjà en place sur rdv_booking_holds, écriture
-- réservée à service_role via les RPC existantes).

ALTER TABLE public.rdv_booking_holds
  ADD COLUMN IF NOT EXISTS google_event_id TEXT,
  ADD COLUMN IF NOT EXISTS google_sync_status TEXT,
  ADD COLUMN IF NOT EXISTS google_sync_error TEXT,
  ADD COLUMN IF NOT EXISTS google_sync_attempt_count INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS google_sync_updated_at TIMESTAMPTZ;

DO $$ BEGIN
  ALTER TABLE public.rdv_booking_holds
    ADD CONSTRAINT rdv_booking_holds_google_event_id_check
    CHECK (google_event_id IS NULL OR (char_length(google_event_id) BETWEEN 1 AND 1024));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE public.rdv_booking_holds
    ADD CONSTRAINT rdv_booking_holds_google_sync_status_check
    CHECK (google_sync_status IS NULL
      OR google_sync_status IN ('pending','synced','retry','review','cancelled'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
  ALTER TABLE public.rdv_booking_holds
    ADD CONSTRAINT rdv_booking_holds_google_sync_attempt_count_check
    CHECK (google_sync_attempt_count >= 0);
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- Index partiel : retrouver rapidement les holds dont la synchro Google est
-- à rejouer (status = pending | retry) sans scanner toute la table.
CREATE INDEX IF NOT EXISTS idx_rdv_booking_holds_google_sync_pending
  ON public.rdv_booking_holds (google_sync_updated_at)
  WHERE google_sync_status IN ('pending','retry');

-- Unicité : au plus un hold pour un même google_event_id (évite tout doublon).
CREATE UNIQUE INDEX IF NOT EXISTS uq_rdv_booking_holds_google_event_id
  ON public.rdv_booking_holds (google_event_id)
  WHERE google_event_id IS NOT NULL;
