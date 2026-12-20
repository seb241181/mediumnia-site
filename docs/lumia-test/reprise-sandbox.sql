-- Archive du test, déjà appliqué uniquement sur le laboratoire. Ne pas rejouer.
create table public.lumia_qa_capture_queue(
 order_uuid uuid primary key references public.lumia_oracle_orders(id),
 expected text unique not null, hook text not null, shipping jsonb not null, event_id text unique, capture text unique,
 fee integer check(fee between 0 and 3469), captured timestamptz, received timestamptz,
 attempts int not null default 0, next_at timestamptz default now(), finished timestamptz, outcome text,
 interrupt_once boolean not null default false);
alter table public.lumia_qa_capture_queue enable row level security;
revoke all on public.lumia_qa_capture_queue from public,anon,authenticated,service_role;
grant select,insert,update on public.lumia_qa_capture_queue to service_role;
create function public.lumia_qa_capture_tick() returns void language plpgsql security invoker set search_path='' as $$
declare q public.lumia_qa_capture_queue; result text;
begin
 for q in select * from public.lumia_qa_capture_queue where received is not null and finished is null and attempts<8 and next_at<=now() order by received limit 5 for update skip locked loop
  begin
   if q.event_id is null or q.captured is null or q.capture is null or not exists(select 1 from public.lumia_oracle_orders where id=q.order_uuid and paypal_order_id=q.expected and environment='sandbox' and amount_cents=3469 and capture_started_at is not null and buyer_email like 'qa-oracle-%@example.invalid' and beneficiary_email=buyer_email and refunded_cents=0) then raise exception 'invalid';end if;
   result:=public.lumia_oracle_settle(q.order_uuid,q.expected,q.capture,q.shipping,2000,q.fee,q.captured);
   if q.interrupt_once and q.attempts=0 then raise exception 'qa_failure'; end if;
   update public.lumia_qa_capture_queue set finished=clock_timestamp(),outcome=result,attempts=attempts+1,shipping='{}' where order_uuid=q.order_uuid;
  exception when others then
   update public.lumia_qa_capture_queue set attempts=attempts+1,outcome=case when attempts>=7 then 'review' else 'retry' end,next_at=now()+make_interval(secs=>least(1800,30*(2^attempts)::int)) where order_uuid=q.order_uuid;
  end;
 end loop;
end $$;
revoke all on function public.lumia_qa_capture_tick() from public,anon,authenticated,service_role;
select cron.schedule('lumia-qa-capture-recovery','*/2 * * * *','select public.lumia_qa_capture_tick()');
