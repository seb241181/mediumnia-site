-- Secrétariat : rattacher un événement Google Agenda existant (créé à la
-- main) à un rendez-vous MediumIA qui n'en a pas. L'événement Google n'est
-- jamais modifié : on enregistre seulement son identifiant sur le rendez-vous,
-- ce qui évite qu'une synchronisation en crée un second (doublon).
--
-- Garde-fous : propriétaire uniquement ; rendez-vous confirmé, MediumIA ou
-- manuel, sans événement déjà lié ; version attendue (updated_at) ;
-- identifiant valide, jamais un événement provisoire de virement (mdiabk…) ;
-- un même événement ne peut être lié qu'à un seul rendez-vous ; idempotence.

create table if not exists public.rdv_google_event_links (
  id uuid primary key default gen_random_uuid(),
  practitioner_id uuid not null references public.booking_practitioners(id),
  booking_id uuid not null references public.bookings(id),
  actor_id uuid not null,
  google_event_id text not null,
  idempotency_key text not null check (idempotency_key ~ '^[A-Za-z0-9_.:-]{8,160}$'),
  forced_time_mismatch boolean not null default false,
  result jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (actor_id, idempotency_key)
);
alter table public.rdv_google_event_links enable row level security;
revoke all on public.rdv_google_event_links from public, anon, authenticated;

create or replace function public.rdv_admin_attach_google_event(
  p_owner_id uuid,
  p_booking_id uuid,
  p_expected_updated_at timestamptz,
  p_google_event_id text,
  p_idempotency_key text,
  p_forced_time_mismatch boolean default false
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_booking public.bookings;
  v_prior public.rdv_google_event_links;
  v_event text := trim(coalesce(p_google_event_id, ''));
  v_result jsonb;
begin
  if p_owner_id is null or p_booking_id is null or p_expected_updated_at is null
     or coalesce(p_idempotency_key, '') !~ '^[A-Za-z0-9_.:-]{8,160}$' then
    return jsonb_build_object('ok', false, 'error', 'invalid_request');
  end if;
  if v_event !~ '^[A-Za-z0-9_-]+$' or char_length(v_event) not between 5 and 1024 then
    return jsonb_build_object('ok', false, 'error', 'invalid_google_event_id');
  end if;
  if v_event like 'mdiabk%' then
    return jsonb_build_object('ok', false, 'error', 'provisional_event_not_attachable');
  end if;

  select * into v_booking from public.bookings where id = p_booking_id;
  if not found then return jsonb_build_object('ok', false, 'error', 'booking_not_found'); end if;
  if not exists (select 1 from public.booking_practitioners where id = v_booking.practitioner_id and owner_id = p_owner_id) then
    return jsonb_build_object('ok', false, 'error', 'forbidden');
  end if;
  perform pg_advisory_xact_lock(hashtext(v_booking.practitioner_id::text));

  select * into v_prior from public.rdv_google_event_links
    where actor_id = p_owner_id and idempotency_key = p_idempotency_key;
  if found then
    if v_prior.booking_id <> p_booking_id or v_prior.google_event_id <> v_event then
      return jsonb_build_object('ok', false, 'error', 'idempotency_conflict');
    end if;
    return v_prior.result || jsonb_build_object('idempotent', true);
  end if;

  select * into v_booking from public.bookings where id = p_booking_id for update;
  if v_booking.status <> 'confirmed' or v_booking.booking_source not in ('mediumia', 'manual') then
    return jsonb_build_object('ok', false, 'error', 'booking_not_attachable');
  end if;
  if v_booking.google_event_id is not null then
    return jsonb_build_object('ok', false, 'error', 'booking_already_linked');
  end if;
  if v_booking.updated_at is distinct from p_expected_updated_at then
    return jsonb_build_object('ok', false, 'error', 'booking_changed');
  end if;
  if exists (select 1 from public.bookings b where b.google_event_id = v_event) then
    return jsonb_build_object('ok', false, 'error', 'google_event_already_linked');
  end if;
  if exists (select 1 from public.rdv_booking_holds h where h.google_event_id = v_event) then
    return jsonb_build_object('ok', false, 'error', 'provisional_event_not_attachable');
  end if;
  -- Virement : la promotion de l'événement jaune est en cours ou à reprendre.
  if exists (select 1 from public.rdv_booking_holds h
      where h.converted_booking_id = v_booking.id and h.google_event_id is not null
        and h.google_sync_status in ('pending', 'retry')) then
    return jsonb_build_object('ok', false, 'error', 'google_sync_pending');
  end if;
  if exists (select 1 from public.rdv_calendar_sync_jobs j
      where j.booking_id = v_booking.id and j.status in ('pending', 'running', 'retry', 'review')) then
    return jsonb_build_object('ok', false, 'error', 'google_sync_pending');
  end if;

  update public.bookings set google_event_id = v_event where id = v_booking.id;

  v_result := jsonb_build_object('ok', true, 'booking_id', v_booking.id, 'google_event_id', v_event,
    'forced_time_mismatch', coalesce(p_forced_time_mismatch, false));
  insert into public.rdv_google_event_links (practitioner_id, booking_id, actor_id, google_event_id,
    idempotency_key, forced_time_mismatch, result)
  values (v_booking.practitioner_id, v_booking.id, p_owner_id, v_event, p_idempotency_key,
    coalesce(p_forced_time_mismatch, false), v_result);
  return v_result;
end; $$;

revoke all on function public.rdv_admin_attach_google_event(uuid, uuid, timestamptz, text, text, boolean) from public, anon, authenticated;
grant execute on function public.rdv_admin_attach_google_event(uuid, uuid, timestamptz, text, text, boolean) to service_role;
