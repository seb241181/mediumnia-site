-- Réservation laissée au moment de payer : un seul rappel, avec un lien qui rouvre la séance
-- et l'horaire choisis. Éteint par défaut (unfinished_since null), sans rattrapage.
alter table public.payment_help_settings add column unfinished_since timestamptz;
alter table public.payment_help drop constraint payment_help_reason_check;
alter table public.payment_help add constraint payment_help_reason_check check(reason in ('declined','repeated','unfinished'));
alter table public.payment_help add column service_slug text;

-- Faut-il encore écrire à cette personne ? Vérifié à la collecte, puis juste avant l'envoi.
create function public.payment_help_unfinished_ok(p_order text) returns boolean language sql stable security definer set search_path='' as $$
 select exists(
  select from public.rdv_paypal_payments p
  join public.rdv_booking_holds h on h.id=p.hold_id
  join public.booking_practitioners b on b.id=h.practitioner_id and b.slug='sebastien-seguin' and b.booking_enabled
  join public.booking_services s on s.id=h.service_id and s.is_active and s.booking_mode='instant'
  cross join lateral (select lower(trim(h.customer_email)) email,
   nullif(right(regexp_replace(coalesce(h.customer_phone,''),'[^0-9]','','g'),9),'') phone) me
  where p.paypal_order_id=p_order and p.status in ('order_pending','expired') and p.paypal_capture_id is null
   and p.captured_at is null and p.capture_attempts=0 and p.last_error_code is null
   and h.status in ('payment_pending','expired') and h.expires_at<=now() and h.converted_booking_id is null
   and h.starts_at>now() and h.slot_offer_id is null
   -- Déjà un rendez-vous à venir, ou réservé depuis.
   and not exists(select from public.bookings k where k.practitioner_id=h.practitioner_id and k.status='confirmed'
    and (k.starts_at>now() or k.created_at>=h.created_at)
    and (lower(trim(k.customer_email))=me.email or right(regexp_replace(coalesce(k.customer_phone,''),'[^0-9]','','g'),9)=me.phone))
   -- Autre tentative en cours, encaissée ou à vérifier, virement annoncé, ou suivi déjà pris en main.
   and not exists(select from public.rdv_booking_holds x
    left join public.rdv_paypal_payments q on q.hold_id=x.id
    left join public.rdv_bank_booking_requests v on v.hold_id=x.id
    left join public.rdv_incomplete_followup f on f.id=x.id
    where x.practitioner_id=h.practitioner_id
     and (lower(trim(x.customer_email))=me.email or right(regexp_replace(coalesce(x.customer_phone,''),'[^0-9]','','g'),9)=me.phone)
     and ((x.status='payment_pending' and x.expires_at>now()) or x.status in ('payment_capturing','payment_captured')
      or (x.converted_booking_id is null and (q.captured_at is not null or q.paypal_capture_id is not null or q.status='capturing'))
      or v.status='pending' or f.state<>'todo' or f.mail_state is not null)))
$$;

create function public.payment_help_collect_unfinished() returns integer language plpgsql security definer set search_path='' as $$
declare s public.payment_help_settings; n integer;
begin
 select * into s from public.payment_help_settings where enabled_at is not null and unfinished_since is not null;
 if not found then return 0; end if;
 insert into public.payment_help(source,order_id,reason,email,first_name,label,amount_cents,starts_at,service_slug,first_try_at,last_try_at)
 select 'rdv',t.paypal_order_id,'unfinished',t.email,t.customer_first_name,t.title,t.amount_cents,t.starts_at,t.slug,t.created_at,t.created_at
 from (select distinct on (lower(trim(h.customer_email))) p.paypal_order_id,lower(trim(h.customer_email)) email,h.customer_first_name,
   b.title,b.slug,p.amount_cents,h.starts_at,p.created_at
  from public.rdv_paypal_payments p join public.rdv_booking_holds h on h.id=p.hold_id join public.booking_services b on b.id=h.service_id
  where p.paypal_env=s.paypal_env and p.paypal_order_id is not null and p.amount_cents>0
   and p.created_at>=greatest(s.unfinished_since,now()-interval '24 hours')
  order by lower(trim(h.customer_email)),p.created_at desc) t
 where t.email ~ '^[^[:space:]@,;<>]+@[^[:space:]@,;<>]+[.][^[:space:]@,;<>]+$'
  and public.payment_help_unfinished_ok(t.paypal_order_id)
  and not exists(select from public.payment_help x where x.email=t.email and x.source='rdv' and x.created_at>now()-interval '30 days')
 on conflict(order_id) do nothing;
 get diagnostics n=row_count;
 return n;
end $$;

-- Un refus ou un nouvel essai l'emporte sur le simple rappel : la personne reçoit alors le RIB.
create or replace function public.payment_help_note(p_source text,p_order text,p_env text,p_email text,p_first_name text,p_label text,p_amount integer)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if not exists(select from public.payment_help_settings where enabled_at is not null and paypal_env=p_env) then return false; end if;
 insert into public.payment_help(source,order_id,reason,email,first_name,label,amount_cents)
 values(p_source,p_order,'declined',lower(trim(p_email)),p_first_name,p_label,p_amount)
 on conflict(order_id) do update set last_try_at=now(),reason='declined' where public.payment_help.status='pending';
 return true;
end $$;

create or replace function public.payment_help_collect() returns integer language plpgsql security definer set search_path='' as $$
declare s public.payment_help_settings; n integer;
begin
 select * into s from public.payment_help_settings where enabled_at is not null;
 if not found then return 0; end if;
 with tries as (
  select 'question' source,q.paypal_order_id order_id,lower(trim(q.email)) email,q.first_name,'Guidance par e-mail' label,
   q.amount_cents,null::timestamptz starts_at,q.created_at,q.created_at last_at,false declined
  from public.mediumia_email_questions q
  where q.paypal_env=s.paypal_env and q.status='payment_pending' and q.paypal_capture_id is null and q.capture_started_at is null
  union all
  select 'gift',g.paypal_order_id,lower(trim(g.buyer_email)),g.buyer_name,'Carte cadeau MediumIA',g.price_cents,null,g.created_at,g.created_at,false
  from public.gift_cards g where g.paypal_env=s.paypal_env and g.status='payment_pending'
  union all
  select 'oracle',o.paypal_order_id,lower(trim(o.buyer_email)),null,'Oracle Au-delà de l’Âme',o.amount_cents,null,o.created_at,coalesce(o.declined_at,o.created_at),o.declines>0
  from public.lumia_oracle_orders o
  where o.environment=s.paypal_env and o.status='created' and o.paypal_capture_id is null and o.capture_started_at is null
  union all
  select 'rdv',p.paypal_order_id,lower(trim(h.customer_email)),h.customer_first_name,b.title,p.amount_cents,h.starts_at,p.created_at,
   greatest(p.created_at,case when p.last_error_code='paypal_instrument_declined' then p.updated_at else p.created_at end),
   coalesce(p.last_error_code='paypal_instrument_declined',false)
  from public.rdv_paypal_payments p join public.rdv_booking_holds h on h.id=p.hold_id join public.booking_services b on b.id=h.service_id
  where p.paypal_env=s.paypal_env and p.status in ('order_pending','expired','failed') and p.paypal_capture_id is null
   and h.converted_booking_id is null and h.starts_at>now()
 ), recent as (
  select t.*,count(*) over w tries,min(t.created_at) over w first_at,
   row_number() over(partition by t.source,t.email order by t.declined desc,t.created_at desc) rank
  from tries t where t.order_id is not null and t.created_at>=s.enabled_at and t.created_at>now()-interval '24 hours'
   and t.email ~ '^[^[:space:]@,;<>]+@[^[:space:]@,;<>]+[.][^[:space:]@,;<>]+$' and t.amount_cents>0
  window w as (partition by t.source,t.email)
 )
 insert into public.payment_help(source,order_id,reason,email,first_name,label,amount_cents,starts_at,first_try_at,last_try_at)
 select source,order_id,case when declined then 'declined' else 'repeated' end,email,first_name,label,amount_cents,starts_at,first_at,last_at
 from recent where rank=1 and (declined or tries>=2)
 on conflict(order_id) do update set last_try_at=greatest(public.payment_help.last_try_at,excluded.last_try_at),reason=excluded.reason
  where public.payment_help.status='pending' and (excluded.last_try_at>public.payment_help.last_try_at or public.payment_help.reason='unfinished');
 get diagnostics n=row_count;
 update public.payment_help set status='skipped' where status='pending'
  and (last_try_at<now()-interval '48 hours' or starts_at<=now());
 delete from public.payment_help where created_at<now()-interval '60 days';
 delete from public.payment_help_ticks where created_at<now()-interval '1 hour';
 return n;
end $$;

-- RIB : 45 minutes sans nouvel essai. Rappel : 2 heures, et seulement entre 9 h et 20 h.
create or replace function public.payment_help_due() returns setof public.payment_help language sql stable security definer set search_path='' as $$
 select h.* from public.payment_help h, public.payment_help_settings s
 where s.enabled_at is not null and h.status='pending' and case when h.reason='unfinished'
  then s.unfinished_since is not null and h.last_try_at<now()-interval '2 hours'
   and extract(hour from now() at time zone 'Europe/Paris') between 9 and 19
  else h.last_try_at<now()-interval '45 minutes' end
 order by (h.reason='unfinished'),h.last_try_at limit 10
$$;

create or replace function public.payment_help_claim(p_id uuid) returns text language plpgsql security definer set search_path='' as $$
declare r public.payment_help; outcome text;
begin
 -- Un seul verrou pour toutes les réclamations : jamais deux e-mails à la même personne.
 perform pg_advisory_xact_lock(hashtext('payment_help_claim'));
 if not exists(select from public.payment_help_settings where enabled_at is not null) then return 'off'; end if;
 select * into r from public.payment_help where id=p_id and status='pending' for update;
 if not found then return 'gone'; end if;
 outcome:=case when public.payment_help_settled(r) then 'paid'
  when r.reason='unfinished' and not public.payment_help_unfinished_ok(r.order_id) then 'skipped'
  when exists(select from public.payment_help x where x.email=r.email and x.id<>r.id
    and (r.reason='unfinished' or x.reason<>'unfinished')
    and (x.status in ('sending','review') or x.sent_at>now()-interval '7 days')) then 'skipped'
  else 'sending' end;
 update public.payment_help set status=outcome where id=p_id;
 return outcome;
end $$;

-- Le rappel ne contient pas de RIB : il n'apparaît pas dans « Virement reçu ».
create or replace function public.payment_help_waiting() returns setof public.payment_help language sql stable security definer set search_path='' as $$
 select h.* from public.payment_help h
 where h.reason<>'unfinished' and ((h.status in ('sent','review') and not public.payment_help_settled(h)) or h.status='opening'
  or (h.status='received' and h.received_at>now()-interval '30 days'))
 order by (h.status='received'),coalesce(h.received_at,h.sent_at,h.created_at) desc limit 100
$$;

create or replace function public.payment_help_tick() returns boolean language plpgsql security definer set search_path='' as $$
declare s public.payment_help_settings; t uuid;
begin
 select * into s from public.payment_help_settings where enabled_at is not null and endpoint is not null;
 if not found then return false; end if;
 perform public.payment_help_collect();
 perform public.payment_help_collect_unfinished();
 if not exists(select from public.payment_help_due()) then return false; end if;
 insert into public.payment_help_ticks default values returning id into t;
 perform net.http_post(url:=s.endpoint,body:=jsonb_build_object('tick',t),timeout_milliseconds:=60000);
 return true;
end $$;

revoke all on function public.payment_help_unfinished_ok(text), public.payment_help_collect_unfinished() from public, anon, authenticated;
