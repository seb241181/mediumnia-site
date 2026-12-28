-- Rendez-vous enregistré sans règlement : un seul rappel de virement, dans les 3 jours avant
-- la séance. Éteint par défaut (transfer_reminder_since null), sans rattrapage des anciens.
alter table public.payment_help_settings add column transfer_reminder_since timestamptz;
alter table public.rdv_bank_booking_requests add column transfer_reminder_at timestamptz;

create function public.rdv_transfer_reminder_due()
returns table(id uuid,email text,first_name text,label text,starts_at timestamptz,amount_cents integer,reference text)
language sql stable security definer set search_path='' as $$
 select r.id,lower(trim(h.customer_email)),h.customer_first_name,s.title,h.starts_at,r.amount_cents,r.transfer_reference
 from public.payment_help_settings c
 join public.rdv_bank_booking_requests r on r.status='pending' and r.transfer_reminder_at is null and r.created_at>=c.transfer_reminder_since
 join public.rdv_booking_holds h on h.id=r.hold_id and h.status='payment_pending' and h.converted_booking_id is null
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

-- Réservé avant l'envoi : jamais deux rappels. Rendu seulement si la messagerie refuse franchement.
create function public.rdv_transfer_reminder_claim(p_id uuid) returns boolean language plpgsql security definer set search_path='' as $$
begin
 update public.rdv_bank_booking_requests set transfer_reminder_at=now() where id=p_id and transfer_reminder_at is null
  and exists(select from public.rdv_transfer_reminder_due() d where d.id=p_id);
 return found;
end $$;
create function public.rdv_transfer_reminder_release(p_id uuid) returns boolean language plpgsql security definer set search_path='' as $$
begin
 update public.rdv_bank_booking_requests set transfer_reminder_at=null where id=p_id and status='pending' and transfer_reminder_at>now()-interval '10 minutes';
 return found;
end $$;

create or replace function public.payment_help_tick() returns boolean language plpgsql security definer set search_path='' as $$
declare s public.payment_help_settings; t uuid;
begin
 select * into s from public.payment_help_settings where enabled_at is not null and endpoint is not null;
 if not found then return false; end if;
 perform public.payment_help_collect();
 perform public.payment_help_collect_unfinished();
 if not exists(select from public.payment_help_due()) and not exists(select from public.rdv_transfer_reminder_due()) then return false; end if;
 insert into public.payment_help_ticks default values returning id into t;
 perform net.http_post(url:=s.endpoint,body:=jsonb_build_object('tick',t),timeout_milliseconds:=60000);
 return true;
end $$;

revoke all on function public.rdv_transfer_reminder_due(), public.rdv_transfer_reminder_claim(uuid), public.rdv_transfer_reminder_release(uuid) from public, anon, authenticated;
grant execute on function public.rdv_transfer_reminder_due(), public.rdv_transfer_reminder_claim(uuid), public.rdv_transfer_reminder_release(uuid) to service_role;
