-- « Virement reçu » : ouvre la commande d'une personne à qui le RIB a été envoyé.
alter table public.payment_help drop constraint payment_help_status_check;
alter table public.payment_help add constraint payment_help_status_check
 check(status in ('pending','sending','sent','paid','skipped','review','opening','received'));
alter table public.payment_help add column opening_at timestamptz, add column received_at timestamptz, add column received_by uuid;

-- RIB envoyés, sans règlement depuis, et virements ouverts ces 30 derniers jours.
create function public.payment_help_waiting() returns setof public.payment_help language sql stable security definer set search_path='' as $$
 select h.* from public.payment_help h
 where (h.status in ('sent','review') and not public.payment_help_settled(h)) or h.status='opening'
  or (h.status='received' and h.received_at>now()-interval '30 days')
 order by (h.status='received'),coalesce(h.received_at,h.sent_at,h.created_at) desc limit 100
$$;

-- Une seule ouverture à la fois. Une ouverture interrompue peut être reprise : chaque
-- étape porte la même référence de virement et ne se refait jamais en double.
create function public.payment_help_receive(p_id uuid,p_actor uuid) returns text language plpgsql security definer set search_path='' as $$
declare r public.payment_help;
begin
 if p_actor is null then return 'forbidden'; end if;
 select * into r from public.payment_help where id=p_id for update;
 if not found then return 'gone'; end if;
 if r.status='received' then return 'received'; end if;
 if r.status='opening' then
  if r.opening_at>now()-interval '2 minutes' then return 'busy'; end if;
 elsif r.status in ('sent','review') then
  if public.payment_help_settled(r) then return 'paid'; end if;
 else return 'gone'; end if;
 update public.payment_help set status='opening',opening_at=now(),received_by=p_actor where id=p_id;
 return 'opening';
end $$;

-- 'received' : ouverte. 'waiting' : rien n'a été écrit. 'retry' : à reprendre tout de suite.
create function public.payment_help_received(p_id uuid,p_result text) returns boolean language plpgsql security definer set search_path='' as $$
begin
 update public.payment_help set
  status=case p_result when 'received' then 'received' when 'waiting' then case when sent_at is null then 'review' else 'sent' end else 'opening' end,
  received_at=case when p_result='received' then now() end,opening_at=null
 where id=p_id and status='opening' and p_result in ('received','waiting','retry');
 return found;
end $$;

-- Oracle : même réservation de stock et même enregistrement que par PayPal, en une seule fois.
create function public.payment_help_open_oracle(p_order text,p_ref text,p_shipping jsonb,p_vat integer)
returns text language plpgsql security definer set search_path='' as $$
declare o public.lumia_oracle_orders; claim text;
begin
 if p_ref is null or p_ref !~ '^VIREMENT-MIA-[0-9A-F]{8}$' or p_shipping is null or p_vat is null then raise exception 'invalid_transfer'; end if;
 select * into o from public.lumia_oracle_orders where paypal_order_id=p_order;
 if not found then return 'gone'; end if;
 if o.paypal_capture_id is not null then return case when o.paypal_capture_id=p_ref then o.status else 'already_paid' end; end if;
 claim:=public.lumia_claim_oracle_stock(o.environment,o.id,p_order,o.declines);
 if claim<>'claimed' then return claim; end if;
 return public.lumia_oracle_settle(o.id,p_order,p_ref,p_shipping,p_vat,0,now());
end $$;

revoke all on function public.payment_help_waiting(), public.payment_help_receive(uuid,uuid), public.payment_help_received(uuid,text),
 public.payment_help_open_oracle(text,text,jsonb,integer) from public, anon, authenticated;
grant execute on function public.payment_help_waiting(), public.payment_help_receive(uuid,uuid), public.payment_help_received(uuid,text),
 public.payment_help_open_oracle(text,text,jsonb,integer) to service_role;

-- Surveillance des ventes : identique, sauf l'attente d'un avis PayPal pour un virement.
do $m$
declare d text:=pg_get_functiondef('public.lumia_oracle_findings(text,timestamptz)'::regprocedure);
 a text:=E'and o.captured_at>=g.armed_at\n';
begin
 if (length(d)-length(replace(d,a,'')))/length(a)<>1 then raise exception 'findings_changed'; end if;
 execute replace(d,a,a||E'   -- Une commande réglée par virement n''aura jamais d''avis PayPal.\n   and o.paypal_capture_id not like ''VIREMENT-MIA-%''\n');
end $m$;
