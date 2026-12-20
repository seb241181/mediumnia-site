-- Apply after the two collector migrations, in one transaction on isolated TEST.
alter table public.lumia_collector_access add column suspended_at timestamptz;
create table public.lumia_access_log (
 id bigint generated always as identity primary key,
 actor uuid not null, serial smallint not null, operation text not null,
 created_at timestamptz not null default now()
);
create table public.lumia_notes (
 user_id uuid primary key references auth.users on delete cascade,
 story text not null check(length(story)<=900),
 symbols text not null check(length(symbols)<=500),
 version uuid not null default gen_random_uuid()
);
-- No conversation text in the usage ledger, including when saving is off.
create table public.lumia_requests (
 user_id uuid references auth.users on delete cascade,
 request_id uuid, conversation_id uuid not null, fingerprint text not null,
 keep boolean not null, created_at timestamptz not null default now(),
 state text not null default 'running' check(state in ('running','done','deleted','unknown')),
 input_tokens int, output_tokens int, micro_usd int not null check(micro_usd>=0),
 primary key(user_id,request_id)
);
create index lumia_usage_by_date on public.lumia_requests(created_at);
alter table public.lumia_collector_turns add column request_id uuid,add unique(user_id,request_id);
alter table public.lumia_access_log enable row level security;
alter table public.lumia_notes enable row level security;
alter table public.lumia_requests enable row level security;
revoke all on public.lumia_access_log,public.lumia_notes,public.lumia_requests from public,anon,authenticated,service_role;
grant select on public.lumia_access_log to service_role;
grant select,insert,update,delete on public.lumia_notes to service_role;
grant select,insert,update on public.lumia_requests to service_role;

-- Supersede legacy code issuance and claims. Never let a client grant its own access.
revoke execute on function public.lumia_collector_issue(integer),public.lumia_collector_claim(uuid,uuid),
 public.lumia_reserve_email(text) from service_role;
create or replace function public.lumia_match_email(p_hash text,p_user uuid)
returns table(serial smallint) language plpgsql security invoker set search_path='' as $$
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

create function public.lumia_manage(p_actor uuid,p_email text,p_hash text,p_op text)
returns text language plpgsql security definer set search_path='' as $$
declare u uuid; rec public.lumia_collector_access;
begin
 if not exists(select from public.booking_practitioners where slug='sebastien-seguin' and owner_id=p_actor)
   or p_op is null or p_op not in ('grant','suspend','restore') or p_hash is null or p_hash !~ '^[0-9a-f]{64}$'
   or p_email is null then raise exception 'forbidden'; end if;
 perform pg_catalog.pg_advisory_xact_lock(727191,500);
 select id into u from auth.users where lower(email)=p_email and email_confirmed_at is not null;
 select * into rec from public.lumia_collector_access where owner_id=u or email_hash=p_hash
   order by (owner_id is not distinct from u and u is not null) desc limit 1 for update;
 if rec.owner_id=u and exists(select from public.lumia_collector_access where email_hash=p_hash and serial<>rec.serial) then return 'review'; end if;
 if rec.serial is not null and rec.owner_id is not null and rec.owner_id is distinct from u then return 'review'; end if;
 if rec.serial is null then
   if p_op<>'grant' then return 'review'; end if;
   select * into rec from public.lumia_collector_access where issued_at is null order by serial limit 1 for update;
   if not found then return 'exhausted'; end if;
   update public.lumia_collector_access set issued_at=now(),email_hash=p_hash where serial=rec.serial;
 elsif p_op='suspend' then
   update public.lumia_collector_access set suspended_at=now() where serial=rec.serial;
 elsif p_op='restore' then
   if rec.suspended_at is null and not (rec.claimed_at is not null and rec.owner_id is null) then return 'review'; end if;
   update public.lumia_collector_access set suspended_at=null,claimed_at=case when owner_id is null then null else claimed_at end
     where serial=rec.serial;
 else
   if rec.suspended_at is not null or (rec.claimed_at is not null and rec.owner_id is null) then return 'review'; end if;
   return case when rec.owner_id is null then 'reserved' else 'active' end;
 end if;
 insert into public.lumia_access_log(actor,serial,operation) values(p_actor,rec.serial,p_op);
 return case when p_op='suspend' then 'suspended' when rec.owner_id is null then 'reserved' else 'active' end;
end $$;

-- Aggregate survives deletion of a member, with no person or conversation identifiers.
create table public.lumia_daily_usage (
 day date primary key, micro_usd bigint not null default 0,
 input_tokens bigint not null default 0, output_tokens bigint not null default 0
);
alter table public.lumia_daily_usage enable row level security;
revoke all on public.lumia_daily_usage from public,anon,authenticated,service_role;
grant select,insert,update on public.lumia_daily_usage to service_role;
-- The global lock covers admission only. Never hold a database lock during generation.
create function public.lumia_begin(p_user uuid,p_request uuid,p_thread uuid,p_hash text,p_save boolean,
 p_hour int,p_day int,p_reserve int,p_budget int,p_client text,p_global text,p_month int)
returns text language plpgsql security invoker set search_path='' as $$
declare prior public.lumia_requests; today date:=(now() at time zone 'UTC')::date;
begin
 perform pg_catalog.pg_advisory_xact_lock(727191,501);
 select * into prior from public.lumia_requests where user_id=p_user and request_id=p_request;
 if found then
   if prior.fingerprint<>p_hash or prior.conversation_id<>p_thread or prior.keep<>p_save then return 'conflict'; end if;
   return prior.state;
 end if;
 if exists(select from public.lumia_requests where user_id=p_user and conversation_id=p_thread and
    (state='deleted' or (state='running' and created_at>now()-interval '90 seconds'))) then return 'busy'; end if;
 insert into public.lumia_daily_usage(day) values(today) on conflict do nothing;
 -- Same lock as finish. Include unresolved reservations across all accounts.
 if p_month is null or p_budget is null or p_reserve is null or p_month<=0 or
    (select coalesce(sum(micro_usd),0) from public.lumia_daily_usage
       where day>=date_trunc('month',today::timestamp)::date and day<=today)+p_reserve>p_month or
    p_budget<=0 or p_reserve<=0 or (select micro_usd from public.lumia_daily_usage where day=today)+p_reserve>p_budget then return 'budget'; end if;
 if (public.consume_api_rate_limit(p_client,'lumia_client_v1',p_hour,p_day)->>'allowed')::boolean is not true then return 'limit'; end if;
 if (public.consume_api_rate_limit(p_global,'lumia_global_v1',100,500)->>'allowed')::boolean is not true then return 'limit'; end if;
 update public.lumia_daily_usage set micro_usd=micro_usd+p_reserve where day=today;
 insert into public.lumia_requests(user_id,request_id,conversation_id,fingerprint,keep,micro_usd)
 values(p_user,p_request,p_thread,p_hash,p_save,p_reserve);
 return 'new';
end $$;

create function public.lumia_finish(p_user uuid,p_request uuid,p_in int,p_out int,p_cost int,p_turn jsonb)
returns jsonb language plpgsql security invoker set search_path='' as $$
declare job public.lumia_requests; t public.lumia_collector_turns;
begin
 select * into strict job from public.lumia_requests where user_id=p_user and request_id=p_request for update;
 if job.state='deleted' then return null; end if;
 if job.state='running' and job.created_at < now()-interval '16 minutes' then raise exception 'receipt_expired'; end if;
 if job.state='running' then
   if job.keep then
     insert into public.lumia_collector_turns(user_id,request_id,conversation_id,cards,message,answer)
     values(p_user,p_request,job.conversation_id,array(select jsonb_array_elements_text(p_turn->'cards')::smallint),p_turn->>'message',p_turn->>'answer');
   end if;
   update public.lumia_daily_usage set micro_usd=micro_usd-job.micro_usd+coalesce(p_cost,job.micro_usd),
     input_tokens=input_tokens+coalesce(p_in,0),output_tokens=output_tokens+coalesce(p_out,0)
     where day=(job.created_at at time zone 'UTC')::date;
   update public.lumia_requests set state='done',input_tokens=p_in,output_tokens=p_out,micro_usd=coalesce(p_cost,micro_usd)
     where user_id=p_user and request_id=p_request;
 end if;
 select * into t from public.lumia_collector_turns where user_id=p_user and request_id=p_request;
 return to_jsonb(t);
end $$;

create function public.lumia_forget(p_user uuid,p_thread uuid)
returns void language plpgsql security invoker set search_path='' as $$
begin
 perform pg_catalog.pg_advisory_xact_lock(727191,501);
 update public.lumia_requests set state='deleted',fingerprint='' where user_id=p_user and (p_thread is null or conversation_id=p_thread);
 delete from public.lumia_collector_turns where user_id=p_user and (p_thread is null or conversation_id=p_thread);
 if p_thread is null then delete from public.lumia_notes where user_id=p_user; end if;
end $$;
revoke all on function public.lumia_manage(uuid,text,text,text) from public,anon,authenticated;
grant execute on function public.lumia_manage(uuid,text,text,text) to service_role;
revoke all on function public.lumia_begin(uuid,uuid,uuid,text,boolean,int,int,int,int,text,text,int) from public,anon,authenticated;
grant execute on function public.lumia_begin(uuid,uuid,uuid,text,boolean,int,int,int,int,text,text,int) to service_role;
revoke all on function public.lumia_finish(uuid,uuid,int,int,int,jsonb) from public,anon,authenticated;
grant execute on function public.lumia_finish(uuid,uuid,int,int,int,jsonb) to service_role;
revoke all on function public.lumia_forget(uuid,uuid) from public,anon,authenticated;
grant execute on function public.lumia_forget(uuid,uuid) to service_role;
revoke all on function public.lumia_match_email(text,uuid) from public,anon,authenticated;
grant execute on function public.lumia_match_email(text,uuid) to service_role;
