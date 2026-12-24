-- Cumulative ceiling per environment, including uncertain captures. Never guess restocks.
alter table public.lumia_oracle_mode add column stock_limit integer not null default 0 check(stock_limit>=0);

create function public.lumia_claim_oracle_stock(p_environment text,p_id uuid,p_order text)
returns text language plpgsql security definer set search_path='' as $$
declare ceiling integer; o public.lumia_oracle_orders;
begin
 select stock_limit into ceiling from public.lumia_oracle_mode
 where singleton and environment=p_environment for update;
 if not found then return 'closed'; end if;
 if p_id is not null then
   select * into o from public.lumia_oracle_orders where id=p_id and environment=p_environment
     and paypal_order_id=p_order and status='created' and amount_cents=3469 for update;
   if not found or o.capture_started_at is not null or o.paypal_capture_id is not null then return 'review'; end if;
   if exists(select from public.lumia_oracle_orders x where x.environment=p_environment and x.id<>p_id
     and x.beneficiary_hash=o.beneficiary_hash and lower(trim(x.buyer_email))=lower(trim(o.buyer_email))
     and ((x.capture_started_at is not null and x.paypal_capture_id is null)
       or (x.paypal_capture_id is not null and coalesce(x.captured_at,x.capture_started_at,x.created_at)>now()-interval '24 hours')))
   then return 'duplicate'; end if;
 end if;
 if ceiling <= (select count(*) from public.lumia_oracle_orders where environment=p_environment
    and (capture_started_at is not null or paypal_capture_id is not null)) then return 'closed'; end if;
 if p_id is null then return 'available'; end if;
 update public.lumia_oracle_orders set capture_started_at=clock_timestamp() where id=p_id;
 return 'claimed';
end $$;
revoke all on function public.lumia_claim_oracle_stock(text,uuid,text) from public,anon,authenticated;
grant execute on function public.lumia_claim_oracle_stock(text,uuid,text) to service_role;
