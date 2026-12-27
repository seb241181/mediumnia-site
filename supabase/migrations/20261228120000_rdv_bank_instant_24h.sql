-- Virement possible jusqu'à 24 h avant la séance (au lieu de 4 jours) : le virement instantané
-- arrive en quelques secondes. Une tentative PayPal non aboutie de la même personne ne bloque plus
-- sa demande de virement. L'horaire reste gardé jusqu'à une annulation explicite, comme avant.
-- Aucune ligne existante n'est modifiée. Retour arrière : remettre la fonction de
-- 20261211224000_rdv_bank_booking_no_auto_expiry.sql.
CREATE OR REPLACE FUNCTION public.create_rdv_bank_booking_request(p_practitioner_id uuid, p_service_id uuid, p_starts_at timestamp with time zone, p_ends_at timestamp with time zone, p_selected_modality text, p_video_channel text, p_first_name text, p_last_name text, p_email text, p_phone text, p_message text, p_client_checkout_id uuid, p_payment_choice text, p_terms_version text, p_early_performance boolean)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
declare
  v_practitioner public.booking_practitioners;
  v_service public.booking_services;
  v_prior record; v_hold_id uuid; v_request_id uuid;
  v_before interval; v_after interval;
  v_count integer; v_expires timestamptz; v_amount integer;
  v_reference text;
begin
  if p_starts_at is null or p_starts_at < now()+interval '24 hours' then
    return jsonb_build_object('ok',false,'error','bank_too_close');
  end if;
  if p_client_checkout_id is null or p_payment_choice not in ('arrhes','full_payment')
    or p_terms_version is null or length(trim(p_terms_version)) < 3 then
    return jsonb_build_object('ok',false,'error','invalid_request');
  end if;
  if p_first_name is null or length(trim(p_first_name)) not between 1 and 80
     or p_last_name is null or length(trim(p_last_name)) not between 1 and 80
     or p_email is null or length(trim(p_email)) not between 5 and 254
     or trim(p_email) !~* '^[^@[:space:]]+@[^@[:space:]]+[.][^@[:space:]]+$' then
    return jsonb_build_object('ok',false,'error','invalid_customer');
  end if;
  if p_video_channel is not null and (
    p_selected_modality <> 'video' or p_video_channel not in ('whatsapp','facetime','a_preciser')
  ) then return jsonb_build_object('ok',false,'error','invalid_modality'); end if;
  perform pg_advisory_xact_lock(hashtext(p_practitioner_id::text));
  select r.*,h.practitioner_id,h.service_id,h.starts_at,h.customer_email,h.expires_at
    into v_prior from public.rdv_bank_booking_requests r
    join public.rdv_booking_holds h on h.id=r.hold_id
    where r.client_checkout_id=p_client_checkout_id for update of r,h;
  if found then
    if v_prior.practitioner_id<>p_practitioner_id or v_prior.service_id<>p_service_id
      or v_prior.starts_at<>p_starts_at or v_prior.customer_email<>lower(trim(p_email))
      or v_prior.payment_choice<>p_payment_choice then
      return jsonb_build_object('ok',false,'error','checkout_context_changed');
    end if;
    return jsonb_build_object('ok',v_prior.status='pending' and v_prior.expires_at>now(),
      'existing',true,'request_id',v_prior.id,'reference',v_prior.transfer_reference,
      'expires_at',v_prior.expires_at,'amount_cents',v_prior.amount_cents,
      'status',case when v_prior.expires_at<=now() and v_prior.status='pending' then 'expired' else v_prior.status end);
  end if;
  select * into v_practitioner from public.booking_practitioners
    where id=p_practitioner_id and is_active and booking_enabled;
  if not found then return jsonb_build_object('ok',false,'error','booking_unavailable'); end if;
  if p_starts_at > now()+make_interval(days=>coalesce(v_practitioner.booking_horizon_days,42))
    or p_starts_at<now()+make_interval(hours=>coalesce(v_practitioner.min_advance_hours,0)) then
    return jsonb_build_object('ok',false,'error','outside_horizon');
  end if;
  select * into v_service from public.booking_services where id=p_service_id
    and practitioner_id=p_practitioner_id and is_active
    and booking_mode='instant' and reservation_payment_kind='arrhes';
  if not found or v_service.price_cents <= 0 or v_service.reservation_payment_cents <= 0
    or v_service.reservation_payment_cents>v_service.price_cents
    or v_service.currency<>'EUR'
    or p_selected_modality is null or not(p_selected_modality=any(v_service.modality))
    or p_ends_at is distinct from p_starts_at+make_interval(mins=>v_service.duration_min) then
    return jsonb_build_object('ok',false,'error','service_not_payable');
  end if;
  -- Passage de PayPal au virement : la tentative PayPal de la même personne, sur la même séance
  -- et le même horaire, ne bloque plus sa demande. Jamais si un encaissement est en cours ou fait.
  begin
    perform 1 from public.rdv_booking_holds h
      where h.practitioner_id=p_practitioner_id and h.service_id=p_service_id
        and h.starts_at=p_starts_at and lower(trim(h.customer_email))=lower(trim(p_email))
      for update nowait;
    perform 1 from public.rdv_paypal_payments p join public.rdv_booking_holds h on h.id=p.hold_id
      where h.practitioner_id=p_practitioner_id and h.service_id=p_service_id
        and h.starts_at=p_starts_at and lower(trim(h.customer_email))=lower(trim(p_email))
      for update of p nowait;
  exception when lock_not_available then
    return jsonb_build_object('ok',false,'error','payment_in_progress');
  end;
  if exists(select 1 from public.rdv_booking_holds h
      left join public.rdv_paypal_payments p on p.hold_id=h.id
      where h.practitioner_id=p_practitioner_id and h.service_id=p_service_id
        and h.starts_at=p_starts_at and lower(trim(h.customer_email))=lower(trim(p_email))
        and h.converted_booking_id is null
        and (h.status in ('payment_capturing','payment_captured') or p.paypal_capture_id is not null
             or p.captured_at is not null or p.status in ('capturing','captured'))) then
    return jsonb_build_object('ok',false,'error','payment_in_progress');
  end if;
  update public.rdv_paypal_payments p
    set status='expired', last_error_code=coalesce(p.last_error_code,'switched_to_bank'), updated_at=now()
    from public.rdv_booking_holds h
    where p.hold_id=h.id and h.practitioner_id=p_practitioner_id and h.service_id=p_service_id
      and h.starts_at=p_starts_at and lower(trim(h.customer_email))=lower(trim(p_email))
      and h.status='payment_pending' and h.slot_offer_id is null and p.status='order_pending';
  update public.rdv_booking_holds h set status='expired', updated_at=now()
    where h.practitioner_id=p_practitioner_id and h.service_id=p_service_id
      and h.starts_at=p_starts_at and lower(trim(h.customer_email))=lower(trim(p_email))
      and h.status='payment_pending' and h.slot_offer_id is null
      and exists(select 1 from public.rdv_paypal_payments p where p.hold_id=h.id)
      and not exists(select 1 from public.rdv_bank_booking_requests r where r.hold_id=h.id);
  v_before:=make_interval(mins=>coalesce(v_practitioner.buffer_before_min,0));
  v_after:=make_interval(mins=>coalesce(v_practitioner.buffer_after_min,0));
  if exists(select 1 from public.bookings b where b.practitioner_id=p_practitioner_id and b.status='confirmed'
    and b.starts_at-v_before<p_ends_at+v_after and b.ends_at+v_after>p_starts_at-v_before)
  or exists(select 1 from public.rdv_booking_holds h where h.practitioner_id=p_practitioner_id
    and (h.status in ('payment_capturing','payment_captured') or (h.status='payment_pending' and h.expires_at>now()))
    and h.starts_at-v_before<p_ends_at+v_after and h.ends_at+v_after>p_starts_at-v_before) then
    return jsonb_build_object('ok',false,'error','slot_unavailable');
  end if;
  if v_practitioner.max_per_day is not null then
    select count(*) into v_count from (
      select b.starts_at from public.bookings b where b.practitioner_id=p_practitioner_id and b.status='confirmed'
        and (b.starts_at at time zone 'Europe/Paris')::date=(p_starts_at at time zone 'Europe/Paris')::date
      union all
      select h.starts_at from public.rdv_booking_holds h where h.practitioner_id=p_practitioner_id
        and (h.status in ('payment_capturing','payment_captured') or (h.status='payment_pending' and h.expires_at>now()))
        and (h.starts_at at time zone 'Europe/Paris')::date=(p_starts_at at time zone 'Europe/Paris')::date
    ) occupied;
    if v_count>=v_practitioner.max_per_day then return jsonb_build_object('ok',false,'error','daily_limit_reached'); end if;
  end if;
  v_amount:=case when p_payment_choice='full_payment' then v_service.price_cents else v_service.reservation_payment_cents end;
  -- Persistent bank hold: a finite sentinel keeps existing availability queries and JS serialization compatible. Only explicit cancellation releases it.
  v_expires:=timestamptz '9999-12-31 00:00:00+00';
  insert into public.rdv_booking_holds(
    practitioner_id,service_id,starts_at,ends_at,selected_modality,video_channel,
    customer_first_name,customer_last_name,customer_email,customer_phone,customer_message,
    service_price_cents,reservation_payment_cents,currency,status,expires_at,
    terms_version,early_performance_requested_at,payment_choice
  ) values (
    p_practitioner_id,p_service_id,p_starts_at,p_ends_at,p_selected_modality,
    case when p_selected_modality='video' then coalesce(p_video_channel,'a_preciser') else null end,
    trim(p_first_name),trim(p_last_name),lower(trim(p_email)),nullif(trim(coalesce(p_phone,'')),''),
    nullif(left(trim(coalesce(p_message,'')),1000),''),
    v_service.price_cents,v_amount,'EUR','payment_pending',v_expires,
    trim(p_terms_version),case when p_early_performance then now() else null end,p_payment_choice
  ) returning id into v_hold_id;
  v_request_id:=gen_random_uuid();
  v_reference:='MDIA-'||upper(left(replace(v_request_id::text,'-',''),12));
  insert into public.rdv_bank_booking_requests(id,hold_id,client_checkout_id,transfer_reference,amount_cents,payment_choice)
    values(v_request_id,v_hold_id,p_client_checkout_id,v_reference,v_amount,p_payment_choice);
  return jsonb_build_object('ok',true,'existing',false,'request_id',v_request_id,
    'reference',v_reference,'expires_at',v_expires,'amount_cents',v_amount,
    'status','pending','price_cents',v_service.price_cents);
end; $function$;
