-- Paiement en ligne non abouti, séance en présence : le rendez-vous est confirmé tout de suite
-- et le montant est réglé le jour même. Même contrôle d'horaire que la demande de virement.
-- Origine 'manual', comme un rendez-vous pris au téléphone : aucune exigence d'arrhes contournée.
alter table public.rdv_bank_booking_requests drop constraint rdv_bank_booking_requests_status_check;
alter table public.rdv_bank_booking_requests add constraint rdv_bank_booking_requests_status_check
 check(status in ('pending','confirmed','expired','cancelled','on_site'));

create function public.create_rdv_on_site_booking(p_practitioner_id uuid,p_service_id uuid,p_starts_at timestamptz,p_ends_at timestamptz,
 p_selected_modality text,p_video_channel text,p_first_name text,p_last_name text,p_email text,p_phone text,p_message text,
 p_client_checkout_id uuid,p_payment_choice text,p_terms_version text,p_early_performance boolean)
returns jsonb language plpgsql security definer set search_path='' as $$
declare r public.rdv_bank_booking_requests; h public.rdv_booking_holds; made jsonb; v_booking uuid;
begin
 if p_selected_modality is distinct from 'in-person' then return jsonb_build_object('ok',false,'error','not_on_site'); end if;
 perform pg_advisory_xact_lock(hashtext(p_practitioner_id::text));
 select * into r from public.rdv_bank_booking_requests where client_checkout_id=p_client_checkout_id for update;
 if not found then
  made:=public.create_rdv_bank_booking_request(p_practitioner_id,p_service_id,p_starts_at,p_ends_at,p_selected_modality,p_video_channel,
   p_first_name,p_last_name,p_email,p_phone,p_message,p_client_checkout_id,p_payment_choice,p_terms_version,p_early_performance);
  if (made->>'ok')::boolean is not true then return made; end if;
  select * into r from public.rdv_bank_booking_requests where id=(made->>'request_id')::uuid for update;
 end if;
 select * into h from public.rdv_booking_holds where id=r.hold_id for update;
 if h.practitioner_id<>p_practitioner_id or h.service_id<>p_service_id or h.starts_at<>p_starts_at
  or h.customer_email<>lower(trim(p_email)) or h.selected_modality<>'in-person' then
  return jsonb_build_object('ok',false,'error','checkout_context_changed');
 end if;
 if r.status='on_site' and h.converted_booking_id is not null then
  return jsonb_build_object('ok',true,'existing',true,'request_id',r.id,'booking_id',h.converted_booking_id,'price_cents',h.service_price_cents);
 end if;
 if r.status<>'pending' or h.status<>'payment_pending' then return jsonb_build_object('ok',false,'error','request_expired'); end if;
 insert into public.bookings(practitioner_id,service_id,customer_first_name,customer_last_name,customer_email,customer_phone,customer_message,
  starts_at,ends_at,timezone,status,booked_price_cents,reservation_payment_cents,booking_source,modality)
 values(h.practitioner_id,h.service_id,h.customer_first_name,h.customer_last_name,h.customer_email,h.customer_phone,h.customer_message,
  h.starts_at,h.ends_at,'Europe/Paris','confirmed',h.service_price_cents,0,'manual','in-person') returning id into v_booking;
 update public.rdv_booking_holds set status='converted',expires_at=null,converted_booking_id=v_booking where id=h.id;
 update public.rdv_bank_booking_requests set status='on_site',updated_at=now() where id=r.id;
 return jsonb_build_object('ok',true,'request_id',r.id,'booking_id',v_booking,'price_cents',h.service_price_cents);
end $$;
revoke all on function public.create_rdv_on_site_booking(uuid,uuid,timestamptz,timestamptz,text,text,text,text,text,text,text,uuid,text,text,boolean) from public, anon, authenticated;
grant execute on function public.create_rdv_on_site_booking(uuid,uuid,timestamptz,timestamptz,text,text,text,text,text,text,text,uuid,text,text,boolean) to service_role;

-- Le RIB et son rappel ne concernent que la visio : en présence, la séance se règle le jour même.
create or replace function public.rdv_transfer_reminder_due()
returns table(id uuid,email text,first_name text,label text,starts_at timestamptz,amount_cents integer,reference text)
language sql stable security definer set search_path='' as $$
 select r.id,lower(trim(h.customer_email)),h.customer_first_name,s.title,h.starts_at,r.amount_cents,r.transfer_reference
 from public.payment_help_settings c
 join public.rdv_bank_booking_requests r on r.status='pending' and r.transfer_reminder_at is null and r.created_at>=c.transfer_reminder_since
 join public.rdv_booking_holds h on h.id=r.hold_id and h.status='payment_pending' and h.converted_booking_id is null
  and h.selected_modality='video'
 join public.booking_services s on s.id=h.service_id
 where c.enabled_at is not null and c.transfer_reminder_since is not null
  and h.starts_at between now()+interval '12 hours' and now()+interval '3 days'
  -- Le RIB vient d'être reçu : laisser le temps de faire le virement.
  and r.created_at<now()-interval '20 hours'
  and extract(hour from now() at time zone 'Europe/Paris') between 9 and 19
  -- Dossier déjà pris en main par le secrétariat.
  and not exists(select from public.rdv_incomplete_followup f where f.id=h.id and f.state<>'todo')
 order by h.starts_at limit 10
$$;
