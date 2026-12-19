-- Secrétariat : déplacer et régulariser les demandes de virement.
--
-- 1. Journal dédié aux demandes de virement (une demande en attente n'a pas
--    encore de booking, le journal rdv_booking_action_history ne convient pas).
-- 2. move_rdv_bank_booking_request : déplace le créneau bloqué d'une demande
--    en attente, avec les mêmes garde-fous que la réservation (RDV confirmés,
--    autres demandes, créneaux proposés, marges), idempotent.
-- 3. regularize_rdv_bank_booking_request : confirme un virement à sa date
--    réelle de réception, refuse tout double encaissement probable et peut
--    rattacher le RDV à un événement Google existant (créé à la main).
--
-- Accès : service_role uniquement (appel via api/rdv-admin après contrôle).

create table if not exists public.rdv_bank_request_actions (
  id uuid primary key default gen_random_uuid(),
  practitioner_id uuid not null references public.booking_practitioners(id),
  request_id uuid not null references public.rdv_bank_booking_requests(id),
  actor_id uuid not null,
  operation text not null check (operation in ('move', 'regularize')),
  idempotency_key text not null check (char_length(idempotency_key) between 8 and 160),
  previous_starts_at timestamptz,
  next_starts_at timestamptz,
  received_at timestamptz,
  attached_google_event_id text,
  note text check (note is null or char_length(note) <= 500),
  result jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (actor_id, idempotency_key)
);
alter table public.rdv_bank_request_actions enable row level security;
revoke all on public.rdv_bank_request_actions from public, anon, authenticated;
create index if not exists idx_rdv_bank_request_actions_request
  on public.rdv_bank_request_actions (request_id, created_at desc);

create or replace function public.move_rdv_bank_booking_request(
  p_actor uuid, p_request_id uuid, p_starts_at timestamptz, p_ends_at timestamptz,
  p_idempotency_key text, p_note text default null
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_owner uuid; v_bank public.rdv_bank_booking_requests; v_hold public.rdv_booking_holds;
  v_service public.booking_services; v_prior public.rdv_bank_request_actions;
  v_before interval; v_after interval; v_result jsonb;
begin
  select h.practitioner_id into v_owner from public.rdv_bank_booking_requests r
    join public.rdv_booking_holds h on h.id = r.hold_id where r.id = p_request_id;
  if v_owner is null then return jsonb_build_object('ok', false, 'error', 'request_not_found'); end if;
  if not exists (select 1 from public.booking_practitioners where id = v_owner and owner_id = p_actor)
    then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  perform pg_advisory_xact_lock(hashtext(v_owner::text));

  select * into v_prior from public.rdv_bank_request_actions
    where actor_id = p_actor and idempotency_key = p_idempotency_key;
  if found then
    if v_prior.request_id <> p_request_id or v_prior.operation <> 'move' or v_prior.next_starts_at <> p_starts_at
      then return jsonb_build_object('ok', false, 'error', 'idempotency_conflict'); end if;
    return v_prior.result || jsonb_build_object('idempotent', true);
  end if;

  select * into v_bank from public.rdv_bank_booking_requests where id = p_request_id for update;
  select * into v_hold from public.rdv_booking_holds where id = v_bank.hold_id for update;
  if v_bank.status <> 'pending' or v_hold.status <> 'payment_pending'
    then return jsonb_build_object('ok', false, 'error', 'request_not_pending'); end if;
  if p_starts_at is null or p_starts_at <= now()
    then return jsonb_build_object('ok', false, 'error', 'slot_in_past'); end if;

  select * into v_service from public.booking_services where id = v_hold.service_id;
  if p_ends_at is distinct from p_starts_at + make_interval(mins => v_service.duration_min)
    then return jsonb_build_object('ok', false, 'error', 'invalid_duration'); end if;

  select make_interval(mins => coalesce(buffer_before_min, 0)), make_interval(mins => coalesce(buffer_after_min, 0))
    into v_before, v_after from public.booking_practitioners where id = v_owner;
  if exists (select 1 from public.bookings b where b.practitioner_id = v_owner and b.status = 'confirmed'
      and b.starts_at - v_before < p_ends_at + v_after and b.ends_at + v_after > p_starts_at - v_before)
    then return jsonb_build_object('ok', false, 'error', 'booking_busy'); end if;
  if exists (select 1 from public.rdv_booking_holds h where h.practitioner_id = v_owner and h.id <> v_hold.id
      and (h.status in ('payment_capturing', 'payment_captured') or (h.status = 'payment_pending' and h.expires_at > now()))
      and h.starts_at - v_before < p_ends_at + v_after and h.ends_at + v_after > p_starts_at - v_before)
    then return jsonb_build_object('ok', false, 'error', 'payment_busy'); end if;
  if exists (select 1 from public.booking_slot_offers o where o.practitioner_id = v_owner
      and o.status = 'open' and o.expires_at > now()
      and o.starts_at - v_before < p_ends_at + v_after and o.ends_at + v_after > p_starts_at - v_before)
    then return jsonb_build_object('ok', false, 'error', 'slot_offered'); end if;

  update public.rdv_booking_holds
    set starts_at = p_starts_at, ends_at = p_ends_at, updated_at = now(),
        google_sync_status = case when google_event_id is not null then 'pending' else google_sync_status end,
        google_sync_updated_at = now()
    where id = v_hold.id;
  update public.rdv_bank_booking_requests set updated_at = now() where id = v_bank.id;

  v_result := jsonb_build_object('ok', true, 'request_id', v_bank.id, 'hold_id', v_hold.id,
    'previous_starts_at', v_hold.starts_at, 'starts_at', p_starts_at, 'ends_at', p_ends_at,
    'google_event_id', v_hold.google_event_id);
  insert into public.rdv_bank_request_actions (practitioner_id, request_id, actor_id, operation,
    idempotency_key, previous_starts_at, next_starts_at, note, result)
  values (v_owner, v_bank.id, p_actor, 'move', p_idempotency_key, v_hold.starts_at, p_starts_at,
    nullif(left(trim(coalesce(p_note, '')), 500), ''), v_result);
  return v_result;
end; $$;

create or replace function public.regularize_rdv_bank_booking_request(
  p_actor uuid, p_request_id uuid, p_received_at timestamptz,
  p_idempotency_key text, p_google_event_id text default null, p_note text default null
) returns jsonb language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_owner uuid; v_bank public.rdv_bank_booking_requests; v_hold public.rdv_booking_holds;
  v_prior public.rdv_bank_request_actions; v_confirm jsonb; v_result jsonb; v_event text;
begin
  select h.practitioner_id into v_owner from public.rdv_bank_booking_requests r
    join public.rdv_booking_holds h on h.id = r.hold_id where r.id = p_request_id;
  if v_owner is null then return jsonb_build_object('ok', false, 'error', 'request_not_found'); end if;
  if not exists (select 1 from public.booking_practitioners where id = v_owner and owner_id = p_actor)
    then return jsonb_build_object('ok', false, 'error', 'forbidden'); end if;
  perform pg_advisory_xact_lock(hashtext(v_owner::text));

  select * into v_prior from public.rdv_bank_request_actions
    where actor_id = p_actor and idempotency_key = p_idempotency_key;
  if found then
    if v_prior.request_id <> p_request_id or v_prior.operation <> 'regularize'
      then return jsonb_build_object('ok', false, 'error', 'idempotency_conflict'); end if;
    return v_prior.result || jsonb_build_object('idempotent', true);
  end if;

  v_event := nullif(trim(coalesce(p_google_event_id, '')), '');
  if v_event is not null and (char_length(v_event) > 1024 or v_event !~ '^[A-Za-z0-9_-]+$')
    then return jsonb_build_object('ok', false, 'error', 'invalid_google_event_id'); end if;

  select * into v_bank from public.rdv_bank_booking_requests where id = p_request_id for update;
  select * into v_hold from public.rdv_booking_holds where id = v_bank.hold_id for update;
  if v_bank.status <> 'pending' then return jsonb_build_object('ok', false, 'error', 'request_not_pending'); end if;

  -- Anti double encaissement : aucun encaissement déjà enregistré pour ce
  -- client sur ce créneau, quelle que soit sa source (PayPal, caisse, virement).
  if exists (select 1 from public.rdv_financial_entries f where f.practitioner_id = v_owner
      and f.direction = 'income' and lower(f.customer_email) = lower(v_hold.customer_email)
      and f.appointment_starts_at = v_hold.starts_at)
    then return jsonb_build_object('ok', false, 'error', 'possible_double_payment'); end if;
  if exists (select 1 from public.bookings b where b.practitioner_id = v_owner and b.status = 'confirmed'
      and lower(b.customer_email) = lower(v_hold.customer_email) and b.starts_at = v_hold.starts_at)
    then return jsonb_build_object('ok', false, 'error', 'booking_already_exists'); end if;
  if v_event is not null and exists (select 1 from public.bookings b where b.google_event_id = v_event)
    then return jsonb_build_object('ok', false, 'error', 'google_event_already_linked'); end if;

  v_confirm := public.confirm_rdv_bank_booking_request(p_actor, p_request_id, p_received_at);
  if not coalesce((v_confirm ->> 'ok')::boolean, false) then return v_confirm; end if;
  if v_event is not null then
    update public.bookings set google_event_id = v_event where id = (v_confirm ->> 'booking_id')::uuid;
  end if;

  v_result := v_confirm || jsonb_build_object('received_at', p_received_at, 'attached_google_event_id', v_event,
    'provisional_google_event_id', v_hold.google_event_id, 'hold_id', v_hold.id);
  insert into public.rdv_bank_request_actions (practitioner_id, request_id, actor_id, operation,
    idempotency_key, previous_starts_at, received_at, attached_google_event_id, note, result)
  values (v_owner, v_bank.id, p_actor, 'regularize', p_idempotency_key, v_hold.starts_at, p_received_at,
    v_event, nullif(left(trim(coalesce(p_note, '')), 500), ''), v_result);
  return v_result;
end; $$;

revoke all on function public.move_rdv_bank_booking_request(uuid, uuid, timestamptz, timestamptz, text, text) from public, anon, authenticated;
grant execute on function public.move_rdv_bank_booking_request(uuid, uuid, timestamptz, timestamptz, text, text) to service_role;
revoke all on function public.regularize_rdv_bank_booking_request(uuid, uuid, timestamptz, text, text, text) from public, anon, authenticated;
grant execute on function public.regularize_rdv_bank_booking_request(uuid, uuid, timestamptz, text, text, text) to service_role;
