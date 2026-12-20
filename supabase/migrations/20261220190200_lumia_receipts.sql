-- New databases default to Sandbox. Live requires a separate explicit DB decision.
create table public.lumia_oracle_mode(singleton boolean primary key check(singleton),
 environment text not null check(environment in ('live','sandbox')));
insert into public.lumia_oracle_mode values(true,'sandbox');
create table public.lumia_oracle_receipts(
 environment text not null check(environment in ('live','sandbox')),
 event_id text not null, kind text not null check(kind in ('CHECKOUT.ORDER.APPROVED','PAYMENT.CAPTURE.COMPLETED','PAYMENT.CAPTURE.REFUNDED')),
 resource_id text not null, order_id text, attempts integer not null default 0 check(attempts between 0 and 8),
 next_at timestamptz not null default '-infinity', finished boolean not null default false,
 received_at timestamptz not null default now(), primary key(environment,event_id)
);
create index lumia_receipts_due on public.lumia_oracle_receipts(environment,next_at) where not finished;
alter table public.lumia_oracle_mode enable row level security;
alter table public.lumia_oracle_receipts enable row level security;
revoke all on public.lumia_oracle_mode,public.lumia_oracle_receipts from public,anon,authenticated,service_role;
grant select on public.lumia_oracle_mode to service_role;
grant select,insert,update on public.lumia_oracle_receipts to service_role;
-- Force callers through the environment-checked settlement wrapper.
revoke execute on function public.lumia_oracle_confirm(uuid,text,text,jsonb) from service_role;
create or replace function public.lumia_oracle_settle(p_id uuid,p_order text,p_capture text,p_shipping jsonb,
 p_vat integer,p_fee integer,p_time timestamptz) returns text
 language plpgsql security definer set search_path='' as $$
declare o public.lumia_oracle_orders; result text;
begin
 select * into strict o from public.lumia_oracle_orders where id=p_id for update;
 if o.environment is distinct from (select environment from public.lumia_oracle_mode where singleton) or p_time is null or p_vat is null then raise exception 'invalid_settlement';end if;
 result:=public.lumia_oracle_confirm(p_id,p_order,p_capture,p_shipping);
 if o.vat_bps is null then
   update public.lumia_oracle_orders set vat_bps=p_vat,paypal_fee_cents=p_fee,
    captured_at=p_time,dispatch_notice_at=now() where id=p_id;
 elsif o.paypal_fee_cents is null and p_fee is not null then
   update public.lumia_oracle_orders set paypal_fee_cents=p_fee where id=p_id;
 end if;
 return result;
end $$;

create or replace function public.lumia_oracle_refund(p_capture text,p_refund text,p_cents integer,p_fee_credit integer,p_time timestamptz)
 returns text language plpgsql security definer set search_path='' as $$
declare o public.lumia_oracle_orders; old public.lumia_oracle_refunds; total integer; delta integer;
begin
 select * into strict o from public.lumia_oracle_orders where paypal_capture_id=p_capture for update;
 if o.environment is distinct from (select environment from public.lumia_oracle_mode where singleton) or o.status not in ('paid','paid_review') or o.vat_bps is null or p_time<o.captured_at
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
