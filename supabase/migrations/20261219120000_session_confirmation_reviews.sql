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
