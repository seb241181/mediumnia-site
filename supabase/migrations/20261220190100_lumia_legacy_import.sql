-- Phase A. No financial record, user creation, outbound delivery or chat mutation.
create table public.lumia_legacy_batches(
 batch uuid primary key, actor uuid not null, digest text not null,
 created_at timestamptz not null default now(), result jsonb
);
create table public.lumia_legacy_refs(
 origin text not null check(origin in ('paypal','etsy','autre')),
 reference text not null, purchased date not null, email_hash text not null,
 serial integer not null references public.lumia_collector_access(serial),
 batch uuid not null references public.lumia_legacy_batches(batch),
 primary key(origin,reference)
);
alter table public.lumia_legacy_batches enable row level security;
alter table public.lumia_legacy_refs enable row level security;
revoke all on public.lumia_legacy_batches, public.lumia_legacy_refs from public,anon,authenticated,service_role;

create function public.lumia_import_legacy(p_actor uuid,p_batch uuid,p_digest text,p_rows jsonb)
returns jsonb language plpgsql security definer set search_path='' as $$
declare b public.lumia_legacy_batches; r record; prior public.lumia_legacy_refs; n integer;
 added integer:=0; linked integer:=0; out_json jsonb; was_new boolean;
begin
 if not exists(select from public.booking_practitioners where slug='sebastien-seguin' and owner_id=p_actor)
 then raise exception 'forbidden'; end if;
 if jsonb_typeof(p_rows) is distinct from 'array' or jsonb_array_length(p_rows) not between 1 and 500
 or p_digest !~ '^[a-f0-9]{64}$' then raise exception 'invalid_batch'; end if;
 perform pg_catalog.pg_advisory_xact_lock(727191,500);
 select * into b from public.lumia_legacy_batches where batch=p_batch;
 if found then
   if b.actor<>p_actor or b.digest is distinct from p_digest then raise exception 'batch_conflict';end if;
   return b.result;
 end if;
 insert into public.lumia_legacy_batches(batch,actor,digest)values(p_batch,p_actor,p_digest);
 for r in select * from jsonb_to_recordset(p_rows) as t(email text,h text,origin text,ref text,d date) loop
   if r.ref !~ '^[A-Z0-9][A-Z0-9_./-]{0,99}$' or r.d>current_date or r.email<>lower(trim(r.email))
     or exists(select from public.lumia_oracle_orders where paypal_capture_id=r.ref or paypal_order_id=r.ref)
     then raise exception 'reference_review';end if;
   select * into prior from public.lumia_legacy_refs where origin=r.origin and reference=r.ref;
   if found then
     if prior.email_hash is distinct from r.h or prior.purchased is distinct from r.d then raise exception 'reference_conflict';end if;
     continue;
   end if;
   if exists(select from public.lumia_collector_access where email_hash=r.h and suspended_at is not null)
     then raise exception 'rights_review';end if;
   was_new:=not exists(select from public.lumia_collector_access where email_hash=r.h or owner_id in
      (select id from auth.users where lower(email)=r.email and email_confirmed_at is not null));
   n:=public.lumia_allocate_access(r.email,r.h,'legacy',p_actor);
   if n is null then raise exception 'rights_review';end if;
   if was_new then
     -- Remove only the new allocator notice inside this uncommitted transaction.
     delete from public.lumia_access_notifications where serial=n and recipient=r.email and sent_at is null and lease_at is null;
     added:=added+1;
   elsif not exists(select from public.lumia_access_log where serial=n and operation='grant' and source='legacy') then
     insert into public.lumia_access_log(actor,serial,operation,source)values(p_actor,n,'grant','legacy');
   end if;
   insert into public.lumia_legacy_refs values(r.origin,r.ref,r.d,r.h,n,p_batch);
   linked:=linked+1;
 end loop;
 out_json:=jsonb_build_object('created',added,'linked',linked);
 update public.lumia_legacy_batches set result=out_json where batch=p_batch;
 return out_json;
end $$;
revoke all on function public.lumia_import_legacy(uuid,uuid,text,jsonb) from public,anon,authenticated;
grant execute on function public.lumia_import_legacy(uuid,uuid,text,jsonb) to service_role;
