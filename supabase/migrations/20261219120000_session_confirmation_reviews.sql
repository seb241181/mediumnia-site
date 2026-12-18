-- Confirmation des séances et demandes d'avis sans doublon.
--
-- 1. Les rendez-vous saisis par le secrétariat (booking_source = 'manual')
--    peuvent être confirmés « effectuée » / « à reporter » comme ceux de
--    MediumIA. Reservio reste exclu. Seule la condition de source change.
-- 2. Une séance dont le client a déjà reçu une demande d'avis récente (autre
--    séance) est marquée traitée sans e-mail : review_request_skip_reason.

alter table public.bookings
  add column if not exists review_request_skip_reason text
  check (review_request_skip_reason is null or review_request_skip_reason in ('recent_request_same_client'));

do $$
declare
  v_def text;
  v_new text;
begin
  select pg_get_functiondef('public.rdv_set_session_outcome(uuid, uuid, text, timestamptz)'::regprocedure) into v_def;
  v_new := replace(v_def,
    $q$v_booking.booking_source <> 'mediumia'$q$,
    $q$v_booking.booking_source NOT IN ('mediumia', 'manual')$q$);
  if v_new = v_def and position($q$NOT IN ('mediumia', 'manual')$q$ in v_def) = 0 then
    raise exception 'rdv_set_session_outcome: condition introuvable';
  end if;
  execute v_new;
end $$;

-- Réservation atomique d'une demande d'avis : vérification « déjà demandé à
-- ce client » et réservation de la séance dans la même transaction, sous un
-- verrou par praticien + e-mail normalisé (deux exécutions concurrentes de la
-- tâche quotidienne ne peuvent pas envoyer deux demandes au même client).
-- Mêmes conditions que la réservation normale (confirmé, effectuée, même
-- fin de séance, non traitée) : une séance déplacée entre-temps n'est jamais
-- marquée traitée.
create or replace function public.rdv_claim_review_request(
  p_booking_id uuid,
  p_ends_at timestamptz,
  p_now timestamptz default now()
) returns text
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_booking public.bookings;
  v_email text;
begin
  select * into v_booking from public.bookings where id = p_booking_id;
  if not found then return 'not_eligible'; end if;
  v_email := lower(trim(coalesce(v_booking.customer_email, '')));
  if v_email = '' then return 'not_eligible'; end if;
  perform pg_advisory_xact_lock(hashtext('rdv-review:' || v_booking.practitioner_id::text || ':' || v_email));

  select * into v_booking from public.bookings where id = p_booking_id for update;
  if v_booking.status <> 'confirmed' or v_booking.session_outcome <> 'completed'
     or v_booking.ends_at is distinct from p_ends_at or v_booking.review_request_sent_at is not null then
    return 'not_eligible';
  end if;

  if exists (select 1 from public.bookings b
      where b.practitioner_id = v_booking.practitioner_id and b.id <> v_booking.id
        and lower(trim(b.customer_email)) = v_email
        and b.review_request_sent_at is not null and b.review_request_skip_reason is null
        and b.review_request_sent_at >= p_now - interval '365 days') then
    update public.bookings set review_request_sent_at = p_now, review_request_skip_reason = 'recent_request_same_client'
      where id = v_booking.id;
    return 'skipped';
  end if;

  -- Envoi réel : la marque d'un éventuel ancien « doublon évité » est effacée.
  update public.bookings set review_request_sent_at = p_now, review_request_skip_reason = null where id = v_booking.id;
  return 'claimed';
end; $$;

revoke all on function public.rdv_claim_review_request(uuid, timestamptz, timestamptz) from public, anon, authenticated;
grant execute on function public.rdv_claim_review_request(uuid, timestamptz, timestamptz) to service_role;
