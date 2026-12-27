-- « Les ateliers reviennent en 2027 » : qui est intéressé, et l'envoi d'une nouvelle
-- aux abonnés aux actualités. Aucune modification des rendez-vous, des paiements
-- ni des accords existants. Tout est réservé au serveur.
-- Réglages choisis par Sébastien : intitulés proposés, nombre de places, lieu.
create table public.workshop_settings(
 singleton boolean primary key default true check(singleton),
 themes text[] not null check(cardinality(themes) between 1 and 8),
 places int check(places between 1 and 500),
 address text check(length(address) between 3 and 200),
 updated_at timestamptz not null default now());

create table public.workshop_interests(
 email text primary key check(email=lower(btrim(email)) and length(email)<=254 and email ~ '^[^[:space:]@]+@[^[:space:]@]+\.[^[:space:]@]+$'),
 first_name text not null check(length(first_name) between 1 and 80),
 themes text[] not null default '{}' check(cardinality(themes)<=8),
 moment text not null default 'any' check(moment in ('week','weekend','any')),
 postal_code text check(postal_code is null or postal_code ~ '^[0-9]{5}$'),
 source text not null default 'direct' check(source in ('nouvelles','accueil','conferences','direct')),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now());

create table public.mediumia_newsletters(
 id uuid primary key,
 subject text not null check(length(subject) between 3 and 120),
 message text not null check(length(message) between 10 and 4000),
 button_label text not null check(length(button_label) between 2 and 60),
 button_path text not null check(button_path ~ '^/[a-z0-9/-]*$'),
 created_by uuid not null,
 created_at timestamptz not null default now());

create table public.mediumia_newsletter_sends(
 newsletter_id uuid not null references public.mediumia_newsletters(id) on delete cascade,
 email text not null,
 status text not null default 'queued' check(status in ('queued','sending','sent','review','failed','skipped')),
 attempts int not null default 0,
 claimed_at timestamptz,
 primary key(newsletter_id,email));

alter table public.workshop_settings enable row level security;
alter table public.workshop_interests enable row level security;
alter table public.mediumia_newsletters enable row level security;
alter table public.mediumia_newsletter_sends enable row level security;
revoke all on public.workshop_settings, public.workshop_interests, public.mediumia_newsletters, public.mediumia_newsletter_sends from public, anon, authenticated;
grant select, insert, update, delete on public.workshop_settings, public.workshop_interests, public.mediumia_newsletters, public.mediumia_newsletter_sends to service_role;

-- Prépare l'envoi : la liste est figée ici, une seule fois par nouvelle. Un même
-- identifiant renvoyé par le navigateur ne crée rien de plus ; une autre nouvelle
-- doit attendre 24 h.
create function public.mediumia_newsletter_start(p_id uuid, p_subject text, p_message text, p_label text, p_path text, p_user uuid) returns text
language plpgsql security definer set search_path='' as $$
begin
 perform pg_advisory_xact_lock(hashtext('mediumia_newsletter'));
 if exists(select from public.mediumia_newsletters where id=p_id) then return 'started'; end if;
 if exists(select from public.mediumia_newsletters where created_at>now()-interval '24 hours') then return 'too_soon'; end if;
 if not exists(select from public.mediumia_marketing_subscriptions where status='subscribed' and unsubscribe_token_hash is not null) then return 'no_subscriber'; end if;
 insert into public.mediumia_newsletters(id,subject,message,button_label,button_path,created_by) values(p_id,p_subject,p_message,p_label,p_path,p_user);
 insert into public.mediumia_newsletter_sends(newsletter_id,email)
 select p_id, s.email from public.mediumia_marketing_subscriptions s where s.status='subscribed' and s.unsubscribe_token_hash is not null;
 return 'started';
end $$;

-- Prend les prochains destinataires. L'accord est relu à cet instant : une personne
-- désinscrite entre-temps ne reçoit rien. 50 envois au plus par 24 h, pour laisser
-- la place aux e-mails de rendez-vous.
create function public.mediumia_newsletter_claim(p_id uuid, p_limit int) returns table(email text, unsubscribe_hash text)
language plpgsql security definer set search_path='' as $$
declare room int;
begin
 perform pg_advisory_xact_lock(hashtext('mediumia_newsletter'));
 update public.mediumia_newsletter_sends n set status='skipped' where n.newsletter_id=p_id and n.status='queued'
  and not exists(select from public.mediumia_marketing_subscriptions s where s.email=n.email and s.status='subscribed' and s.unsubscribe_token_hash is not null);
 -- Un envoi interrompu en route reste « à vérifier » : jamais relancé.
 update public.mediumia_newsletter_sends n set status='review' where n.newsletter_id=p_id and n.status='sending' and n.claimed_at<now()-interval '10 minutes';
 select 50-count(*) into room from public.mediumia_newsletter_sends n where n.claimed_at>now()-interval '24 hours';
 return query
 with pris as (
  update public.mediumia_newsletter_sends n set status='sending', attempts=n.attempts+1, claimed_at=now()
  where n.newsletter_id=p_id and n.email in (select q.email from public.mediumia_newsletter_sends q where q.newsletter_id=p_id and q.status='queued' order by q.attempts, q.email limit greatest(0,least(p_limit,room)))
  returning n.email)
 select p.email, s.unsubscribe_token_hash from pris p join public.mediumia_marketing_subscriptions s on s.email=p.email;
end $$;

-- 'retry' : refus franc de la messagerie, nouvel essai (trois au plus).
create function public.mediumia_newsletter_finish(p_id uuid, p_email text, p_status text) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 if p_status not in ('sent','review','skipped','retry') then return false; end if;
 update public.mediumia_newsletter_sends set status=case when p_status<>'retry' then p_status when attempts>=3 then 'failed' else 'queued' end
 where newsletter_id=p_id and email=p_email and status='sending';
 return found;
end $$;

revoke all on function public.mediumia_newsletter_start(uuid,text,text,text,text,uuid), public.mediumia_newsletter_claim(uuid,int), public.mediumia_newsletter_finish(uuid,text,text) from public, anon, authenticated;
grant execute on function public.mediumia_newsletter_start(uuid,text,text,text,text,uuid), public.mediumia_newsletter_claim(uuid,int), public.mediumia_newsletter_finish(uuid,text,text) to service_role;
