-- Additive: preserve allocated serials, history and existing accounts.
alter table public.lumia_collector_access drop constraint lumia_collector_access_serial_check;
alter table public.lumia_collector_access alter column serial type integer;
alter table public.lumia_collector_access add check(serial>0);
alter table public.lumia_collector_access add column source text not null default 'historical'
  check(source in ('historical','legacy','gift','purchase','gift_purchase'));
alter table public.lumia_access_log alter column serial type integer;
alter table public.lumia_access_log alter column actor drop not null;
alter table public.lumia_access_log add column source text not null default 'historical';
-- Widen the return type alongside the serial column. This function was server-only.
drop function public.lumia_match_email(text,uuid);
create function public.lumia_match_email(p_hash text,p_user uuid)
returns table(serial integer) language plpgsql security invoker set search_path='' as $$
begin
 if p_hash is null or p_hash !~ '^[0-9a-f]{64}$' or p_user is null then return; end if;
 perform pg_catalog.pg_advisory_xact_lock(727191,500);
 if not exists(select from public.lumia_collector_access where owner_id=p_user) then
   update public.lumia_collector_access set owner_id=p_user,claimed_at=now()
    where email_hash=p_hash and issued_at is not null and suspended_at is null and owner_id is null and claimed_at is null;
 else
   update public.lumia_collector_access set email_hash=p_hash
    where lumia_collector_access.serial=(select min(a.serial) from public.lumia_collector_access a where a.owner_id=p_user)
      and not exists(select from public.lumia_collector_access where email_hash=p_hash);
 end if;
 return query select l.serial from public.lumia_collector_access l where l.owner_id=p_user and l.suspended_at is null and l.claimed_at is not null;
end $$;
create table public.lumia_oracle_orders (
 id uuid primary key, secret_hash text not null check(length(secret_hash)=64),
 buyer_email text not null, beneficiary_email text not null, beneficiary_hash text not null check(length(beneficiary_hash)=64),
 terms_version text not null, terms_accepted_at timestamptz not null default now(),
 amount_cents integer not null default 3469 check(amount_cents=3469),
 environment text not null check(environment in ('sandbox','live')),
 paypal_order_id text unique, approval_url text, capture_started_at timestamptz,
 paypal_capture_id text unique, captured_at timestamptz, shipping jsonb,
 access_serial integer references public.lumia_collector_access(serial),
 status text not null default 'created' check(status in ('created','paid','paid_review')),
 created_at timestamptz not null default now()
);
create table public.lumia_access_notifications (
 id bigint generated always as identity primary key,
 serial integer not null unique references public.lumia_collector_access(serial),
 recipient text not null, created_at timestamptz not null default now(),
 sent_at timestamptz, provider_id text, lease_at timestamptz
);
alter table public.lumia_oracle_orders enable row level security;
alter table public.lumia_access_notifications enable row level security;
revoke all on public.lumia_oracle_orders,public.lumia_access_notifications from public,anon,authenticated,service_role;
grant select,insert,update on public.lumia_oracle_orders,public.lumia_access_notifications to service_role;
-- Both payment and owner routes serialize entitlement allocation under the existing lock.
create function public.lumia_allocate_access(p_email text,p_hash text,p_source text,p_actor uuid)
returns integer language plpgsql security definer set search_path='' as $$
declare u uuid; rec public.lumia_collector_access; n integer;
begin
 if p_hash is null or p_hash !~ '^[0-9a-f]{64}$' or p_email is null or
    p_source not in ('legacy','gift','purchase','gift_purchase') then raise exception 'invalid_access'; end if;
 if p_source in ('legacy','gift') and not exists(select from public.booking_practitioners where slug='sebastien-seguin' and owner_id=p_actor)
 then raise exception 'forbidden'; end if;
 perform pg_catalog.pg_advisory_xact_lock(727191,500);
 select id into u from auth.users where lower(email)=p_email and email_confirmed_at is not null;
 select * into rec from public.lumia_collector_access where owner_id=u or email_hash=p_hash
   order by (owner_id is not distinct from u and u is not null) desc limit 1 for update;
 if rec.serial is not null then
   if rec.suspended_at is not null or (rec.claimed_at is not null and rec.owner_id is null) or
     (rec.owner_id is not null and rec.owner_id is distinct from u) or
     (rec.owner_id=u and exists(select from public.lumia_collector_access where email_hash=p_hash and serial<>rec.serial))
     then return null; end if;
   return rec.serial;
 end if;
 select serial into n from public.lumia_collector_access where issued_at is null order by serial limit 1 for update;
 if n is null then
   select coalesce(max(serial),0)+1 into n from public.lumia_collector_access;
   insert into public.lumia_collector_access(serial)values(n);
 end if;
 update public.lumia_collector_access set issued_at=now(),email_hash=p_hash,source=p_source where serial=n;
 insert into public.lumia_access_log(actor,serial,operation,source)values(p_actor,n,'grant',p_source);
 insert into public.lumia_access_notifications(serial,recipient)values(n,p_email) on conflict(serial) do nothing;
 return n;
end $$;
-- Keep an independent order per real purchase, including repeated purchases for
-- the same recipient. A payment and its access allocation commit together.
create function public.lumia_oracle_confirm(p_id uuid,p_order text,p_capture text,p_shipping jsonb)
returns text language plpgsql security definer set search_path='' as $$
declare o public.lumia_oracle_orders; n integer; origin text;
begin
 select * into o from public.lumia_oracle_orders where id=p_id for update;
 if not found or o.paypal_order_id is distinct from p_order or p_capture is null or length(p_capture) not between 1 and 128 then raise exception 'invalid_order'; end if;
 if o.paypal_capture_id is not null then
   if o.paypal_capture_id<>p_capture then raise exception 'capture_mismatch';end if;
   return o.status;
 end if;
 origin:=case when o.buyer_email=o.beneficiary_email then 'purchase' else 'gift_purchase' end;
 n:=public.lumia_allocate_access(o.beneficiary_email,o.beneficiary_hash,origin,null);
 update public.lumia_oracle_orders set paypal_capture_id=p_capture,captured_at=now(),shipping=p_shipping,access_serial=n,
   status=case when n is null then 'paid_review' else 'paid' end where id=p_id;
 return case when n is null then 'paid_review' else 'paid' end;
end $$;
create function public.lumia_manage_with_source(p_actor uuid,p_email text,p_hash text,p_op text,p_source text)
returns text language plpgsql security definer set search_path='' as $$
declare n integer;
begin
 if not exists(select from public.booking_practitioners where slug='sebastien-seguin' and owner_id=p_actor) then raise exception 'forbidden';end if;
 if p_op<>'grant' then return public.lumia_manage(p_actor,p_email,p_hash,p_op);end if;
 if p_source not in ('legacy','gift') then raise exception 'invalid_source';end if;
 n:=public.lumia_allocate_access(p_email,p_hash,p_source,p_actor);
 if n is null then return 'review';end if;
 if exists(select from public.lumia_collector_access where serial=n and owner_id is not null and claimed_at is not null) then return 'active';end if;
 return 'reserved';
end $$;
revoke all on function public.lumia_match_email(text,uuid),public.lumia_allocate_access(text,text,text,uuid),
 public.lumia_oracle_confirm(uuid,text,text,jsonb),public.lumia_manage_with_source(uuid,text,text,text,text) from public,anon,authenticated;
grant execute on function public.lumia_match_email(text,uuid),public.lumia_oracle_confirm(uuid,text,text,jsonb),
 public.lumia_manage_with_source(uuid,text,text,text,text) to service_role;
-- The allocator is invoked by the two security-definer entry points only.
revoke execute on function public.lumia_allocate_access(text,text,text,uuid) from service_role;
