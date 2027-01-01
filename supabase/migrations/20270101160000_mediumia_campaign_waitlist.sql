-- « Me prévenir » quand les enveloppes du jour sont parties. Inscription volontaire.
--
-- Additive. Le matin suivant, chaque personne reçoit un seul e-mail, dans l'ordre d'arrivée :
-- son lien personnel, demandé par mediumia_campaign_request_code. Limite du jour, quota total,
-- doublons et messagerie restent donc décidés au même endroit que pour tout le monde.
-- L'adresse en clair n'existe que le temps de l'attente : effacée à l'envoi ou à la fin.

create table public.mediumia_campaign_waitlist(
 campaign_id uuid not null references public.mediumia_campaigns(id) on delete cascade,
 email_hash text not null check(email_hash ~ '^[0-9a-f]{64}$'),
 email text not null check(length(email)<=254),
 source text not null default 'direct' check(source ~ '^[a-z0-9-]{1,40}$'),
 created_at timestamptz not null default clock_timestamp(),
 -- Prise en charge par un envoi. Un envoi interrompu n'est jamais rejoué.
 sending_at timestamptz,
 primary key(campaign_id,email_hash));
create index mediumia_campaign_waitlist_order on public.mediumia_campaign_waitlist(campaign_id,created_at);
alter table public.mediumia_campaign_waitlist enable row level security;
revoke all on public.mediumia_campaign_waitlist from public, anon, authenticated;
grant select, delete on public.mediumia_campaign_waitlist to service_role;

-- Même réponse pour une adresse nouvelle, déjà inscrite ou déjà servie : rien n'est révélé.
create function public.mediumia_campaign_wait(p_campaign_id uuid, p_email_hash text, p_email text, p_source text, p_brevo boolean default false) returns jsonb
language plpgsql security definer set search_path='' as $$
declare c public.mediumia_campaigns; v_now timestamptz; v_state text; v_limit int;
begin
 select * into c from public.mediumia_campaigns where id=p_campaign_id for update;
 if c.id is null then return jsonb_build_object('ok',false,'reason','not_found'); end if;
 v_now := clock_timestamp();
 v_state := public.mediumia_campaign_state(c.status,c.emergency_stop,c.starts_at,c.ends_at,c.granted_count,c.quota,v_now);
 if v_state<>'open' then return jsonb_build_object('ok',false,'reason',v_state); end if;
 v_limit := case when c.email_provider='resend' or coalesce(p_brevo,false) then c.daily_email_limit else least(c.daily_email_limit,30) end;
 if public.mediumia_campaign_today(c.id,v_now)<v_limit then return jsonb_build_object('ok',false,'reason','available'); end if;
 if v_limit=0 or public.mediumia_utc_day(v_now)+interval '1 day'>=c.ends_at then return jsonb_build_object('ok',false,'reason','last_day'); end if;
 if exists(select from public.mediumia_campaign_waitlist where campaign_id=c.id and email_hash=p_email_hash) then return jsonb_build_object('ok',true); end if;
 -- Jamais plus d'inscrits que de cadeaux restants : pas de fausse promesse.
 if (select count(*) from public.mediumia_campaign_waitlist where campaign_id=c.id)>=c.quota-c.granted_count then return jsonb_build_object('ok',false,'reason','wait_full'); end if;
 insert into public.mediumia_campaign_waitlist(campaign_id,email_hash,email,source) values(c.id,p_email_hash,p_email,p_source);
 return jsonb_build_object('ok',true);
end $$;

-- Personne suivante, prise par un seul envoi à la fois. Celles qui ont reçu un lien ou un
-- cadeau entre-temps quittent la liste sans e-mail. Null : plus personne à servir.
create function public.mediumia_campaign_wait_next(p_campaign_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare w public.mediumia_campaign_waitlist;
begin
 delete from public.mediumia_campaign_waitlist x where x.campaign_id=p_campaign_id and x.sending_at is null and (
  exists(select from public.mediumia_campaign_claims k where k.campaign_id=x.campaign_id and k.email_hash=x.email_hash)
  or exists(select from public.mediumia_campaign_codes k where k.campaign_id=x.campaign_id and k.email_hash=x.email_hash and k.created_at>x.created_at));
 update public.mediumia_campaign_waitlist set sending_at=clock_timestamp()
 where campaign_id=p_campaign_id and email_hash=(
  select email_hash from public.mediumia_campaign_waitlist where campaign_id=p_campaign_id and sending_at is null
  order by created_at, email_hash limit 1 for update skip locked)
 returning * into w;
 return case when w.email_hash is not null then jsonb_build_object('emailHash',w.email_hash,'email',w.email,'source',w.source) end;
end $$;

-- 'served' : envoyé (ou peut-être envoyé), l'adresse est effacée. 'keep' : plus de place
-- aujourd'hui, le rang est gardé. 'later' : adresse refusée, elle repasse en fin de liste
-- pour ne bloquer personne.
create function public.mediumia_campaign_wait_done(p_campaign_id uuid, p_email_hash text, p_result text) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 if p_result='served' then delete from public.mediumia_campaign_waitlist where campaign_id=p_campaign_id and email_hash=p_email_hash and sending_at is not null;
 elsif p_result in ('keep','later') then update public.mediumia_campaign_waitlist set sending_at=null, created_at=case when p_result='later' then clock_timestamp() else created_at end
  where campaign_id=p_campaign_id and email_hash=p_email_hash and sending_at is not null;
 else return false; end if;
 return found;
end $$;

create or replace function public.mediumia_campaign_cleanup() returns int
language plpgsql security definer set search_path='' as $$
declare v_count int;
begin
 delete from public.mediumia_campaign_codes where link_expires_at<now();
 get diagnostics v_count = row_count;
 update public.mediumia_campaign_codes set optin_email=null where optin_email is not null and created_at<now()-interval '7 days';
 delete from public.mediumia_campaign_waitlist w using public.mediumia_campaigns c
 where c.id=w.campaign_id and (c.ends_at<=now() or w.sending_at<now()-interval '1 day');
 return v_count;
end $$;

revoke all on function public.mediumia_campaign_wait(uuid,text,text,text,boolean), public.mediumia_campaign_wait_next(uuid), public.mediumia_campaign_wait_done(uuid,text,text) from public, anon, authenticated;
grant execute on function public.mediumia_campaign_wait(uuid,text,text,text,boolean), public.mediumia_campaign_wait_next(uuid), public.mediumia_campaign_wait_done(uuid,text,text) to service_role;

notify pgrst, 'reload schema';
