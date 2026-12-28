-- Ticket 347 : suivi unifié des rendez-vous à encaisser (MediumIA, Google
-- Agenda, Reservio).
--
-- 1. rdv_collection_items : ce que l'agenda Google ne sait pas dire d'un
--    rendez-vous (tarif convenu, déplacement, séance offerte, non effectuée,
--    événement personnel, règlement déjà saisi à rapprocher). Aucune écriture
--    comptable ici : la recette reste rdv_financial_entries, seule.
-- 2. rdv_collection_pay : enregistre un encaissement sous verrou. Deux
--    téléphones, un double clic ou une reprise réseau ne peuvent pas créer
--    deux recettes ni dépasser le montant convenu.
-- 3. rdv_collection_decide : pose ou retire une décision, réversible.
--
-- Additive : aucune table, colonne, écriture ou donnée existante n'est modifiée.

create table if not exists public.rdv_collection_items (
  id uuid primary key default gen_random_uuid(),
  practitioner_id uuid not null references public.booking_practitioners(id),
  -- Même forme que rdv_financial_entries.external_booking_ref.
  event_ref text check (event_ref ~ '^google-calendar:[A-Za-z0-9_-]+$' and char_length(event_ref) between 21 and 1040),
  booking_id uuid unique references public.bookings(id),
  decision text check (decision in ('appointment', 'offered', 'not_done', 'not_appointment', 'settled_elsewhere')),
  linked_entry_id uuid unique references public.rdv_financial_entries(id),
  agreed_total_cents integer check (agreed_total_cents > 0),
  travel_cents integer not null default 0 check (travel_cents >= 0),
  service_id uuid references public.booking_services(id),
  customer_name text check (char_length(customer_name) <= 180),
  starts_at timestamptz,
  history jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check ((event_ref is null) <> (booking_id is null)),
  check (agreed_total_cents is null or travel_cents <= agreed_total_cents),
  unique (practitioner_id, event_ref)
);
alter table public.rdv_collection_items enable row level security;
revoke all on public.rdv_collection_items from public, anon, authenticated;
grant select, insert, update on public.rdv_collection_items to service_role;

create index if not exists idx_rdv_financial_entries_external_booking_ref
  on public.rdv_financial_entries (practitioner_id, external_booking_ref)
  where external_booking_ref is not null;

-- Net déjà encaissé pour un événement Google : écritures portant sa référence
-- (y compris les références historiques) et écriture rapprochée à la main.
create or replace function public.rdv_collection_event_paid_cents(p_practitioner_id uuid, p_event_ref text)
returns integer language sql stable security definer set search_path = public, pg_temp as $$
  select coalesce(sum(case when e.direction = 'refund' then -e.gross_cents else e.gross_cents end), 0)::integer
  from public.rdv_financial_entries e
  where e.practitioner_id = p_practitioner_id
    and (e.external_booking_ref = p_event_ref
      or e.id = (select i.linked_entry_id from public.rdv_collection_items i
                 where i.practitioner_id = p_practitioner_id and i.event_ref = p_event_ref));
$$;

create or replace function public.rdv_collection_pay(
  p_owner_id uuid,
  p_practitioner_id uuid,
  p_event_ref text,
  p_booking_id uuid,
  p_payment_ref text,
  p_total_cents integer,
  p_travel_cents integer,
  p_expected_paid_cents integer,
  p_gross_cents integer,
  p_payment_method text,
  p_occurred_at timestamptz,
  p_service_id uuid,
  p_source text,
  p_customer_name text,
  p_customer_email text,
  p_starts_at timestamptz,
  p_note text
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_booking public.bookings;
  v_item public.rdv_collection_items;
  v_entry public.rdv_financial_entries;
  v_service public.booking_services;
  v_paid integer;
  v_total integer;
  v_current_total integer;
  v_travel integer := greatest(coalesce(p_travel_cents, 0), 0);
  v_net integer;
  v_kind text;
begin
  if p_owner_id is null or p_practitioner_id is null
     or (p_event_ref is null) = (p_booking_id is null)
     or (p_event_ref is not null and (p_event_ref !~ '^google-calendar:[A-Za-z0-9_-]+$' or char_length(p_event_ref) not between 21 and 1040))
     or coalesce(p_payment_ref, '') !~ '^manual:.{16,120}$'
     or p_gross_cents is null or p_gross_cents <= 0 or p_gross_cents > 10000000
     or p_occurred_at is null
     or p_payment_method is null or p_payment_method not in ('cash', 'check', 'card', 'transfer', 'other') then
    return jsonb_build_object('ok', false, 'error', 'invalid_request');
  end if;
  if not exists (select 1 from public.booking_practitioners where id = p_practitioner_id and owner_id = p_owner_id) then
    return jsonb_build_object('ok', false, 'error', 'forbidden');
  end if;
  -- Un seul encaissement à la fois par praticien (même verrou que le
  -- rattachement d'un événement Google à un rendez-vous).
  perform pg_advisory_xact_lock(hashtext(p_practitioner_id::text));

  -- Reprise réseau ou double clic : la recette existe déjà, rien n'est ajouté.
  select * into v_entry from public.rdv_financial_entries
    where practitioner_id = p_practitioner_id and external_payment_ref = p_payment_ref limit 1;
  if found then
    if v_entry.gross_cents <> p_gross_cents
       or v_entry.booking_id is distinct from p_booking_id
       or (p_event_ref is not null and v_entry.external_booking_ref is distinct from p_event_ref) then
      return jsonb_build_object('ok', false, 'error', 'idempotency_conflict');
    end if;
    return jsonb_build_object('ok', true, 'already_recorded', true, 'entry', to_jsonb(v_entry));
  end if;

  if p_booking_id is not null then
    select * into v_booking from public.bookings
      where id = p_booking_id and practitioner_id = p_practitioner_id for update;
    if not found then return jsonb_build_object('ok', false, 'error', 'booking_not_found'); end if;
    if v_booking.status <> 'confirmed' then return jsonb_build_object('ok', false, 'error', 'booking_non_confirmed'); end if;
    select * into v_item from public.rdv_collection_items where booking_id = p_booking_id;
    select * into v_service from public.booking_services where id = v_booking.service_id and practitioner_id = p_practitioner_id;
    if exists (select 1 from public.rdv_balance_payments
               where booking_id = p_booking_id and status = 'capture_in_progress') then
      return jsonb_build_object('ok', false, 'error', 'paiement_en_ligne_en_cours');
    end if;
    select coalesce(sum(case when e.direction = 'refund' then -e.gross_cents else e.gross_cents end), 0)::integer into v_paid
      from public.rdv_financial_entries e
      where e.practitioner_id = p_practitioner_id
        and (e.booking_id = p_booking_id
          or (e.booking_id is null and v_booking.google_event_id is not null
              and e.external_booking_ref = 'google-calendar:' || v_booking.google_event_id));
    v_current_total := coalesce(v_booking.booked_price_cents, v_service.price_cents);
    v_total := coalesce(p_total_cents, v_current_total);
  else
    if exists (select 1 from public.bookings where google_event_id = substr(p_event_ref, 17)) then
      return jsonb_build_object('ok', false, 'error', 'evenement_deja_lie');
    end if;
    if exists (select 1 from public.rdv_booking_holds where google_event_id = substr(p_event_ref, 17)) then
      return jsonb_build_object('ok', false, 'error', 'virement_en_attente');
    end if;
    select * into v_item from public.rdv_collection_items
      where practitioner_id = p_practitioner_id and event_ref = p_event_ref;
    select * into v_service from public.booking_services where id = p_service_id and practitioner_id = p_practitioner_id;
    v_paid := public.rdv_collection_event_paid_cents(p_practitioner_id, p_event_ref);
    v_total := coalesce(p_total_cents, v_item.agreed_total_cents);
  end if;

  if v_service.id is null then return jsonb_build_object('ok', false, 'error', 'service_not_found'); end if;
  if v_item.decision in ('offered', 'not_done', 'not_appointment', 'settled_elsewhere') then
    return jsonb_build_object('ok', false, 'error', 'dossier_clos', 'decision', v_item.decision);
  end if;
  -- Aucun montant n'est inventé : sans total convenu, on ne peut pas savoir si c'est soldé.
  if v_total is null or v_total <= 0 then return jsonb_build_object('ok', false, 'error', 'montant_total_requis'); end if;
  if v_travel > v_total then return jsonb_build_object('ok', false, 'error', 'deplacement_invalide'); end if;
  if v_total < v_paid then return jsonb_build_object('ok', false, 'error', 'total_inferieur_au_regle', 'paid_cents', v_paid); end if;
  if v_total - v_paid <= 0 then return jsonb_build_object('ok', false, 'error', 'booking_deja_regle'); end if;
  -- L'écran a été ouvert avant un autre encaissement : on demande de relire.
  if p_expected_paid_cents is not null and p_expected_paid_cents <> v_paid then
    return jsonb_build_object('ok', false, 'error', 'solde_modifie', 'paid_cents', v_paid);
  end if;
  if p_gross_cents > v_total - v_paid then
    return jsonb_build_object('ok', false, 'error', 'montant_superieur_au_solde', 'remaining_cents', v_total - v_paid);
  end if;

  if p_booking_id is not null and v_total is distinct from v_current_total then
    -- Tarif corrigé (déplacement, geste) : séance commencée, aucun paiement en ligne ouvert.
    if v_booking.starts_at > now() then return jsonb_build_object('ok', false, 'error', 'tarif_modifiable_apres_seance'); end if;
    if exists (select 1 from public.rdv_balance_payments
               where booking_id = p_booking_id and status = 'order_pending') then
      return jsonb_build_object('ok', false, 'error', 'paiement_en_ligne_en_cours');
    end if;
    update public.bookings set booked_price_cents = v_total where id = p_booking_id;
  end if;

  if p_event_ref is not null then
    insert into public.rdv_collection_items (practitioner_id, event_ref, decision, agreed_total_cents, travel_cents, service_id, customer_name, starts_at, history)
    values (p_practitioner_id, p_event_ref, 'appointment', v_total, v_travel, v_service.id, left(p_customer_name, 180), p_starts_at,
      jsonb_build_array(jsonb_build_object('at', now(), 'op', 'pay', 'total_cents', v_total, 'gross_cents', p_gross_cents)))
    on conflict (practitioner_id, event_ref) do update set
      decision = 'appointment', agreed_total_cents = excluded.agreed_total_cents, travel_cents = excluded.travel_cents,
      service_id = excluded.service_id, customer_name = coalesce(excluded.customer_name, rdv_collection_items.customer_name),
      starts_at = coalesce(excluded.starts_at, rdv_collection_items.starts_at),
      history = rdv_collection_items.history || excluded.history, updated_at = now();
  elsif v_travel > 0 or v_total is distinct from v_current_total then
    insert into public.rdv_collection_items (practitioner_id, booking_id, agreed_total_cents, travel_cents, starts_at, history)
    values (p_practitioner_id, p_booking_id, v_total, v_travel, v_booking.starts_at,
      jsonb_build_array(jsonb_build_object('at', now(), 'op', 'price', 'total_cents', v_total, 'previous_cents', v_current_total)))
    on conflict (booking_id) do update set
      agreed_total_cents = excluded.agreed_total_cents, travel_cents = excluded.travel_cents,
      history = rdv_collection_items.history || excluded.history, updated_at = now();
  end if;

  v_net := round(p_gross_cents::numeric * 10000 / (10000 + coalesce(v_service.vat_rate_bps, 0)))::integer;
  v_kind := case when v_paid > 0 then 'balance' when p_gross_cents = v_total then 'full_payment' else 'adjustment' end;
  insert into public.rdv_financial_entries (practitioner_id, booking_id, service_id, source, entry_kind, direction,
    payment_method, occurred_at, gross_cents, net_cents, vat_cents, vat_rate_bps, vat_status, currency,
    service_price_cents, appointment_starts_at, customer_name, customer_email, external_booking_ref, external_payment_ref, note)
  values (p_practitioner_id, p_booking_id, v_service.id,
    case when p_booking_id is not null then coalesce(v_booking.booking_source, 'mediumia')
         when p_source = 'reservio' then 'reservio' else 'manual' end,
    v_kind, 'income', p_payment_method, p_occurred_at, p_gross_cents, v_net, p_gross_cents - v_net,
    coalesce(v_service.vat_rate_bps, 0), 'taxable', 'EUR', v_total,
    coalesce(v_booking.starts_at, p_starts_at),
    case when p_booking_id is not null then nullif(trim(concat_ws(' ', v_booking.customer_first_name, v_booking.customer_last_name)), '') else left(nullif(trim(p_customer_name), ''), 180) end,
    case when p_booking_id is not null then v_booking.customer_email else left(nullif(trim(p_customer_email), ''), 240) end,
    p_event_ref, p_payment_ref, left(p_note, 700))
  returning * into v_entry;

  return jsonb_build_object('ok', true, 'already_recorded', false, 'entry', to_jsonb(v_entry),
    'total_cents', v_total, 'paid_cents', v_paid + p_gross_cents, 'remaining_cents', v_total - v_paid - p_gross_cents);
end; $$;

create or replace function public.rdv_collection_decide(
  p_owner_id uuid,
  p_practitioner_id uuid,
  p_event_ref text,
  p_booking_id uuid,
  p_decision text,
  p_linked_entry_id uuid,
  p_customer_name text,
  p_starts_at timestamptz
) returns jsonb
language plpgsql security definer set search_path = public, pg_temp as $$
declare
  v_booking public.bookings;
  v_item public.rdv_collection_items;
  v_entry public.rdv_financial_entries;
  v_paid integer;
  v_log jsonb;
begin
  if p_owner_id is null or p_practitioner_id is null
     or (p_event_ref is null) = (p_booking_id is null)
     or (p_event_ref is not null and (p_event_ref !~ '^google-calendar:[A-Za-z0-9_-]+$' or char_length(p_event_ref) not between 21 and 1040))
     or p_decision is null or p_decision not in ('open', 'appointment', 'offered', 'not_done', 'not_appointment', 'settled_elsewhere', 'link', 'unlink') then
    return jsonb_build_object('ok', false, 'error', 'invalid_request');
  end if;
  if not exists (select 1 from public.booking_practitioners where id = p_practitioner_id and owner_id = p_owner_id) then
    return jsonb_build_object('ok', false, 'error', 'forbidden');
  end if;
  perform pg_advisory_xact_lock(hashtext(p_practitioner_id::text));
  v_log := jsonb_build_array(jsonb_build_object('at', now(), 'op', p_decision, 'entry', p_linked_entry_id));

  if p_booking_id is not null then
    select * into v_booking from public.bookings
      where id = p_booking_id and practitioner_id = p_practitioner_id for update;
    if not found then return jsonb_build_object('ok', false, 'error', 'booking_not_found'); end if;
    if p_decision in ('appointment', 'not_appointment', 'link', 'unlink') then return jsonb_build_object('ok', false, 'error', 'invalid_request'); end if;
    if p_decision = 'not_done' and v_booking.session_outcome = 'completed' then
      return jsonb_build_object('ok', false, 'error', 'seance_deja_confirmee');
    end if;
    if v_booking.starts_at > now() and p_decision in ('offered', 'not_done', 'settled_elsewhere') then
      return jsonb_build_object('ok', false, 'error', 'rendez_vous_a_venir');
    end if;
  else
    if exists (select 1 from public.bookings where google_event_id = substr(p_event_ref, 17)) then
      return jsonb_build_object('ok', false, 'error', 'evenement_deja_lie');
    end if;
    v_paid := public.rdv_collection_event_paid_cents(p_practitioner_id, p_event_ref);
    -- Un événement qui a une recette est forcément un rendez-vous.
    if p_decision = 'not_appointment' and v_paid <> 0 then
      return jsonb_build_object('ok', false, 'error', 'deja_un_reglement', 'paid_cents', v_paid);
    end if;
  end if;

  if p_decision = 'link' then
    select * into v_entry from public.rdv_financial_entries
      where id = p_linked_entry_id and practitioner_id = p_practitioner_id for update;
    if not found then return jsonb_build_object('ok', false, 'error', 'ecriture_introuvable'); end if;
    if v_entry.direction <> 'income' or v_entry.booking_id is not null or v_entry.external_booking_ref like 'google-calendar:%'
       or exists (select 1 from public.rdv_collection_items i where i.linked_entry_id = v_entry.id
                  and i.event_ref is distinct from p_event_ref) then
      return jsonb_build_object('ok', false, 'error', 'ecriture_deja_rapprochee');
    end if;
  end if;

  if p_booking_id is not null then
    insert into public.rdv_collection_items (practitioner_id, booking_id, starts_at) values (p_practitioner_id, p_booking_id, v_booking.starts_at)
    on conflict (booking_id) do nothing;
    select * into v_item from public.rdv_collection_items where booking_id = p_booking_id for update;
  else
    insert into public.rdv_collection_items (practitioner_id, event_ref, customer_name, starts_at)
    values (p_practitioner_id, p_event_ref, left(nullif(trim(p_customer_name), ''), 180), p_starts_at)
    on conflict (practitioner_id, event_ref) do nothing;
    select * into v_item from public.rdv_collection_items where practitioner_id = p_practitioner_id and event_ref = p_event_ref for update;
  end if;

  update public.rdv_collection_items set
    decision = case p_decision when 'open' then null
                               when 'link' then 'appointment'
                               when 'unlink' then decision
                               else p_decision end,
    linked_entry_id = case p_decision when 'link' then p_linked_entry_id when 'unlink' then null else linked_entry_id end,
    history = history || v_log, updated_at = now()
  where id = v_item.id returning * into v_item;
  return jsonb_build_object('ok', true, 'decision', v_item.decision, 'linked_entry_id', v_item.linked_entry_id);
end; $$;

revoke all on function public.rdv_collection_event_paid_cents(uuid, text) from public, anon, authenticated;
revoke all on function public.rdv_collection_pay(uuid, uuid, text, uuid, text, integer, integer, integer, integer, text, timestamptz, uuid, text, text, text, timestamptz, text) from public, anon, authenticated;
revoke all on function public.rdv_collection_decide(uuid, uuid, text, uuid, text, uuid, text, timestamptz) from public, anon, authenticated;
grant execute on function public.rdv_collection_event_paid_cents(uuid, text) to service_role;
grant execute on function public.rdv_collection_pay(uuid, uuid, text, uuid, text, integer, integer, integer, integer, text, timestamptz, uuid, text, text, text, timestamptz, text) to service_role;
grant execute on function public.rdv_collection_decide(uuid, uuid, text, uuid, text, uuid, text, timestamptz) to service_role;
