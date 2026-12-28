-- « J'offre cet oracle » après l'achat : le même accès change de titulaire.
-- Aucun accès créé, aucune conversation déplacée, aucune adresse en clair ici.
create table public.lumia_access_transfers (
 id bigint generated always as identity primary key,
 serial integer not null references public.lumia_collector_access(serial),
 from_hash text, to_hash text not null check(to_hash ~ '^[0-9a-f]{64}$'),
 channel text not null check(channel in ('owner','buyer')),
 actor uuid not null, created_at timestamptz not null default now()
);
create index lumia_access_transfers_from_idx on public.lumia_access_transfers(from_hash);
create index lumia_access_transfers_serial_idx on public.lumia_access_transfers(serial);
alter table public.lumia_access_transfers enable row level security;
revoke all on public.lumia_access_transfers from public,anon,authenticated,service_role;
grant select on public.lumia_access_transfers to service_role;

-- p_channel 'owner' : le praticien, à partir de l'empreinte de l'adresse d'achat.
-- p_channel 'buyer' : l'acheteur connecté, uniquement pour l'accès de son compte.
-- p_serial null = vérification seule ; renseigné = transfert de cet accès-là.
create function public.lumia_transfer_access(p_channel text,p_actor uuid,p_from_hash text,p_to_email text,p_to_hash text,p_serial integer default null)
returns jsonb language plpgsql security definer set search_path='' as $$
declare rec public.lumia_collector_access; other public.lumia_collector_access; dest uuid; bought integer; info jsonb;
begin
 if p_actor is null or p_channel is null or p_channel not in ('owner','buyer') or p_to_email is null
   or p_to_email<>lower(trim(p_to_email)) or p_to_hash is null or p_to_hash !~ '^[0-9a-f]{64}$'
   or (p_channel='owner' and (p_from_hash is null or p_from_hash !~ '^[0-9a-f]{64}$')) then raise exception 'invalid_transfer'; end if;
 if p_channel='owner' and not exists(select from public.booking_practitioners where slug='sebastien-seguin' and owner_id=p_actor)
   then raise exception 'forbidden'; end if;
 -- Même verrou que les attributions, les achats et les activations.
 perform pg_catalog.pg_advisory_xact_lock(727191,500);
 if p_channel='owner' then
   select * into rec from public.lumia_collector_access where email_hash=p_from_hash and issued_at is not null for update;
 else
   select * into rec from public.lumia_collector_access where owner_id=p_actor and claimed_at is not null order by serial limit 1 for update;
 end if;
 if rec.serial is null then
   -- Reprise après une coupure : le transfert demandé est déjà fait.
   if p_serial is not null and exists(select from public.lumia_access_transfers t join public.lumia_collector_access a using(serial)
     where t.serial=p_serial and t.actor=p_actor and t.channel=p_channel and t.to_hash=p_to_hash and a.email_hash=p_to_hash
       and (p_channel='buyer' or t.from_hash=p_from_hash))
     then return jsonb_build_object('state','done','serial',p_serial); end if;
   return jsonb_build_object('state','not_found');
 end if;
 select count(*) into bought from (
   select 1 from public.lumia_legacy_refs where serial=rec.serial
   union all select 1 from public.lumia_oracle_orders where access_serial=rec.serial and status='paid' and refunded_cents<amount_cents) x;
 info:=jsonb_build_object('serial',rec.serial,'activated',rec.claimed_at is not null,'purchases',bought,
   'purchased',(select max(d) from (select purchased d from public.lumia_legacy_refs where serial=rec.serial
      union all select captured_at::date from public.lumia_oracle_orders where access_serial=rec.serial and status='paid') y));
 if rec.suspended_at is not null then return info||jsonb_build_object('state','suspended'); end if;
 if rec.claimed_at is not null and rec.owner_id is null then return info||jsonb_build_object('state','review'); end if;
 if bought>1 then return info||jsonb_build_object('state','several'); end if;
 if rec.email_hash=p_to_hash then return info||jsonb_build_object('state','same'); end if;
 if rec.owner_id is not null and (
      exists(select from public.lumia_collector_turns where user_id=rec.owner_id)
   or exists(select from public.lumia_notes where user_id=rec.owner_id)
   or exists(select from public.lumia_requests where user_id=rec.owner_id))
   then return info||jsonb_build_object('state','used'); end if;
 -- L'acheteur ne transmet seul qu'une fois : ensuite, c'est au praticien de vérifier.
 if p_channel='buyer' and exists(select from public.lumia_access_transfers where serial=rec.serial)
   then return info||jsonb_build_object('state','review'); end if;
 select id into dest from auth.users where lower(email)=p_to_email and email_confirmed_at is not null;
 if dest is not null and dest=rec.owner_id then return info||jsonb_build_object('state','same'); end if;
 select * into other from public.lumia_collector_access where serial<>rec.serial and (email_hash=p_to_hash or owner_id=dest) limit 1;
 if other.serial is not null then return info||jsonb_build_object('state','already'); end if;
 info:=info||jsonb_build_object('account',dest is not null);
 if p_serial is null then return info||jsonb_build_object('state','ready'); end if;
 if p_serial<>rec.serial then return info||jsonb_build_object('state','changed'); end if;
 update public.lumia_collector_access set email_hash=p_to_hash,owner_id=null,claimed_at=null where serial=rec.serial;
 -- Un avis encore en attente ne doit jamais partir vers l'ancien titulaire.
 update public.lumia_access_notifications set recipient=p_to_email where serial=rec.serial and sent_at is null and lease_at is null;
 insert into public.lumia_access_transfers(serial,from_hash,to_hash,channel,actor) values(rec.serial,rec.email_hash,p_to_hash,p_channel,p_actor);
 insert into public.lumia_access_log(actor,serial,operation,source) values(p_actor,rec.serial,'transfer',rec.source);
 return info||jsonb_build_object('state','done');
end $$;
revoke all on function public.lumia_transfer_access(text,uuid,text,text,text,integer) from public,anon,authenticated;
grant execute on function public.lumia_transfer_access(text,uuid,text,text,text,integer) to service_role;
