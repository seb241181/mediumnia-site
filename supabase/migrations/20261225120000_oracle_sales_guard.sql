-- Fermeture automatique des ventes Oracle. N'écrit jamais dans les commandes, les
-- accès, les remboursements ni les rendez-vous : seul le plafond de stock passe à 0.
create table public.lumia_oracle_guard(
 singleton boolean primary key default true check(singleton),
 armed_at timestamptz not null default now(),
 last_tick_at timestamptz
);
insert into public.lumia_oracle_guard default values;

-- Ce que PayPal a répondu pour un paiement engagé mais pas encaissé.
create table public.lumia_oracle_capture_states(
 order_id uuid primary key references public.lumia_oracle_orders(id),
 state text not null check(state in('pending','declined')),
 noted_at timestamptz not null default now()
);

create table public.lumia_oracle_incidents(
 id bigint generated always as identity primary key,
 environment text not null check(environment in('live','sandbox')),
 rule text not null,
 subject text not null,
 closes boolean not null,
 since timestamptz,
 opened_at timestamptz not null default now(),
 cleared_at timestamptz,
 resolved_at timestamptz,
 resolved_by uuid,
 resolution text,
 unique(environment,rule,subject)
);

create table public.lumia_oracle_sales_log(
 id bigint generated always as identity primary key,
 at timestamptz not null default clock_timestamp(),
 environment text not null,
 action text not null check(action in('closed_auto','reopened','stock_changed')),
 stock_from integer not null,
 stock_to integer not null,
 actor uuid,
 note text,
 incidents bigint[] not null default '{}'
);

alter table public.lumia_oracle_guard enable row level security;
alter table public.lumia_oracle_capture_states enable row level security;
alter table public.lumia_oracle_incidents enable row level security;
alter table public.lumia_oracle_sales_log enable row level security;
revoke all on public.lumia_oracle_guard,public.lumia_oracle_capture_states,
 public.lumia_oracle_incidents,public.lumia_oracle_sales_log from public,anon,authenticated,service_role;

-- Lecture seule. Chaque ligne est un problème constaté à p_now.
create function public.lumia_oracle_findings(p_env text,p_now timestamptz)
returns table(rule text,subject text,closes boolean,since timestamptz)
language sql stable security definer set search_path='' as $$
 with o as (
  select x.*,s.state,(x.refunded_cents>=x.amount_cents) refunded
  from public.lumia_oracle_orders x left join public.lumia_oracle_capture_states s on s.order_id=x.id
  where x.environment=p_env
 ), stuck as (
  -- Engagé, sans réponse connue de PayPal. Un dossier déjà traité par un humain ne compte plus.
  select o.id,o.capture_started_at from o
  where o.capture_started_at is not null and o.paypal_capture_id is null and o.state is null
   and not exists(select from public.lumia_oracle_incidents i where i.environment=p_env
     and i.rule='payment_blocked' and i.subject=o.id::text and i.resolved_at is not null)
 ), late as (
  select * from stuck where capture_started_at<=p_now-interval '10 minutes'
 ), r as (
  select x.*,exists(select from o where o.paypal_order_id=coalesce(x.order_id,x.resource_id)) known,
   (x.attempts>=5 and x.received_at<=p_now-interval '30 minutes') failing
  from public.lumia_oracle_receipts x where x.environment=p_env and not x.finished
 ), unnotified as (
  select o.id,o.captured_at from o,public.lumia_oracle_guard g
  where o.paypal_capture_id is not null and not o.refunded and o.captured_at>=g.armed_at
   and not exists(select from public.lumia_oracle_receipts x where x.environment=p_env
     and x.kind='PAYMENT.CAPTURE.COMPLETED' and x.order_id=o.paypal_order_id)
 )
 -- Fermetures
 select 'payment_blocked',id::text,true,capture_started_at from late
  where capture_started_at<=p_now-interval '30 minutes' or (select count(*) from late)>=2
 union all select 'access_missing',id::text,true,captured_at from o
  where paypal_capture_id is not null and not refunded and (status<>'paid' or access_serial is null)
 union all select 'order_incomplete',id::text,true,captured_at from o
  where paypal_capture_id is not null and not refunded and (vat_bps is null or shipping is null)
   and captured_at<=p_now-interval '10 minutes'
 union all select 'notice_failed',event_id,true,received_at from r
  where failing and known and kind='PAYMENT.CAPTURE.COMPLETED'
 union all select 'notice_missing',id::text,true,captured_at from unnotified
  where captured_at<=p_now-interval '3 hours'
 -- Alertes simples : les ventes continuent
 union all select 'payment_slow',id::text,false,capture_started_at from late
 union all select 'payment_pending',id::text,false,capture_started_at from o
  where state='pending' and paypal_capture_id is null
 union all select 'payment_declined',id::text,false,capture_started_at from o
  where state='declined' and paypal_capture_id is null
 union all select 'notice_late',id::text,false,captured_at from unnotified
  where captured_at<=p_now-interval '1 hour'
 union all select 'notice_unlinked',event_id,false,received_at from r
  where failing and kind='PAYMENT.CAPTURE.COMPLETED' and not known
 union all select 'refund_unrecorded',event_id,false,received_at from r
  where failing and kind='PAYMENT.CAPTURE.REFUNDED'
 union all select 'approval_unpaid',r.event_id,false,r.received_at from r join o on o.paypal_order_id=r.resource_id
  where r.failing and r.kind='CHECKOUT.ORDER.APPROVED' and o.capture_started_at is null and o.paypal_capture_id is null
 union all select 'recovery_late',event_id,false,next_at from r
  where attempts<8 and next_at<=p_now-interval '15 minutes'
 union all select 'order_uncreated',id::text,false,created_at from o
  where paypal_order_id is null and created_at between p_now-interval '24 hours' and p_now-interval '10 minutes'
 union all select 'address_review',id::text,false,captured_at from o
  where paypal_capture_id is not null and not refunded and shipping->>'review'='true'
$$;

create function public.lumia_oracle_guard_tick(p_now timestamptz default clock_timestamp())
returns text language plpgsql security definer set search_path='' as $$
declare m public.lumia_oracle_mode; blocking bigint[];
begin
 -- Même verrou que la réservation de stock : aucune vente ne passe pendant la décision.
 select * into strict m from public.lumia_oracle_mode where singleton for update;
 insert into public.lumia_oracle_incidents as i(environment,rule,subject,closes,since,opened_at)
  select m.environment,f.rule,f.subject,f.closes,f.since,p_now from public.lumia_oracle_findings(m.environment,p_now) f
  on conflict(environment,rule,subject) do update set cleared_at=null
  where i.resolved_at is null and i.cleared_at is not null;
 update public.lumia_oracle_incidents i set cleared_at=p_now
  where i.environment=m.environment and i.cleared_at is null and i.resolved_at is null
   and not exists(select from public.lumia_oracle_findings(m.environment,p_now) f where f.rule=i.rule and f.subject=i.subject);
 update public.lumia_oracle_guard set last_tick_at=p_now where singleton;
 -- Une fermeture reste due tant qu'un humain n'a pas traité sa cause, même disparue.
 select array_agg(id order by id) into blocking from public.lumia_oracle_incidents
  where environment=m.environment and closes and resolved_at is null;
 if blocking is null then return 'ok'; end if;
 if m.stock_limit=0 then return 'already_closed'; end if;
 perform pg_catalog.set_config('lumia.sales_log','skip',true);
 update public.lumia_oracle_mode set stock_limit=0 where singleton;
 perform pg_catalog.set_config('lumia.sales_log','',true);
 insert into public.lumia_oracle_sales_log(environment,action,stock_from,stock_to,incidents)
  values(m.environment,'closed_auto',m.stock_limit,0,blocking);
 return 'closed';
end $$;

-- Aucune réouverture possible, même par une requête directe, tant qu'une cause est ouverte.
create function public.lumia_oracle_stock_lock() returns trigger
language plpgsql security definer set search_path='' as $$
begin
 if new.stock_limit>old.stock_limit and exists(select from public.lumia_oracle_incidents
   where environment=old.environment and closes and resolved_at is null)
 then raise exception 'sales_closed_by_guard'; end if;
 if coalesce(pg_catalog.current_setting('lumia.sales_log',true),'')<>'skip' then
  insert into public.lumia_oracle_sales_log(environment,action,stock_from,stock_to,note)
   values(new.environment,'stock_changed',old.stock_limit,new.stock_limit,'Modification directe en base');
 end if;
 return new;
end $$;
create trigger lumia_oracle_stock_lock before update of stock_limit on public.lumia_oracle_mode
 for each row when (old.stock_limit is distinct from new.stock_limit) execute function public.lumia_oracle_stock_lock();

create function public.lumia_oracle_guard_owner(p_actor uuid,p_note text) returns void
language plpgsql stable security definer set search_path='' as $$
begin
 if p_actor is null or not exists(select from public.booking_practitioners where slug='sebastien-seguin' and owner_id=p_actor)
 then raise exception 'forbidden'; end if;
 if length(trim(coalesce(p_note,''))) not between 10 and 500 then raise exception 'note_required'; end if;
end $$;

create function public.lumia_oracle_resolve_incident(p_id bigint,p_actor uuid,p_note text)
returns text language plpgsql security definer set search_path='' as $$
begin
 perform public.lumia_oracle_guard_owner(p_actor,p_note);
 update public.lumia_oracle_incidents set resolved_at=clock_timestamp(),resolved_by=p_actor,resolution=trim(p_note)
  where id=p_id and resolved_at is null;
 if not found then raise exception 'incident_unavailable'; end if;
 return 'resolved';
end $$;

create function public.lumia_oracle_reopen_sales(p_actor uuid,p_note text)
returns integer language plpgsql security definer set search_path='' as $$
declare m public.lumia_oracle_mode; last public.lumia_oracle_sales_log;
begin
 perform public.lumia_oracle_guard_owner(p_actor,p_note);
 -- Contrôle refait à l'instant de la réouverture.
 perform public.lumia_oracle_guard_tick();
 select * into strict m from public.lumia_oracle_mode where singleton for update;
 if exists(select from public.lumia_oracle_incidents where environment=m.environment and closes and resolved_at is null)
 then raise exception 'incidents_open'; end if;
 if m.stock_limit>0 then raise exception 'already_open'; end if;
 select * into last from public.lumia_oracle_sales_log where environment=m.environment order by id desc limit 1;
 if last.action is distinct from 'closed_auto' then raise exception 'not_closed_by_guard'; end if;
 perform pg_catalog.set_config('lumia.sales_log','skip',true);
 update public.lumia_oracle_mode set stock_limit=last.stock_from where singleton;
 perform pg_catalog.set_config('lumia.sales_log','',true);
 insert into public.lumia_oracle_sales_log(environment,action,stock_from,stock_to,actor,note,incidents)
  values(m.environment,'reopened',0,last.stock_from,p_actor,trim(p_note),last.incidents);
 return last.stock_from;
end $$;

create function public.lumia_oracle_note_capture(p_id uuid,p_state text)
returns void language sql security definer set search_path='' as $$
 insert into public.lumia_oracle_capture_states(order_id,state)
  select id,p_state from public.lumia_oracle_orders where id=p_id and paypal_capture_id is null
 on conflict(order_id) do update set state=excluded.state,noted_at=now()
$$;

-- Aucune donnée client dans ce résumé.
create function public.lumia_oracle_guard_status() returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('environment',m.environment,'stock',m.stock_limit,
  'sold',(select count(*) from public.lumia_oracle_orders o where o.environment=m.environment
    and (o.capture_started_at is not null or o.paypal_capture_id is not null)),
  'lastTick',g.last_tick_at,'stale',coalesce(g.last_tick_at<now()-interval '10 minutes',true),
  'closedAuto',m.stock_limit=0 and coalesce((select l.action='closed_auto' from public.lumia_oracle_sales_log l
    where l.environment=m.environment order by l.id desc limit 1),false),
  'incidents',coalesce((select jsonb_agg(jsonb_build_object('id',i.id,'rule',i.rule,'subject',i.subject,'closes',i.closes,
     'since',i.since,'openedAt',i.opened_at,'clearedAt',i.cleared_at) order by i.closes desc,i.id)
    from public.lumia_oracle_incidents i where i.environment=m.environment and i.resolved_at is null
     and (i.closes or i.cleared_at is null)),'[]'::jsonb),
  'history',coalesce((select jsonb_agg(h order by h->>'at' desc) from (
     select jsonb_build_object('at',l.at,'action',l.action,'from',l.stock_from,'to',l.stock_to,'note',l.note,
      'causes',(select jsonb_agg(distinct i.rule) from public.lumia_oracle_incidents i where i.id=any(l.incidents))) h
     from public.lumia_oracle_sales_log l where l.environment=m.environment order by l.id desc limit 20) a),'[]'::jsonb),
  'resolved',coalesce((select jsonb_agg(h order by h->>'resolvedAt' desc) from (
     select jsonb_build_object('rule',i.rule,'subject',i.subject,'openedAt',i.opened_at,'resolvedAt',i.resolved_at,'note',i.resolution) h
     from public.lumia_oracle_incidents i where i.environment=m.environment and i.resolved_at is not null
     order by i.resolved_at desc limit 20) b),'[]'::jsonb))
 from public.lumia_oracle_mode m,public.lumia_oracle_guard g where m.singleton and g.singleton
$$;

revoke all on function public.lumia_oracle_findings(text,timestamptz),public.lumia_oracle_guard_tick(timestamptz),
 public.lumia_oracle_stock_lock(),public.lumia_oracle_guard_owner(uuid,text),public.lumia_oracle_resolve_incident(bigint,uuid,text),
 public.lumia_oracle_reopen_sales(uuid,text),public.lumia_oracle_note_capture(uuid,text),public.lumia_oracle_guard_status()
 from public,anon,authenticated,service_role;
grant execute on function public.lumia_oracle_resolve_incident(bigint,uuid,text),public.lumia_oracle_reopen_sales(uuid,text),
 public.lumia_oracle_note_capture(uuid,text),public.lumia_oracle_guard_status() to service_role;
