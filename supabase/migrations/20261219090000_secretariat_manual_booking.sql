-- Secrétariat : création manuelle d'un rendez-vous (rendez-vous pris au
-- téléphone, en cabinet, etc.).
--
-- Garde-fous (en base, sous le verrou praticien partagé avec le checkout) :
--   * propriétaire du praticien uniquement ; prestation du même praticien ;
--   * durée exacte de la prestation, créneau futur (≤ 370 jours) ;
--   * jamais par-dessus un rendez-vous confirmé, un paiement en cours
--     (PayPal / virement en attente) ou un créneau déjà proposé (buffers inclus) ;
--   * pas de doublon : même client (e-mail) et même heure → refus ;
--   * idempotence : même clé → même résultat, clé réutilisée autrement → conflit.
-- Les règles d'horaires (jour fermé, hors plage…) et Google Agenda sont
-- contrôlées côté API et peuvent être forcées par le propriétaire.
-- booking_source = 'manual' : aucune exigence d'arrhes, aucun envoi automatique.

create table if not exists public.rdv_manual_booking_actions (
  id uuid primary key default gen_random_uuid(),
  practitioner_id uuid not null references public.booking_practitioners(id),
  booking_id uuid references public.bookings(id),
  actor_id uuid not null,
  idempotency_key text not null check (idempotency_key ~ '^[A-Za-z0-9_.:-]{8,160}$'),
  fingerprint text not null,
  note text check (note is null or char_length(note) <= 500),
  result jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now(),
  unique (actor_id, idempotency_key)
);
alter table public.rdv_manual_booking_actions enable row level security;
revoke all on public.rdv_manual_booking_actions from public, anon, authenticated;

create or replace function public.rdv_admin_create_manual_booking(
  p_owner_id uuid,
  p_practitioner_id uuid,
  p_service_id uuid,
  p_starts_at timestamptz,
  p_first_name text,
  p_last_name text,
  p_email text,
  p_phone text,
  p_message text,
  p_modality text,
  p_video_channel text,
  p_idempotency_key text,
  p_note text default null
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_service public.booking_services;
  v_prior public.rdv_manual_booking_actions;
  v_before interval;
  v_after interval;
  v_ends timestamptz;
  v_email text := lower(trim(coalesce(p_email, '')));
  v_first text := trim(coalesce(p_first_name, ''));
  v_last text := trim(coalesce(p_last_name, ''));
  v_phone text := nullif(trim(coalesce(p_phone, '')), '');
  v_modality text := nullif(trim(coalesce(p_modality, '')), '');
  v_channel text := nullif(trim(coalesce(p_video_channel, '')), '');
  v_fp text;
  v_booking_id uuid;
  v_result jsonb;
begin
  if p_owner_id is null or p_practitioner_id is null or p_service_id is null or p_starts_at is null
     or coalesce(p_idempotency_key, '') !~ '^[A-Za-z0-9_.:-]{8,160}$' then
    return jsonb_build_object('ok', false, 'error', 'invalid_request');
  end if;
  if char_length(v_first) not between 1 and 80 or char_length(v_last) not between 1 and 80 then
    return jsonb_build_object('ok', false, 'error', 'invalid_customer_name');
  end if;
  if v_email !~ '^[^@\s]+@[^@\s]+\.[^@\s]+$' or char_length(v_email) > 254 then
    return jsonb_build_object('ok', false, 'error', 'invalid_customer_email');
  end if;
  if v_phone is not null and char_length(v_phone) > 40 then
    return jsonb_build_object('ok', false, 'error', 'invalid_customer_phone');
  end if;
  if v_modality is not null and v_modality not in ('video', 'in-person') then
    return jsonb_build_object('ok', false, 'error', 'invalid_modality');
  end if;
  if v_channel is not null and (v_modality is distinct from 'video' or v_channel not in ('whatsapp', 'facetime', 'a_preciser')) then
    return jsonb_build_object('ok', false, 'error', 'invalid_video_channel');
  end if;

  if not exists (select 1 from public.booking_practitioners where id = p_practitioner_id and owner_id = p_owner_id) then
    return jsonb_build_object('ok', false, 'error', 'forbidden');
  end if;

  v_fp := concat_ws('|', p_practitioner_id, p_service_id, p_starts_at, v_email);
  perform pg_advisory_xact_lock(hashtext(p_practitioner_id::text));

  select * into v_prior from public.rdv_manual_booking_actions
    where actor_id = p_owner_id and idempotency_key = p_idempotency_key;
  if found then
    if v_prior.fingerprint <> v_fp then
      return jsonb_build_object('ok', false, 'error', 'idempotency_conflict');
    end if;
    return v_prior.result || jsonb_build_object('idempotent', true);
  end if;

  if p_starts_at <= clock_timestamp() or p_starts_at > clock_timestamp() + interval '370 days' then
    return jsonb_build_object('ok', false, 'error', 'invalid_target_time');
  end if;

  select * into v_service from public.booking_services
    where id = p_service_id and practitioner_id = p_practitioner_id;
  if not found or coalesce(v_service.duration_min, 0) not between 1 and 600 then
    return jsonb_build_object('ok', false, 'error', 'service_not_found');
  end if;
  v_ends := p_starts_at + make_interval(mins => v_service.duration_min);
  if (v_ends at time zone 'Europe/Paris')::date <> (p_starts_at at time zone 'Europe/Paris')::date then
    return jsonb_build_object('ok', false, 'error', 'invalid_service_duration');
  end if;

  select make_interval(mins => coalesce(buffer_before_min, 0)), make_interval(mins => coalesce(buffer_after_min, 0))
    into v_before, v_after from public.booking_practitioners where id = p_practitioner_id;

  if exists (select 1 from public.bookings b where b.practitioner_id = p_practitioner_id
      and b.status = 'confirmed' and lower(b.customer_email) = v_email and b.starts_at = p_starts_at) then
    return jsonb_build_object('ok', false, 'error', 'duplicate_booking');
  end if;
  if exists (select 1 from public.bookings b where b.practitioner_id = p_practitioner_id and b.status = 'confirmed'
      and b.starts_at - v_before < v_ends + v_after and b.ends_at + v_after > p_starts_at - v_before) then
    return jsonb_build_object('ok', false, 'error', 'booking_busy');
  end if;
  if exists (select 1 from public.rdv_booking_holds h where h.practitioner_id = p_practitioner_id
      and (h.status in ('payment_capturing', 'payment_captured') or (h.status = 'payment_pending' and h.expires_at > now()))
      and h.starts_at - v_before < v_ends + v_after and h.ends_at + v_after > p_starts_at - v_before) then
    return jsonb_build_object('ok', false, 'error', 'payment_busy');
  end if;
  if exists (select 1 from public.booking_slot_offers o where o.practitioner_id = p_practitioner_id
      and o.status = 'open' and o.expires_at > now()
      and o.starts_at - v_before < v_ends + v_after and o.ends_at + v_after > p_starts_at - v_before) then
    return jsonb_build_object('ok', false, 'error', 'slot_offered');
  end if;

  insert into public.bookings (
    practitioner_id, service_id, starts_at, ends_at, timezone,
    customer_first_name, customer_last_name, customer_email, customer_phone, customer_message,
    status, booking_source, booked_price_cents, modality, video_channel
  ) values (
    p_practitioner_id, p_service_id, p_starts_at, v_ends, 'Europe/Paris',
    v_first, v_last, v_email, v_phone, nullif(left(trim(coalesce(p_message, '')), 2000), ''),
    'confirmed', 'manual', nullif(v_service.price_cents, 0), v_modality, v_channel
  ) returning id into v_booking_id;

  v_result := jsonb_build_object('ok', true, 'booking_id', v_booking_id,
    'starts_at', p_starts_at, 'ends_at', v_ends, 'google_sync', 'pending');
  insert into public.rdv_manual_booking_actions (practitioner_id, booking_id, actor_id, idempotency_key, fingerprint, note, result)
  values (p_practitioner_id, v_booking_id, p_owner_id, p_idempotency_key, v_fp,
    nullif(left(trim(coalesce(p_note, '')), 500), ''), v_result);
  return v_result;
end; $$;

revoke all on function public.rdv_admin_create_manual_booking(uuid, uuid, uuid, timestamptz, text, text, text, text, text, text, text, text, text) from public, anon, authenticated;
grant execute on function public.rdv_admin_create_manual_booking(uuid, uuid, uuid, timestamptz, text, text, text, text, text, text, text, text, text) to service_role;
