-- Additive. No backfill. The owner is checked again inside each decision.
create table public.rdv_incomplete_followup (
  id uuid primary key references public.rdv_booking_holds(id) on delete cascade,
  practitioner_id uuid not null references public.booking_practitioners(id),
  state text not null check (state in ('todo','contacted','waiting','resolved','stop')),
  actor uuid,
  changed_at timestamptz not null default clock_timestamp(),
  version integer not null default 1,
  history jsonb not null default '[]',
  mail_state text check (mail_state in ('claimed','sent','review')),
  mail_key text unique
);
alter table public.rdv_incomplete_followup enable row level security;
revoke all on public.rdv_incomplete_followup from public, anon, authenticated, service_role;
grant select,insert,update on public.rdv_incomplete_followup to service_role;

create function public.rdv_set_incomplete_followup(p_practitioner uuid,p_actor uuid,p_hold uuid,p_state text,p_version integer)
returns boolean language plpgsql security invoker set search_path=public,pg_temp as $$
declare event jsonb;
begin
  perform 1 from rdv_booking_holds h join booking_practitioners b on b.id=h.practitioner_id
    where h.id=p_hold and b.id=p_practitioner and b.owner_id=p_actor
      and h.converted_booking_id is null and h.expires_at<=now() for update of h;
  if not found then return false; end if;
  event=jsonb_build_array(jsonb_build_object('actor',p_actor,'state',p_state,'at',clock_timestamp()));
  if p_version=0 then
    insert into rdv_incomplete_followup(id,practitioner_id,state,actor,history)
      values(p_hold,p_practitioner,p_state,p_actor,event) on conflict do nothing;
  else
    update rdv_incomplete_followup set state=p_state,actor=p_actor,history=history||event,
      version=version+1,changed_at=clock_timestamp()
      where id=p_hold and practitioner_id=p_practitioner and version=p_version and mail_state is distinct from 'claimed';
  end if;
  return found;
end $$;

-- Empty until explicit activation by a database administrator. No backdating.
create table public.rdv_incomplete_notice_activation (
  practitioner_id uuid primary key references public.booking_practitioners(id),
  enabled_at timestamptz not null default clock_timestamp()
);
alter table public.rdv_incomplete_notice_activation enable row level security;
revoke all on public.rdv_incomplete_notice_activation from public,anon,authenticated,service_role;
grant select on public.rdv_incomplete_notice_activation to service_role;
create function public.rdv_stamp_notice_activation() returns trigger language plpgsql set search_path=public,pg_temp as $$
begin
  new.enabled_at=clock_timestamp();
  return new;
end $$;
create trigger stamp_activation before insert or update on public.rdv_incomplete_notice_activation
  for each row execute function public.rdv_stamp_notice_activation();

-- Only callable after a read-only PayPal check. An existing manual decision vetoes sending.
create function public.rdv_claim_incomplete_notice(p_hold uuid,p_order text,p_env text,p_since timestamptz,p_email text,p_cents integer)
returns boolean language plpgsql security invoker set search_path=public,pg_temp as $$
declare h rdv_booking_holds%rowtype;
begin
  select * into h from rdv_booking_holds where id=p_hold and created_at>=p_since
    and expires_at<=now() and starts_at>now() and converted_booking_id is null
    and status in ('payment_pending','expired') and lower(trim(customer_email))=p_email for update;
  if not found then return false; end if;
  perform 1 from rdv_incomplete_notice_activation where practitioner_id=h.practitioner_id and enabled_at=p_since;
  if not found then return false; end if;
  perform 1 from rdv_paypal_payments where hold_id=h.id and paypal_order_id=p_order
    and amount_cents=p_cents and amount_cents=h.reservation_payment_cents and currency=h.currency and paypal_env=p_env and status in ('expired','order_pending') and capture_attempts=0
    and paypal_capture_id is null and captured_at is null and last_error_code is null for update;
  if not found then return false; end if;
  if exists(select from bookings b where b.practitioner_id=h.practitioner_id
    and (b.created_at>=h.created_at or b.starts_at=h.starts_at)
    and (lower(trim(b.customer_email))=p_email or (right(regexp_replace(h.customer_phone,'[^0-9]','','g'),9)<>'' and right(regexp_replace(b.customer_phone,'[^0-9]','','g'),9)=right(regexp_replace(h.customer_phone,'[^0-9]','','g'),9))))
    or exists(select from rdv_booking_holds x where x.practitioner_id=h.practitioner_id and x.id<>h.id
      and (lower(trim(x.customer_email))=p_email or (right(regexp_replace(h.customer_phone,'[^0-9]','','g'),9)<>'' and right(regexp_replace(x.customer_phone,'[^0-9]','','g'),9)=right(regexp_replace(h.customer_phone,'[^0-9]','','g'),9)))
      and (x.starts_at=h.starts_at or x.created_at>=h.created_at-interval '24 hours'
        or x.status in ('payment_capturing','payment_captured')
        or exists(select from rdv_paypal_payments p where p.hold_id=x.id and
          (p.status in ('captured','capturing') or p.captured_at is not null or p.paypal_capture_id is not null or p.capture_attempts>0 or p.last_error_code is not null))
        or exists(select from rdv_bank_booking_requests r where r.hold_id=x.id and r.status='pending')
        or exists(select from rdv_incomplete_followup f where f.id=x.id and f.state<>'todo')))
    or exists(select from rdv_bank_booking_requests where hold_id=h.id)
    then return false; end if;
  insert into rdv_incomplete_followup(id,practitioner_id,state,mail_key,mail_state)
    select h.id,h.practitioner_id,'waiting',h.practitioner_id::text||':'||p_email,'claimed'
    from rdv_incomplete_notice_activation where practitioner_id=h.practitioner_id and enabled_at=p_since
    on conflict do nothing;
  return found;
end $$;
revoke all on function public.rdv_set_incomplete_followup(uuid,uuid,uuid,text,integer), public.rdv_claim_incomplete_notice(uuid,text,text,timestamptz,text,integer) from public,anon,authenticated;
grant execute on function public.rdv_set_incomplete_followup(uuid,uuid,uuid,text,integer), public.rdv_claim_incomplete_notice(uuid,text,text,timestamptz,text,integer) to service_role;
