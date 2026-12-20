-- L'accès Lumïa est réservé par adresse e-mail, puis attaché au compte confirmé.
-- L'empreinte est calculée côté serveur avec une clé privée; aucun e-mail en clair ici.
alter table public.lumia_collector_access add column email_hash text
  check (email_hash is null or email_hash ~ '^[0-9a-f]{64}$');
create unique index lumia_collector_email_hash_idx on public.lumia_collector_access(email_hash) where email_hash is not null;

create function public.lumia_reserve_email(p_hash text)
returns table(serial smallint, active boolean)
language plpgsql security invoker set search_path=''
as $$
declare v_serial smallint;
begin
  if p_hash is null or p_hash !~ '^[0-9a-f]{64}$' then raise exception 'lumia_invalid_email'; end if;
  perform pg_catalog.pg_advisory_xact_lock(727191,500);
  select l.serial into v_serial from public.lumia_collector_access l where l.email_hash=p_hash;
  if v_serial is null then
    select l.serial into v_serial from public.lumia_collector_access l where l.issued_at is null order by l.serial limit 1;
    if v_serial is null then raise exception 'lumia_edition_exhausted'; end if;
    update public.lumia_collector_access l set email_hash=p_hash,issued_at=now() where l.serial=v_serial;
  end if;
  return query select l.serial,l.claimed_at is not null from public.lumia_collector_access l where l.serial=v_serial;
end;
$$;
revoke all on function public.lumia_reserve_email(text) from public,anon,authenticated,service_role;
grant execute on function public.lumia_reserve_email(text) to service_role;

create function public.lumia_match_email(p_hash text,p_user uuid)
returns table(serial smallint)
language plpgsql security invoker set search_path=''
as $$
begin
  if p_user is null or p_hash is null or p_hash !~ '^[0-9a-f]{64}$' then return; end if;
  perform pg_catalog.pg_advisory_xact_lock(727191,500);
  -- Un accès existant demeure lié à son UUID, même après changement d'e-mail.
  -- Une réservation déjà activée ne peut jamais être reprise par un autre compte.
  update public.lumia_collector_access l set owner_id=p_user,claimed_at=now()
    where l.email_hash=p_hash and l.issued_at is not null and l.owner_id is null and l.claimed_at is null
      and not exists(select 1 from public.lumia_collector_access a where a.owner_id=p_user and a.claimed_at is not null);
  -- Associe également l'adresse actuelle aux anciens accès sans empreinte (si libre).
  update public.lumia_collector_access l set email_hash=p_hash
    where l.serial=(select min(a.serial) from public.lumia_collector_access a where a.owner_id=p_user and a.claimed_at is not null and a.email_hash is null)
      and not exists(select 1 from public.lumia_collector_access a where a.email_hash=p_hash);
  return query select l.serial from public.lumia_collector_access l where l.owner_id=p_user and l.claimed_at is not null order by l.serial;
end;
$$;
revoke all on function public.lumia_match_email(text,uuid) from public,anon,authenticated,service_role;
grant execute on function public.lumia_match_email(text,uuid) to service_role;
