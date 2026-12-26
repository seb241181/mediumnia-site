-- Règlement qui ne passe pas : un seul e-mail, avec le RIB, si rien n'a été payé depuis.
-- Éteint par défaut (enabled_at null). Aucun rattrapage des anciennes commandes.
create table public.payment_help_settings(
 singleton boolean primary key default true check(singleton),
 enabled_at timestamptz,
 paypal_env text not null default 'live' check(paypal_env in ('live','sandbox')),
 endpoint text
);
insert into public.payment_help_settings default values;

create table public.payment_help(
 id uuid primary key default gen_random_uuid(),
 source text not null check(source in ('rdv','question','gift','chronosphere','formation','parcours','oracle')),
 order_id text not null unique,
 reason text not null check(reason in ('declined','repeated')),
 email text not null check(email=lower(trim(email))),
 first_name text,
 label text not null,
 amount_cents integer not null check(amount_cents>0),
 starts_at timestamptz,
 reference text not null unique default 'MIA-'||upper(substr(replace(gen_random_uuid()::text,'-',''),1,8)),
 status text not null default 'pending' check(status in ('pending','sending','sent','paid','skipped','review')),
 first_try_at timestamptz not null default now(),
 last_try_at timestamptz not null default now(),
 sent_at timestamptz,
 created_at timestamptz not null default now()
);
create index payment_help_pending on public.payment_help(last_try_at) where status='pending';

create table public.payment_help_ticks(id uuid primary key default gen_random_uuid(), created_at timestamptz not null default now());

alter table public.payment_help_settings enable row level security;
alter table public.payment_help enable row level security;
alter table public.payment_help_ticks enable row level security;
revoke all on public.payment_help_settings, public.payment_help, public.payment_help_ticks from public, anon, authenticated;
grant select, insert, update, delete on public.payment_help_settings, public.payment_help, public.payment_help_ticks to service_role;

create function public.payment_help_note(p_source text,p_order text,p_env text,p_email text,p_first_name text,p_label text,p_amount integer)
returns boolean language plpgsql security definer set search_path='' as $$
begin
 if not exists(select from public.payment_help_settings where enabled_at is not null and paypal_env=p_env) then return false; end if;
 insert into public.payment_help(source,order_id,reason,email,first_name,label,amount_cents)
 values(p_source,p_order,'declined',lower(trim(p_email)),p_first_name,p_label,p_amount)
 on conflict(order_id) do update set last_try_at=now() where public.payment_help.status='pending';
 return true;
end $$;

-- Refus et essais répétés lus dans les commandes existantes, sans jamais les modifier.
create function public.payment_help_collect() returns integer language plpgsql security definer set search_path='' as $$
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
 on conflict(order_id) do update set last_try_at=greatest(public.payment_help.last_try_at,excluded.last_try_at)
  where public.payment_help.status='pending' and excluded.last_try_at>public.payment_help.last_try_at;
 get diagnostics n=row_count;
 update public.payment_help set status='skipped' where status='pending'
  and (last_try_at<now()-interval '48 hours' or starts_at<=now());
 delete from public.payment_help where created_at<now()-interval '60 days';
 delete from public.payment_help_ticks where created_at<now()-interval '1 hour';
 return n;
end $$;

-- La personne a-t-elle réglé autrement, ou déjà reçu le RIB, depuis son premier essai ?
create function public.payment_help_settled(r public.payment_help) returns boolean language plpgsql stable security definer set search_path='' as $$
begin
 return case r.source
  when 'question' then exists(select from public.mediumia_email_questions where lower(trim(email))=r.email and paid_at>=r.first_try_at)
  when 'gift' then exists(select from public.gift_cards where lower(trim(buyer_email))=r.email and paid_at>=r.first_try_at)
  when 'oracle' then exists(select from public.lumia_oracle_orders where lower(trim(buyer_email))=r.email and captured_at>=r.first_try_at)
  when 'rdv' then exists(select from public.bookings where lower(trim(customer_email))=r.email and created_at>=r.first_try_at)
   or exists(select from public.rdv_paypal_payments p join public.rdv_booking_holds h on h.id=p.hold_id
     where lower(trim(h.customer_email))=r.email and (p.captured_at>=r.first_try_at or (p.status='capturing' and p.updated_at>=r.first_try_at)))
   or exists(select from public.rdv_bank_booking_requests k join public.rdv_booking_holds h on h.id=k.hold_id
     where lower(trim(h.customer_email))=r.email and k.created_at>=r.first_try_at)
  else exists(select from public.mediumia_paypal_purchases where lower(trim(payer_email))=r.email and captured_at>=r.first_try_at)
 end;
end $$;

-- 45 minutes sans nouvel essai : la personne a eu le temps de réessayer elle-même.
create function public.payment_help_due() returns setof public.payment_help language sql stable security definer set search_path='' as $$
 select h.* from public.payment_help h, public.payment_help_settings s
 where s.enabled_at is not null and h.status='pending' and h.last_try_at<now()-interval '45 minutes'
 order by h.last_try_at limit 10
$$;

create function public.payment_help_claim(p_id uuid) returns text language plpgsql security definer set search_path='' as $$
declare r public.payment_help; outcome text;
begin
 -- Un seul verrou pour toutes les réclamations : jamais deux e-mails à la même personne.
 perform pg_advisory_xact_lock(hashtext('payment_help_claim'));
 if not exists(select from public.payment_help_settings where enabled_at is not null) then return 'off'; end if;
 select * into r from public.payment_help where id=p_id and status='pending' for update;
 if not found then return 'gone'; end if;
 outcome:=case when public.payment_help_settled(r) then 'paid'
  when exists(select from public.payment_help x where x.email=r.email and x.id<>r.id
    and (x.status in ('sending','review') or x.sent_at>now()-interval '7 days')) then 'skipped'
  else 'sending' end;
 update public.payment_help set status=outcome where id=p_id;
 return outcome;
end $$;

create function public.payment_help_finish(p_id uuid,p_status text) returns boolean language plpgsql security definer set search_path='' as $$
begin
 if p_status not in ('pending','sent','paid','review') then return false; end if;
 update public.payment_help set status=p_status,sent_at=case when p_status='sent' then now() else sent_at end
 where id=p_id and status in ('pending','sending');
 return found;
end $$;

create function public.payment_help_use_tick(p_id uuid) returns boolean language plpgsql security definer set search_path='' as $$
begin
 delete from public.payment_help_ticks where id=p_id and created_at>now()-interval '10 minutes';
 return found;
end $$;

-- N'appelle le site que s'il y a quelqu'un à aider. Le jeton ne sert qu'une fois.
create function public.payment_help_tick() returns boolean language plpgsql security definer set search_path='' as $$
declare s public.payment_help_settings; t uuid;
begin
 select * into s from public.payment_help_settings where enabled_at is not null and endpoint is not null;
 if not found then return false; end if;
 perform public.payment_help_collect();
 if not exists(select from public.payment_help_due()) then return false; end if;
 insert into public.payment_help_ticks default values returning id into t;
 perform net.http_post(url:=s.endpoint,body:=jsonb_build_object('tick',t),timeout_milliseconds:=60000);
 return true;
end $$;

revoke all on function public.payment_help_note(text,text,text,text,text,text,integer), public.payment_help_collect(),
 public.payment_help_settled(public.payment_help), public.payment_help_due(), public.payment_help_claim(uuid),
 public.payment_help_finish(uuid,text), public.payment_help_use_tick(uuid), public.payment_help_tick() from public, anon, authenticated;
grant execute on function public.payment_help_note(text,text,text,text,text,text,integer), public.payment_help_due(),
 public.payment_help_claim(uuid), public.payment_help_finish(uuid,text), public.payment_help_use_tick(uuid) to service_role;

select cron.schedule('payment-help-rib','*/10 * * * *','select public.payment_help_tick()');
