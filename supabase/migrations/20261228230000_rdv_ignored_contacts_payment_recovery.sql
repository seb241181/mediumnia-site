-- 1) Personnes mises de côté : leurs messages n'arrivent plus dans les demandes. Réversible.
create table public.rdv_ignored_contacts(
 practitioner_id uuid not null references public.booking_practitioners(id) on delete cascade,
 contact_key text not null check(contact_key ~ '^[0-9]{9}$' or contact_key ~ '^[^[:space:]@]+@[^[:space:]@]+[.][^[:space:]@]+$'),
 contact text not null check(length(contact)<=254),
 label text check(length(label)<=120),
 created_by uuid,
 created_at timestamptz not null default now(),
 primary key(practitioner_id,contact_key)
);
alter table public.rdv_ignored_contacts enable row level security;
revoke all on public.rdv_ignored_contacts from public, anon, authenticated;
grant select, insert, update, delete on public.rdv_ignored_contacts to service_role;

-- Rangé tout seul (simple merci après une demande déjà traitée) : visible dans les archives.
alter table public.booking_requests add column auto_archived_at timestamptz;

-- 2) Paiement validé chez PayPal mais page perdue : le site reprend lui-même la réservation.
alter table public.rdv_paypal_payments
 add column paypal_order_state text check(paypal_order_state ~ '^[A-Z_]{3,40}$'),
 add column paypal_state_checked_at timestamptz;

create table public.rdv_payment_recovery_settings(
 singleton boolean primary key default true check(singleton),
 enabled_at timestamptz,
 paypal_env text not null default 'live' check(paypal_env in ('live','sandbox')),
 endpoint text
);
insert into public.rdv_payment_recovery_settings default values;
create table public.rdv_payment_recovery_ticks(id uuid primary key default gen_random_uuid(), created_at timestamptz not null default now());
alter table public.rdv_payment_recovery_settings enable row level security;
alter table public.rdv_payment_recovery_ticks enable row level security;
revoke all on public.rdv_payment_recovery_settings, public.rdv_payment_recovery_ticks from public, anon, authenticated;

-- Commandes à relire chez PayPal. « capturable » exige que tout soit réuni :
-- déjà vue APPROVED au passage précédent (la page du client a eu le temps de finir),
-- moins de 45 minutes (au-delà, le créneau a pu être donné dans l'agenda : on prévient seulement),
-- séance à venir, et aucune autre démarche de la même personne depuis.
create function public.rdv_recovery_candidates()
returns table(order_id text,capturable boolean) language sql stable security definer set search_path='' as $$
 select p.paypal_order_id,
  coalesce(p.created_at>now()-interval '45 minutes' and h.status='payment_pending' and p.status='order_pending' and p.paypal_order_state='APPROVED'
  and p.capture_attempts=0 and p.last_error_code is null and h.starts_at>now()+interval '1 hour'
  and not exists(select from public.bookings b where b.practitioner_id=h.practitioner_id and b.status='confirmed' and b.created_at>=h.created_at
   and (lower(trim(b.customer_email))=me.email or right(regexp_replace(coalesce(b.customer_phone,''),'[^0-9]','','g'),9)=me.phone))
  and not exists(select from public.rdv_booking_holds x where x.practitioner_id=h.practitioner_id and x.id<>h.id and x.created_at>=h.created_at
   and (lower(trim(x.customer_email))=me.email or right(regexp_replace(coalesce(x.customer_phone,''),'[^0-9]','','g'),9)=me.phone))
  and not exists(select from public.rdv_incomplete_followup f where f.id=h.id and f.state<>'todo'),false)
 from public.rdv_payment_recovery_settings s
 join public.rdv_paypal_payments p on p.paypal_env=s.paypal_env
 join public.rdv_booking_holds h on h.id=p.hold_id
 cross join lateral (select lower(trim(h.customer_email)) email,
  nullif(right(regexp_replace(coalesce(h.customer_phone,''),'[^0-9]','','g'),9),'') phone) me
 cross join lateral (select p.created_at>now()-interval '3 hours' yes) recent
 where s.enabled_at is not null and p.paypal_order_id is not null and p.paypal_capture_id is null and p.captured_at is null
  -- Carte refusée : déjà suivie par l'e-mail avec le RIB.
  and p.last_error_code is distinct from 'paypal_instrument_declined'
  and h.converted_booking_id is null and p.status in ('order_pending','expired') and p.created_at<now()-interval '3 minutes'
  and case when recent.yes
   -- De plus en plus espacé ; une minute et demie quand la personne vient de valider.
   then p.paypal_state_checked_at is null or p.paypal_state_checked_at<now()-case when p.paypal_order_state='APPROVED'
    then interval '90 seconds' else greatest(interval '110 seconds',(now()-p.created_at)/6) end
   -- Plus ancien : une seule lecture, pour connaître la cause. Jamais d'encaissement.
   else p.paypal_state_checked_at is null and p.created_at>now()-interval '45 days' end
 order by recent.yes desc,p.created_at desc limit 8
$$;

create function public.rdv_recovery_note(p_order text,p_state text) returns boolean language plpgsql security definer set search_path='' as $$
begin
 update public.rdv_paypal_payments set paypal_order_state=coalesce(p_state,paypal_order_state),paypal_state_checked_at=now()
 where paypal_order_id=p_order and paypal_capture_id is null;
 return found;
end $$;

create function public.rdv_recovery_use_tick(p_id uuid) returns boolean language plpgsql security definer set search_path='' as $$
begin
 delete from public.rdv_payment_recovery_ticks where id=p_id and created_at>now()-interval '5 minutes';
 return found;
end $$;

create function public.rdv_recovery_tick() returns boolean language plpgsql security definer set search_path='' as $$
declare target text; t uuid;
begin
 select endpoint into target from public.rdv_payment_recovery_settings where enabled_at is not null and endpoint is not null;
 if not found then return false; end if;
 delete from public.rdv_payment_recovery_ticks where created_at<now()-interval '1 hour';
 if not exists(select from public.rdv_recovery_candidates()) then return false; end if;
 insert into public.rdv_payment_recovery_ticks default values returning id into t;
 perform net.http_post(url:=target,body:=jsonb_build_object('tick',t),timeout_milliseconds:=60000);
 return true;
end $$;

revoke all on function public.rdv_recovery_candidates(), public.rdv_recovery_note(text,text), public.rdv_recovery_use_tick(uuid),
 public.rdv_recovery_tick() from public, anon, authenticated;
grant execute on function public.rdv_recovery_candidates(), public.rdv_recovery_note(text,text), public.rdv_recovery_use_tick(uuid) to service_role;

-- Éteint tant que enabled_at et endpoint sont vides.
select cron.schedule('rdv-payment-recovery','*/2 * * * *','select public.rdv_recovery_tick()');
