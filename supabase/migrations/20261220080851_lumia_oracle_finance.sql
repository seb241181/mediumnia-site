-- TEST: freeze VAT on capture. No default tax rate for live sales.
alter table public.lumia_oracle_orders
 add column vat_bps integer check(vat_bps between 0 and 10000),
 add column paypal_fee_cents integer check(paypal_fee_cents between 0 and amount_cents),
 add column refunded_cents integer not null default 0 check(refunded_cents between 0 and amount_cents),
 add column dispatch_notice_at timestamptz,
 add column dispatch_seen_at timestamptz;
create table public.lumia_oracle_refunds(
 refund_id text primary key check(refund_id ~ '^[A-Za-z0-9_-]{8,128}$'),
 order_id uuid not null references public.lumia_oracle_orders(id),
 refunded_at timestamptz not null,
 cents integer not null check(cents>0),
 net_cents integer check(net_cents between 0 and cents),
 fee_credit_cents integer check(fee_credit_cents between 0 and cents)
);
create index lumia_oracle_refund_idx on public.lumia_oracle_refunds(order_id);
create index lumia_oracle_refund_time on public.lumia_oracle_refunds(refunded_at);
create index lumia_oracle_capture_time on public.lumia_oracle_orders(environment,captured_at);
alter table public.lumia_oracle_refunds enable row level security;
revoke all on public.lumia_oracle_refunds from public,anon,authenticated,service_role;
grant select on public.lumia_oracle_refunds to service_role;

-- Serialized wrapper around the original atomic grant. A retry never changes the tax snapshot.
create function public.lumia_oracle_settle(p_id uuid,p_order text,p_capture text,p_shipping jsonb,
 p_vat integer,p_fee integer,p_time timestamptz) returns text
 language plpgsql security definer set search_path='' as $$
declare o public.lumia_oracle_orders; result text;
begin
 select * into strict o from public.lumia_oracle_orders where id=p_id for update;
 if o.environment<>'sandbox' or p_time is null or p_vat is null then raise exception 'invalid_settlement';end if;
 result:=public.lumia_oracle_confirm(p_id,p_order,p_capture,p_shipping);
 if o.vat_bps is null then
   update public.lumia_oracle_orders set vat_bps=p_vat,paypal_fee_cents=p_fee,
    captured_at=p_time,dispatch_notice_at=now() where id=p_id;
 elsif o.paypal_fee_cents is null and p_fee is not null then
   update public.lumia_oracle_orders set paypal_fee_cents=p_fee where id=p_id;
 end if;
 return result;
end $$;

create function public.lumia_oracle_refund(p_capture text,p_refund text,p_cents integer,p_fee_credit integer,p_time timestamptz)
 returns text language plpgsql security definer set search_path='' as $$
declare o public.lumia_oracle_orders; old public.lumia_oracle_refunds; total integer; delta integer;
begin
 select * into strict o from public.lumia_oracle_orders where paypal_capture_id=p_capture for update;
 if o.environment<>'sandbox' or o.status not in ('paid','paid_review') or o.vat_bps is null or p_time<o.captured_at
 then raise exception 'unsettled_order'; end if;
 perform pg_catalog.pg_advisory_xact_lock(727191,500);
 select * into old from public.lumia_oracle_refunds where refund_id=p_refund;
 if found then
  if old.order_id<>o.id or old.cents is distinct from p_cents or old.fee_credit_cents is distinct from p_fee_credit then raise exception 'refund_mismatch';end if;
  return 'replay';
 end if;
 total:=o.refunded_cents+p_cents;
 if total>o.amount_cents or (p_fee_credit is not null and o.paypal_fee_cents is not null and
  p_fee_credit+(select coalesce(sum(fee_credit_cents),0) from public.lumia_oracle_refunds where order_id=o.id)>o.paypal_fee_cents)
 then raise exception 'refund_exceeds_sale';end if;
 delta:=round(total*10000.0/(10000+o.vat_bps))-round(o.refunded_cents*10000.0/(10000+o.vat_bps));
 insert into public.lumia_oracle_refunds values(p_refund,o.id,p_time,p_cents,delta,p_fee_credit);
 update public.lumia_oracle_orders set refunded_cents=total where id=o.id;
 if total=o.amount_cents and o.access_serial is not null and not exists(
  select from public.lumia_oracle_orders where access_serial=o.access_serial and status='paid' and refunded_cents<amount_cents)
 then
  update public.lumia_collector_access set suspended_at=now() where serial=o.access_serial
    and source in ('purchase','gift_purchase') and suspended_at is null
    and not exists(select from public.lumia_access_log where serial=o.access_serial and source in ('legacy','gift') and operation='grant');
  if found then
   insert into public.lumia_access_log(actor,serial,operation,source)values(null,o.access_serial,'refund_suspend','paypal');
  end if;
 end if;
 return case when total=o.amount_cents then 'refunded' else 'partial' end;
end $$;
revoke all on function public.lumia_oracle_settle(uuid,text,text,jsonb,integer,integer,timestamptz),
 public.lumia_oracle_refund(text,text,integer,integer,timestamptz) from public,anon,authenticated;
grant execute on function public.lumia_oracle_settle(uuid,text,text,jsonb,integer,integer,timestamptz),
 public.lumia_oracle_refund(text,text,integer,integer,timestamptz) to service_role;
create or replace function public.lumia_manage_with_source(p_actor uuid,p_email text,p_hash text,p_op text,p_source text)
returns text language plpgsql security definer set search_path='' as $$
declare n integer;
begin
 if not exists(select from public.booking_practitioners where slug='sebastien-seguin' and owner_id=p_actor) then raise exception 'forbidden';end if;
 if p_op<>'grant' then return public.lumia_manage(p_actor,p_email,p_hash,p_op);end if;
 if p_source not in ('legacy','gift') then raise exception 'invalid_source';end if;
 n:=public.lumia_allocate_access(p_email,p_hash,p_source,p_actor);
 if n is null then return 'review';end if;
 if not exists(select from public.lumia_access_log where serial=n and source=p_source and operation='grant') then
   insert into public.lumia_access_log(actor,serial,operation,source)values(p_actor,n,'grant',p_source);
 end if;
 if exists(select from public.lumia_collector_access where serial=n and owner_id is not null and claimed_at is not null) then return 'active';end if;
 return 'reserved';
end $$;
