-- Edition Au-delà de l'Âme : 500 activations numériques maximum.
-- Les numéros ci-dessous identifient les accès, pas les exemplaires physiques.
create table public.lumia_collector_access (
  serial smallint primary key check (serial between 1 and 500),
  code_id uuid not null unique default gen_random_uuid(),
  issued_at timestamptz,
  claimed_at timestamptz,
  owner_id uuid references auth.users(id) on delete set null,
  constraint lumia_claim_requires_issue check (claimed_at is null or issued_at is not null),
  constraint lumia_owner_requires_claim check (owner_id is null or claimed_at is not null)
);
insert into public.lumia_collector_access(serial)
select generate_series(1,500);
create index lumia_collector_owner_idx on public.lumia_collector_access(owner_id) where owner_id is not null;
alter table public.lumia_collector_access enable row level security;
revoke all on public.lumia_collector_access from public, anon, authenticated, service_role;
grant select, update on public.lumia_collector_access to service_role;

create table public.lumia_collector_turns (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  conversation_id uuid not null,
  cards smallint[] not null default '{}',
  message text not null check (char_length(message) between 1 and 1800),
  answer text not null check (char_length(answer) between 1 and 20000),
  created_at timestamptz not null default now(),
  check (cardinality(cards) <= 7 and cards <@ array[0,1,2,3,4,5,6,7,8,9,10,11,12,13,14,15,16,17,18,19,20,21,22,23,24,25,26,27,28,29,30,31,32,33,34,35,36,37,38,39,40,41,42,43,44]::smallint[])
);
create index lumia_turns_owner_created_idx on public.lumia_collector_turns(user_id,created_at desc,id);
create index lumia_turns_conversation_idx on public.lumia_collector_turns(user_id,conversation_id,created_at desc);
alter table public.lumia_collector_turns enable row level security;
revoke all on public.lumia_collector_turns from public,anon,authenticated,service_role;
grant select,insert,delete on public.lumia_collector_turns to service_role;

-- Fonctions invoker : exclusivement service_role. Le serveur authentifie
-- le propriétaire via Supabase Auth avant toute émission/activation.
create function public.lumia_collector_issue(p_count integer)
returns table(serial smallint,code_id uuid)
language plpgsql security invoker set search_path = ''
as $$
declare v_ids smallint[];
begin
  if p_count is null or p_count < 1 or p_count > 200 then
    raise exception 'lumia_invalid_count';
  end if;
  -- Sérialise l'allocation; aucune émission partielle.
  perform pg_catalog.pg_advisory_xact_lock(727191,500);
  select array_agg(a.serial order by a.serial) into v_ids
  from (select l.serial from public.lumia_collector_access l where l.issued_at is null order by l.serial limit p_count) a;
  if coalesce(cardinality(v_ids),0) <> p_count then raise exception 'lumia_edition_exhausted'; end if;
  return query update public.lumia_collector_access l set issued_at=now()
    where l.serial=any(v_ids) returning l.serial,l.code_id;
end;
$$;
revoke all on function public.lumia_collector_issue(integer) from public,anon,authenticated,service_role;
grant execute on function public.lumia_collector_issue(integer) to service_role;

create function public.lumia_collector_claim(p_code uuid,p_user uuid)
returns table(serial smallint)
language plpgsql security invoker set search_path = ''
as $$
begin
  if p_code is null or p_user is null then return; end if;
  -- Une activation atomique; un code déjà réclamé ne peut être repris,
  -- même si le compte initial a depuis été supprimé.
  return query update public.lumia_collector_access l
    set owner_id=p_user,claimed_at=coalesce(l.claimed_at,now())
    where l.code_id=p_code and l.issued_at is not null
      and ((l.owner_id is null and l.claimed_at is null) or l.owner_id=p_user)
    returning l.serial;
end;
$$;
revoke all on function public.lumia_collector_claim(uuid,uuid) from public,anon,authenticated,service_role;
grant execute on function public.lumia_collector_claim(uuid,uuid) to service_role;
