-- E-mails promotionnels par Brevo, parcours cadeau en un seul e-mail, comptes vérifiés.
--
-- Additive : rien n'est supprimé, aucun cadeau, code ou lien déjà envoyé n'est modifié, et le
-- site en ligne avant ce changement continue de fonctionner avec cette base.
-- Resend garde les rendez-vous, paiements et commandes : ils ne lisent rien de ceci.
--
-- Filet de sécurité : seul un appelant qui dit savoir écrire par Brevo (p_brevo) s'en sert.
-- Une ancienne version du site, ou un site sans clé Brevo, repasse par Resend avec la limite
-- d'origine (30 liens, 50 nouvelles), jamais avec la limite élargie prévue pour Brevo.

alter table public.mediumia_campaigns add column email_provider text not null default 'resend'
 check(email_provider in ('resend','brevo'));
-- Par où la personne a prouvé son adresse : e-mail Resend, e-mail Brevo, ou compte déjà vérifié.
alter table public.mediumia_campaign_codes add column channel text not null default 'resend'
 check(channel in ('resend','brevo','account'));

-- Minuit UTC, heure à laquelle les compteurs du jour repartent à zéro.
create function public.mediumia_utc_day(p_at timestamptz) returns timestamptz
language sql immutable set search_path='' as $$ select date_trunc('day',p_at at time zone 'UTC') at time zone 'UTC' $$;

-- Places prises aujourd'hui : liens demandés et comptes vérifiés, même règle pour tous.
create function public.mediumia_campaign_today(p_campaign_id uuid, p_at timestamptz) returns int
language sql stable set search_path='' as $$
 select count(*)::int from public.mediumia_campaign_codes where campaign_id=p_campaign_id and created_at>=public.mediumia_utc_day(p_at);
$$;

-- Ajoute : le quota du jour est-il atteint, et quand de nouvelles places s'ouvrent.
-- Aucun chiffre n'est donné au public. Vide le dernier jour : il n'y a pas de lendemain.
create or replace function public.mediumia_campaign_current(p_slug text default null) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare c public.mediumia_campaigns; v_now timestamptz := clock_timestamp(); v_state text; v_full boolean; v_next timestamptz;
begin
 select * into c from public.mediumia_campaigns x
 where x.status<>'draft' and (p_slug is null or x.slug=p_slug) and (p_slug is not null or x.ends_at>v_now-interval '30 days')
 order by case public.mediumia_campaign_state(x.status,x.emergency_stop,x.starts_at,x.ends_at,x.granted_count,x.quota,v_now)
  when 'open' then 0 when 'full' then 1 when 'paused' then 2 when 'upcoming' then 3 else 4 end, x.starts_at
 limit 1;
 if c.id is null then return null; end if;
 v_state := public.mediumia_campaign_state(c.status,c.emergency_stop,c.starts_at,c.ends_at,c.granted_count,c.quota,v_now);
 v_full := v_state='open' and public.mediumia_campaign_today(c.id,v_now)>=c.daily_email_limit;
 v_next := public.mediumia_utc_day(v_now)+interval '1 day';
 return jsonb_build_object('id',c.id,'slug',c.slug,'name',c.name,'giftTitle',c.gift_title,'giftDescription',c.gift_description,
  -- Le message ne sort pas du serveur avant l’ouverture.
  'message',case when v_state in ('open','full') then c.message end,
  'appearance',c.appearance,'startsAt',c.starts_at,'endsAt',c.ends_at,'quota',c.quota,'state',v_state,
  'todayFull',v_full,'reopensAt',case when v_full and c.daily_email_limit>0 and v_next<c.ends_at then v_next end);
end $$;

-- Même demande qu'avant. Nouveau : la base dit par quelle messagerie écrire.
drop function public.mediumia_campaign_request_code(uuid,text,text,text,text,text,text);
create function public.mediumia_campaign_request_code(p_campaign_id uuid, p_email_hash text, p_contact_hash text, p_code_hash text, p_link_hash text, p_source text, p_optin_email text default null, p_brevo boolean default false) returns jsonb
language plpgsql security definer set search_path='' as $$
declare c public.mediumia_campaigns; v_now timestamptz; v_state text; v_id uuid; v_provider text; v_limit int;
begin
 select * into c from public.mediumia_campaigns where id=p_campaign_id for update;
 if c.id is null then return jsonb_build_object('ok',false,'reason','not_found'); end if;
 v_now := clock_timestamp();
 v_state := public.mediumia_campaign_state(c.status,c.emergency_stop,c.starts_at,c.ends_at,c.granted_count,c.quota,v_now);
 -- Même réponse pour tous : on ne dit jamais si une adresse a déjà reçu son cadeau.
 -- Une personne déjà servie le retrouve par le lien de son e-mail, valable six mois.
 if v_state<>'open' then return jsonb_build_object('ok',false,'reason',v_state); end if;
 if exists(select from public.mediumia_campaign_codes where campaign_id=c.id and email_hash=p_email_hash and created_at>v_now-interval '45 seconds') then
  return jsonb_build_object('ok',false,'reason','too_soon'); end if;
 if (select count(*) from public.mediumia_campaign_codes where campaign_id=c.id and email_hash=p_email_hash and created_at>v_now-interval '24 hours')>=5 then
  return jsonb_build_object('ok',false,'reason','too_many'); end if;
 v_provider := case when c.email_provider='brevo' and coalesce(p_brevo,false) then 'brevo' else 'resend' end;
 v_limit := case when v_provider=c.email_provider then c.daily_email_limit else least(c.daily_email_limit,30) end;
 if public.mediumia_campaign_today(c.id,v_now)>=v_limit then return jsonb_build_object('ok',false,'reason','daily_limit'); end if;
 insert into public.mediumia_campaign_codes(campaign_id,email_hash,contact_hash,code_hash,link_hash,source,optin_email,channel,created_at,expires_at,link_expires_at)
 values(c.id,p_email_hash,p_contact_hash,p_code_hash,p_link_hash,p_source,p_optin_email,v_provider,v_now,v_now+interval '20 minutes',c.ends_at) returning id into v_id;
 return jsonb_build_object('ok',true,'id',v_id,'provider',v_provider);
end $$;

-- Personne connectée, adresse déjà vérifiée par son compte : aucun e-mail. Mêmes contrôles
-- (état, dates, quota total, quota du jour, un cadeau par adresse), puis l'attribution passe
-- par mediumia_campaign_claim, la même que pour un lien reçu. Déjà servie : même cadeau rendu,
-- sans prendre de place.
create function public.mediumia_campaign_claim_account(p_campaign_id uuid, p_email_hash text, p_contact_hash text, p_code_hash text, p_link_hash text, p_source text, p_pack_token_hash text, p_consent_version text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare c public.mediumia_campaigns; v_now timestamptz; v_state text; v_link text;
begin
 select * into c from public.mediumia_campaigns where id=p_campaign_id for update;
 if c.id is null then return jsonb_build_object('ok',false,'reason','not_found'); end if;
 v_now := clock_timestamp();
 if exists(select from public.mediumia_campaign_claims where campaign_id=c.id and email_hash=p_email_hash) then
  select link_hash into v_link from public.mediumia_campaign_codes
  where campaign_id=c.id and email_hash=p_email_hash and used_at is not null and link_expires_at>v_now order by created_at desc limit 1;
  if v_link is null then return jsonb_build_object('ok',false,'reason','link_expired'); end if;
 else
  v_state := public.mediumia_campaign_state(c.status,c.emergency_stop,c.starts_at,c.ends_at,c.granted_count,c.quota,v_now);
  if v_state<>'open' then return jsonb_build_object('ok',false,'reason',v_state); end if;
  if public.mediumia_campaign_today(c.id,v_now)>=c.daily_email_limit then return jsonb_build_object('ok',false,'reason','daily_limit'); end if;
  -- Code déjà expiré : cette ligne ne s'ouvre que par son lien, connu du serveur seul.
  insert into public.mediumia_campaign_codes(campaign_id,email_hash,contact_hash,code_hash,link_hash,source,channel,created_at,expires_at,link_expires_at)
  values(c.id,p_email_hash,p_contact_hash,p_code_hash,p_link_hash,p_source,'account',v_now,v_now,c.ends_at);
  v_link := p_link_hash;
 end if;
 return public.mediumia_campaign_claim(c.id,p_email_hash,null,v_link,p_pack_token_hash,p_consent_version);
end $$;

-- Messagerie et limite des nouvelles. Une seule ligne, réglée dans l'espace de Sébastien.
create table public.mediumia_email_settings(
 singleton boolean primary key default true check(singleton),
 newsletter_provider text not null default 'resend' check(newsletter_provider in ('resend','brevo')),
 newsletter_daily_limit int not null default 50 check(newsletter_daily_limit between 0 and 5000),
 updated_at timestamptz not null default now(),
 updated_by uuid);
alter table public.mediumia_email_settings enable row level security;
revoke all on public.mediumia_email_settings from public, anon, authenticated;
grant select, insert, update on public.mediumia_email_settings to service_role;
insert into public.mediumia_email_settings default values;

-- Même prise des destinataires qu'avant (accord relu, jamais deux fois). Nouveau : la limite
-- par 24 h et la messagerie viennent du réglage ci-dessus.
drop function public.mediumia_newsletter_claim(uuid,int);
create function public.mediumia_newsletter_claim(p_id uuid, p_limit int, p_brevo boolean default false) returns table(email text, unsubscribe_hash text, provider text)
language plpgsql security definer set search_path='' as $$
declare room int; e public.mediumia_email_settings; v_provider text; v_limit int;
begin
 perform pg_advisory_xact_lock(hashtext('mediumia_newsletter'));
 select * into e from public.mediumia_email_settings;
 v_provider := case when e.newsletter_provider='brevo' and coalesce(p_brevo,false) then 'brevo' else 'resend' end;
 v_limit := case when v_provider=e.newsletter_provider then e.newsletter_daily_limit else least(coalesce(e.newsletter_daily_limit,50),50) end;
 update public.mediumia_newsletter_sends n set status='skipped' where n.newsletter_id=p_id and n.status='queued'
  and not exists(select from public.mediumia_marketing_subscriptions s where s.email=n.email and s.status='subscribed' and s.unsubscribe_token_hash is not null);
 -- Un envoi interrompu en route reste « à vérifier » : jamais relancé.
 update public.mediumia_newsletter_sends n set status='review' where n.newsletter_id=p_id and n.status='sending' and n.claimed_at<now()-interval '10 minutes';
 select v_limit-count(*) into room from public.mediumia_newsletter_sends n where n.claimed_at>now()-interval '24 hours';
 return query
 with pris as (
  update public.mediumia_newsletter_sends n set status='sending', attempts=n.attempts+1, claimed_at=now()
  where n.newsletter_id=p_id and n.email in (select q.email from public.mediumia_newsletter_sends q where q.newsletter_id=p_id and q.status='queued' order by q.attempts, q.email limit greatest(0,least(p_limit,room)))
  returning n.email)
 select p.email, s.unsubscribe_token_hash, v_provider from pris p join public.mediumia_marketing_subscriptions s on s.email=p.email;
end $$;

-- 'release' : la messagerie a atteint son quota. La personne reste à servir, sans essai perdu.
create or replace function public.mediumia_newsletter_finish(p_id uuid, p_email text, p_status text) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 if p_status='release' then
  update public.mediumia_newsletter_sends set status='queued', attempts=greatest(0,attempts-1), claimed_at=null where newsletter_id=p_id and email=p_email and status='sending';
  return found;
 end if;
 if p_status not in ('sent','review','skipped','retry') then return false; end if;
 update public.mediumia_newsletter_sends set status=case when p_status<>'retry' then p_status when attempts>=3 then 'failed' else 'queued' end
 where newsletter_id=p_id and email=p_email and status='sending';
 return found;
end $$;

revoke all on function public.mediumia_utc_day(timestamptz), public.mediumia_campaign_today(uuid,timestamptz),
 public.mediumia_campaign_request_code(uuid,text,text,text,text,text,text,boolean), public.mediumia_campaign_claim_account(uuid,text,text,text,text,text,text,text),
 public.mediumia_newsletter_claim(uuid,int,boolean) from public, anon, authenticated;
grant execute on function public.mediumia_utc_day(timestamptz), public.mediumia_campaign_today(uuid,timestamptz),
 public.mediumia_campaign_request_code(uuid,text,text,text,text,text,text,boolean), public.mediumia_campaign_claim_account(uuid,text,text,text,text,text,text,text),
 public.mediumia_newsletter_claim(uuid,int,boolean) to service_role;

notify pgrst, 'reload schema';
