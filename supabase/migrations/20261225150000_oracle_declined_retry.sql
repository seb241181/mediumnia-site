-- Carte refusée : le refus certain de PayPal libère la commande et son coffret.
-- Le client peut réessayer sur la même commande PayPal, encaissable une seule fois.
alter table public.lumia_oracle_orders
 add column declines integer not null default 0 check(declines>=0),
 add column declined_at timestamptz;

drop function public.lumia_claim_oracle_stock(text,uuid,text);
create function public.lumia_claim_oracle_stock(p_environment text,p_id uuid,p_order text,p_declines integer default 0)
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
   -- Après un refus, seule une reprise demandée par le client peut relancer le paiement.
   if o.declines is distinct from p_declines then return 'declined'; end if;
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
revoke all on function public.lumia_claim_oracle_stock(text,uuid,text,integer) from public,anon,authenticated;
grant execute on function public.lumia_claim_oracle_stock(text,uuid,text,integer) to service_role;

-- Appelée seulement après un refus certain, relu chez PayPal. Rejouable sans effet.
create function public.lumia_oracle_release_declined(p_id uuid,p_order text)
returns integer language plpgsql security definer set search_path='' as $$
declare o public.lumia_oracle_orders;
begin
 select * into o from public.lumia_oracle_orders where id=p_id and paypal_order_id=p_order for update;
 if not found or o.paypal_capture_id is not null then raise exception 'invalid_order'; end if;
 if o.capture_started_at is null then return o.declines; end if;
 update public.lumia_oracle_orders set capture_started_at=null,declined_at=clock_timestamp(),declines=o.declines+1 where id=p_id;
 return o.declines+1;
end $$;
revoke all on function public.lumia_oracle_release_declined(uuid,text) from public,anon,authenticated;
grant execute on function public.lumia_oracle_release_declined(uuid,text) to service_role;

-- Surveillance : une réponse PayPal d'un ancien essai n'excuse pas l'essai suivant,
-- et l'alerte « carte refusée » s'efface d'elle-même après 24 heures.
create or replace function public.lumia_oracle_findings(p_env text,p_now timestamptz)
returns table(rule text,subject text,closes boolean,since timestamptz)
language sql stable security definer set search_path='' as $$
 with o as (
  select x.*,case when s.noted_at>=x.capture_started_at then s.state end state,(x.refunded_cents>=x.amount_cents) refunded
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
 union all select 'payment_declined',id::text,false,declined_at from o
  where paypal_capture_id is null and declined_at>p_now-interval '24 hours'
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
