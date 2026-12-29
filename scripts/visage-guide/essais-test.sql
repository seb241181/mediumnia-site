-- « Le Visage de votre Guide » : compteur des visages d'essai.
-- UNIQUEMENT pour la base de TEST. Ne jamais appliquer en Production.
-- La limite de 20 visages est ici, dans la base : aucune page ne peut la dépasser.
create table if not exists public.visage_guide_essais (
  id uuid primary key,
  cree_le timestamptz not null default now(),
  fini_le timestamptz,
  etat text not null default 'cours' check (etat in ('cours', 'pret', 'echec')),
  image text check (image is null or length(image) < 6000000),
  jetons integer,
  motif text check (motif is null or length(motif) < 120)
);
alter table public.visage_guide_essais enable row level security;
revoke all on public.visage_guide_essais from anon, authenticated;

create or replace function public.visage_guide_reserver(p_id uuid) returns text
language plpgsql security definer set search_path = '' as $$
begin
  perform pg_advisory_xact_lock(hashtext('visage_guide_essais'));
  update public.visage_guide_essais set image = null where image is not null and cree_le < now() - interval '24 hours';
  if exists (select 1 from public.visage_guide_essais where id = p_id) then return 'deja'; end if;
  -- Un échec sans image ne coûte rien et ne compte pas, mais les tentatives restent bornées.
  if (select count(*) filter (where etat <> 'echec') >= 20 or count(*) >= 60 from public.visage_guide_essais) then return 'complet'; end if;
  insert into public.visage_guide_essais (id) values (p_id);
  return 'ok';
end $$;

create or replace function public.visage_guide_finir(p_id uuid, p_image text, p_jetons integer, p_motif text) returns boolean
language sql security definer set search_path = '' as $$
  update public.visage_guide_essais set etat = case when p_image is null then 'echec' else 'pret' end,
    image = p_image, jetons = p_jetons, motif = left(p_motif, 100), fini_le = now()
  where id = p_id and etat = 'cours' and (p_image is null or p_image ~ '^[A-Za-z0-9+/]+=*$') returning true;
$$;

create or replace function public.visage_guide_lire(p_id uuid) returns jsonb
language sql stable security definer set search_path = '' as $$
  select jsonb_build_object('etat', etat, 'image', image, 'motif', motif) from public.visage_guide_essais where id = p_id;
$$;

revoke all on function public.visage_guide_reserver(uuid), public.visage_guide_finir(uuid, text, integer, text), public.visage_guide_lire(uuid) from public;
grant execute on function public.visage_guide_reserver(uuid), public.visage_guide_finir(uuid, text, integer, text), public.visage_guide_lire(uuid) to anon;
