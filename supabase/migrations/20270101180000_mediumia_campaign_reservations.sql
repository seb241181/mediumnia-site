-- Liste d'attente : chaque e-mail envoyé garantit une enveloppe.
--
-- Additive. Avant l'envoi, sous le verrou de la campagne, le cadeau est mis de côté pour une
-- seule personne. Il compte aussitôt dans le quota du jour (ligne de demande) et dans le total
-- (cadeaux donnés + réservés <= quota). Personne d'autre ne peut le prendre avant l'échéance
-- écrite dans l'e-mail. Passé ce délai, il redevient disponible.
-- Une seule réservation et un seul lien par envoi, même après une coupure. Issue inconnue :
-- rien n'est renvoyé, le cadeau reste réservé et l'administration le signale.

create table public.mediumia_campaign_reservations(
 campaign_id uuid not null references public.mediumia_campaigns(id) on delete cascade,
 email_hash text not null check(email_hash ~ '^[0-9a-f]{64}$'),
 -- Demande retirée (e-mail refusé) : la réservation part avec elle.
 code_id uuid not null unique references public.mediumia_campaign_codes(id) on delete cascade,
 expires_at timestamptz not null,
 created_at timestamptz not null default clock_timestamp(),
 primary key(campaign_id,email_hash));
alter table public.mediumia_campaign_reservations enable row level security;
revoke all on public.mediumia_campaign_reservations from public, anon, authenticated;
grant select on public.mediumia_campaign_reservations to service_role;

-- Demande liée à l'envoi en cours : permet de vérifier plus tard s'il est vraiment parti.
alter table public.mediumia_campaign_waitlist add column code_id uuid references public.mediumia_campaign_codes(id) on delete set null;

-- Réservation valable : avant l'échéance, ou tant qu'on ignore si son e-mail est parti.
create function public.mediumia_campaign_held(p_campaign_id uuid, p_at timestamptz) returns setof public.mediumia_campaign_reservations
language sql stable set search_path='' as $$
 select r.* from public.mediumia_campaign_reservations r where r.campaign_id=p_campaign_id and (r.expires_at>p_at
  or exists(select from public.mediumia_campaign_waitlist w where w.campaign_id=r.campaign_id and w.code_id=r.code_id and w.sending_at is not null));
$$;

-- Cadeaux donnés + réservés. p_except : sa propre réservation ne gêne pas son bénéficiaire.
create function public.mediumia_campaign_taken(p_campaign_id uuid, p_granted int, p_at timestamptz, p_except text default null) returns int
language sql stable set search_path='' as $$
 select p_granted+(select count(*)::int from public.mediumia_campaign_held(p_campaign_id,p_at) r where r.email_hash is distinct from p_except);
$$;

-- Baisser le nombre de cadeaux ne peut pas annuler une réservation en cours.
create function public.mediumia_campaign_quota_guard() returns trigger
language plpgsql set search_path='' as $$
begin
 if new.quota<old.quota and new.quota<public.mediumia_campaign_taken(new.id,new.granted_count,clock_timestamp()) then
  raise exception 'quota_below_reserved' using errcode='23514'; end if;
 return new;
end $$;
create trigger mediumia_campaign_quota_guard before update of quota on public.mediumia_campaigns for each row execute function public.mediumia_campaign_quota_guard();

-- Page publique : un cadeau réservé n'est plus proposé. « waitlist » : inscription possible.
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
 v_state := public.mediumia_campaign_state(c.status,c.emergency_stop,c.starts_at,c.ends_at,public.mediumia_campaign_taken(c.id,c.granted_count,v_now),c.quota,v_now);
 v_full := v_state='open' and public.mediumia_campaign_today(c.id,v_now)>=c.daily_email_limit;
 v_next := public.mediumia_utc_day(v_now)+interval '1 day';
 return jsonb_build_object('id',c.id,'slug',c.slug,'name',c.name,'giftTitle',c.gift_title,'giftDescription',c.gift_description,
  -- Le message ne sort pas du serveur avant l’ouverture.
  'message',case when v_state in ('open','full') then c.message end,
  'appearance',c.appearance,'startsAt',c.starts_at,'endsAt',c.ends_at,'quota',c.quota,'state',v_state,
  'todayFull',v_full,'reopensAt',case when v_full and c.daily_email_limit>0 and v_next<c.ends_at then v_next end,
  'waitlist',c.email_provider='brevo');
end $$;

-- Identique à la version précédente, sauf l'état : les cadeaux réservés comptent comme pris.
create or replace function public.mediumia_campaign_request_code(p_campaign_id uuid, p_email_hash text, p_contact_hash text, p_code_hash text, p_link_hash text, p_source text, p_optin_email text default null, p_brevo boolean default false) returns jsonb
language plpgsql security definer set search_path='' as $$
declare c public.mediumia_campaigns; v_now timestamptz; v_state text; v_id uuid; v_provider text; v_limit int;
begin
 select * into c from public.mediumia_campaigns where id=p_campaign_id for update;
 if c.id is null then return jsonb_build_object('ok',false,'reason','not_found'); end if;
 v_now := clock_timestamp();
 v_state := public.mediumia_campaign_state(c.status,c.emergency_stop,c.starts_at,c.ends_at,public.mediumia_campaign_taken(c.id,c.granted_count,v_now,p_email_hash),c.quota,v_now);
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

-- Identique à la version précédente, sauf : les cadeaux réservés aux autres ne sont plus à
-- prendre, et la réservation de la personne devient son cadeau dans la même transaction.
create or replace function public.mediumia_campaign_claim(p_campaign_id uuid, p_email_hash text, p_code_hash text, p_link_hash text, p_pack_token_hash text, p_consent_version text) returns jsonb
language plpgsql security definer set search_path='' as $$
declare c public.mediumia_campaigns; k public.mediumia_campaign_codes; v_claim public.mediumia_campaign_claims; v_pack public.chronosphere_credit_packs;
 v_now timestamptz; v_state text; v_pack_id uuid; v_optin text;
begin
 if (p_code_hash is null)=(p_link_hash is null) then return jsonb_build_object('ok',false,'reason','code_invalid'); end if;
 -- Toutes les attributions d’une campagne passent une par une.
 select * into c from public.mediumia_campaigns where id=p_campaign_id for update;
 if c.id is null then return jsonb_build_object('ok',false,'reason','not_found'); end if;
 v_now := clock_timestamp();

 if p_link_hash is not null then
  select * into k from public.mediumia_campaign_codes where campaign_id=c.id and link_hash=p_link_hash and email_hash=p_email_hash for update;
  if k.id is null or k.link_expires_at<=v_now then return jsonb_build_object('ok',false,'reason','link_expired'); end if;
 else
  select * into k from public.mediumia_campaign_codes where campaign_id=c.id and email_hash=p_email_hash order by created_at desc limit 1 for update;
  if k.id is null or k.expires_at<=v_now then return jsonb_build_object('ok',false,'reason','code_expired'); end if;
  if k.attempts>=5 then return jsonb_build_object('ok',false,'reason','code_locked'); end if;
  if k.code_hash<>p_code_hash then
   update public.mediumia_campaign_codes set attempts=attempts+1 where id=k.id;
   return jsonb_build_object('ok',false,'reason',case when k.attempts>=4 then 'code_locked' else 'code_invalid' end);
  end if;
 end if;

 select * into v_claim from public.mediumia_campaign_claims where campaign_id=c.id and email_hash=p_email_hash;
 if v_claim.id is not null then
  select * into v_pack from public.chronosphere_credit_packs where id=v_claim.pack_id for update;
  v_optin := k.optin_email;
  update public.mediumia_campaign_codes set used_at=coalesce(used_at,v_now), optin_email=null, link_expires_at=greatest(link_expires_at,v_claim.created_at+interval '6 months') where id=k.id;
  -- Le jeton est recalculé, jamais stocké : si le secret du serveur a changé, on raccorde.
  if v_pack.pack_token_hash<>p_pack_token_hash then update public.chronosphere_credit_packs set pack_token_hash=p_pack_token_hash where id=v_pack.id; end if;
  return jsonb_build_object('ok',true,'outcome',case when v_pack.credits_remaining>0 then 'already_granted' else 'already_used' end,'optinEmail',v_optin);
 end if;

 v_state := public.mediumia_campaign_state(c.status,c.emergency_stop,c.starts_at,c.ends_at,public.mediumia_campaign_taken(c.id,c.granted_count,v_now,p_email_hash),c.quota,v_now);
 if v_state<>'open' then return jsonb_build_object('ok',false,'reason',v_state); end if;

 insert into public.chronosphere_credit_packs(pack_token_hash,amount_cents,currency,credits_total,credits_remaining,status,consent_version,product_type,grant_kind,grant_reference)
 values(p_pack_token_hash,0,'EUR',1,1,'active',p_consent_version,'gift1','courtesy','campaign:'||c.id||':'||p_email_hash) returning id into v_pack_id;
 insert into public.mediumia_campaign_claims(campaign_id,email_hash,contact_hash,pack_id,source,created_at) values(c.id,p_email_hash,k.contact_hash,v_pack_id,k.source,v_now);
 delete from public.mediumia_campaign_reservations where campaign_id=c.id and email_hash=p_email_hash;
 update public.mediumia_campaigns set granted_count=granted_count+1 where id=c.id;
 update public.mediumia_campaign_codes set used_at=v_now, optin_email=null, link_expires_at=v_now+interval '6 months' where id=k.id;
 return jsonb_build_object('ok',true,'outcome','granted','optinEmail',k.optin_email);
end $$;

-- Identique, sauf : une personne qui a une réservation la prend, même si la journée est pleine.
create or replace function public.mediumia_campaign_claim_account(p_campaign_id uuid, p_email_hash text, p_contact_hash text, p_code_hash text, p_link_hash text, p_source text, p_pack_token_hash text, p_consent_version text) returns jsonb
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
  select k.link_hash into v_link from public.mediumia_campaign_held(c.id,v_now) r join public.mediumia_campaign_codes k on k.id=r.code_id where r.email_hash=p_email_hash;
  if v_link is null then
   v_state := public.mediumia_campaign_state(c.status,c.emergency_stop,c.starts_at,c.ends_at,public.mediumia_campaign_taken(c.id,c.granted_count,v_now),c.quota,v_now);
   if v_state<>'open' then return jsonb_build_object('ok',false,'reason',v_state); end if;
   if public.mediumia_campaign_today(c.id,v_now)>=c.daily_email_limit then return jsonb_build_object('ok',false,'reason','daily_limit'); end if;
   -- Code déjà expiré : cette ligne ne s'ouvre que par son lien, connu du serveur seul.
   insert into public.mediumia_campaign_codes(campaign_id,email_hash,contact_hash,code_hash,link_hash,source,channel,created_at,expires_at,link_expires_at)
   values(c.id,p_email_hash,p_contact_hash,p_code_hash,p_link_hash,p_source,'account',v_now,v_now,c.ends_at);
   v_link := p_link_hash;
  end if;
 end if;
 return public.mediumia_campaign_claim(c.id,p_email_hash,null,v_link,p_pack_token_hash,p_consent_version);
end $$;

-- Inscription. La liste n'existe que par Brevo : la part de Resend reste aux rendez-vous.
create or replace function public.mediumia_campaign_wait(p_campaign_id uuid, p_email_hash text, p_email text, p_source text, p_brevo boolean default false) returns jsonb
language plpgsql security definer set search_path='' as $$
declare c public.mediumia_campaigns; v_now timestamptz; v_state text; v_taken int;
begin
 select * into c from public.mediumia_campaigns where id=p_campaign_id for update;
 if c.id is null then return jsonb_build_object('ok',false,'reason','not_found'); end if;
 v_now := clock_timestamp();
 v_taken := public.mediumia_campaign_taken(c.id,c.granted_count,v_now);
 v_state := public.mediumia_campaign_state(c.status,c.emergency_stop,c.starts_at,c.ends_at,v_taken,c.quota,v_now);
 if v_state<>'open' then return jsonb_build_object('ok',false,'reason',v_state); end if;
 if c.email_provider<>'brevo' or not coalesce(p_brevo,false) then return jsonb_build_object('ok',false,'reason','unavailable'); end if;
 if public.mediumia_campaign_today(c.id,v_now)<c.daily_email_limit then return jsonb_build_object('ok',false,'reason','available'); end if;
 if c.daily_email_limit=0 or public.mediumia_utc_day(v_now)+interval '1 day'>=c.ends_at then return jsonb_build_object('ok',false,'reason','last_day'); end if;
 if exists(select from public.mediumia_campaign_waitlist where campaign_id=c.id and email_hash=p_email_hash) then return jsonb_build_object('ok',true); end if;
 -- Jamais plus d'inscrits que de cadeaux encore libres : pas de fausse promesse.
 if (select count(*) from public.mediumia_campaign_waitlist where campaign_id=c.id)>=c.quota-v_taken then return jsonb_build_object('ok',false,'reason','wait_full'); end if;
 insert into public.mediumia_campaign_waitlist(campaign_id,email_hash,email,source) values(c.id,p_email_hash,p_email,p_source);
 return jsonb_build_object('ok',true);
end $$;

-- Personne suivante. Seules celles qui ont déjà leur cadeau quittent la liste sans e-mail ;
-- une réservation encore valable n'est pas doublée. Les relances (code_id gardé) passent d'abord.
create or replace function public.mediumia_campaign_wait_next(p_campaign_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare w public.mediumia_campaign_waitlist;
begin
 delete from public.mediumia_campaign_waitlist x where x.campaign_id=p_campaign_id
  and exists(select from public.mediumia_campaign_claims k where k.campaign_id=x.campaign_id and k.email_hash=x.email_hash);
 update public.mediumia_campaign_waitlist set sending_at=clock_timestamp()
 where campaign_id=p_campaign_id and email_hash=(
  select q.email_hash from public.mediumia_campaign_waitlist q where q.campaign_id=p_campaign_id and q.sending_at is null
   and (q.code_id is not null or not exists(select from public.mediumia_campaign_held(p_campaign_id,clock_timestamp()) r where r.email_hash=q.email_hash))
  order by q.code_id is null, q.created_at, q.email_hash limit 1 for update skip locked)
 returning * into w;
 return case when w.email_hash is not null then jsonb_build_object('emailHash',w.email_hash,'email',w.email,'source',w.source) end;
end $$;

-- Met le cadeau de côté AVANT l'envoi. Tout ou rien, sous le verrou de la campagne.
-- Relance d'un envoi dont on a la preuve qu'il n'est pas parti : même réservation, même lien,
-- échéance seulement repoussée. p_code_id est choisi par le serveur, qui en tire le lien.
create function public.mediumia_campaign_wait_reserve(p_campaign_id uuid, p_code_id uuid, p_email_hash text, p_contact_hash text, p_code_hash text, p_link_hash text, p_source text, p_brevo boolean) returns jsonb
language plpgsql security definer set search_path='' as $$
declare c public.mediumia_campaigns; w public.mediumia_campaign_waitlist; k public.mediumia_campaign_codes; v_now timestamptz; v_state text; v_until timestamptz; v_spent bigint; v_due int;
begin
 select * into c from public.mediumia_campaigns where id=p_campaign_id for update;
 if c.id is null then return jsonb_build_object('ok',false,'reason','not_found'); end if;
 select * into w from public.mediumia_campaign_waitlist where campaign_id=c.id and email_hash=p_email_hash for update;
 if w.sending_at is null then return jsonb_build_object('ok',false,'reason','not_waiting'); end if;
 v_now := clock_timestamp();
 if exists(select from public.mediumia_campaign_claims where campaign_id=c.id and email_hash=p_email_hash) then return jsonb_build_object('ok',false,'reason','already_served'); end if;
 if w.code_id is not null then select * into k from public.mediumia_campaign_codes where id=w.code_id for update; end if;
 v_state := public.mediumia_campaign_state(c.status,c.emergency_stop,c.starts_at,c.ends_at,public.mediumia_campaign_taken(c.id,c.granted_count,v_now,p_email_hash),c.quota,v_now);
 if v_state<>'open' then return jsonb_build_object('ok',false,'reason',v_state); end if;
 if c.email_provider<>'brevo' or not coalesce(p_brevo,false) then return jsonb_build_object('ok',false,'reason','unavailable'); end if;
 -- Jour décidé ici, sous verrou : une demande à cheval sur minuit compte dans un seul jour.
 if (k.id is null or k.created_at<public.mediumia_utc_day(v_now)) and public.mediumia_campaign_today(c.id,v_now)>=c.daily_email_limit then
  return jsonb_build_object('ok',false,'reason','daily_limit'); end if;
 -- Au moins 48 heures, arrondies à l'heure pleine, sans dépasser la fin de la campagne.
 v_until := least(date_trunc('hour',v_now+interval '49 hours'),c.ends_at);
 if k.id is not null then
  update public.mediumia_campaign_codes set created_at=v_now where id=k.id;
  update public.mediumia_campaign_reservations set expires_at=greatest(expires_at,v_until) where code_id=k.id returning expires_at into v_until;
  return jsonb_build_object('ok',true,'id',k.id,'linkHash',k.link_hash,'provider','brevo','reservedUntil',v_until,'resumed',true);
 end if;
 -- Une enveloppe promise doit pouvoir être lue : il faut de quoi payer sa lecture, celles déjà
 -- réservées et celles des cadeaux pas encore lus (moitié du montant maximal d'un appel chacune,
 -- soit 0,05 $ pour un coût réel d'environ 0,03 $).
 select coalesce(sum(case when status='settled' then cost_microusd else reserved_microusd end),0) into v_spent from public.mediumia_campaign_ai_usage where campaign_id=c.id;
 select public.mediumia_campaign_taken(c.id,c.granted_count,v_now)+1
  -(select count(*) from public.mediumia_campaign_claims x where x.campaign_id=c.id and exists(select from public.mediumia_campaign_ai_usage u where u.pack_id=x.pack_id and u.succeeded)) into v_due;
 if v_spent+v_due*(c.ai_reserve_microusd/2)>c.ai_budget_microusd then return jsonb_build_object('ok',false,'reason','ai_budget_reached'); end if;
 delete from public.mediumia_campaign_reservations where campaign_id=c.id and email_hash=p_email_hash and expires_at<=v_now;
 insert into public.mediumia_campaign_codes(id,campaign_id,email_hash,contact_hash,code_hash,link_hash,source,channel,created_at,expires_at,link_expires_at)
 values(p_code_id,c.id,p_email_hash,p_contact_hash,p_code_hash,p_link_hash,p_source,'brevo',v_now,v_now,c.ends_at);
 insert into public.mediumia_campaign_reservations(campaign_id,email_hash,code_id,expires_at) values(c.id,p_email_hash,p_code_id,v_until);
 update public.mediumia_campaign_waitlist set code_id=p_code_id where campaign_id=c.id and email_hash=p_email_hash;
 return jsonb_build_object('ok',true,'id',p_code_id,'linkHash',p_link_hash,'provider','brevo','reservedUntil',v_until,'resumed',false);
end $$;

-- 'served' : e-mail parti, l'adresse est effacée.
-- 'retry'  : rien n'est parti, on recommencera avec la même réservation et le même lien.
-- 'later'  : premier envoi refusé par la messagerie, cadeau libéré, inscription en fin de liste.
-- p_code_id : n'agit que si c'est bien cet envoi-là (deux vérifications, une seule relance).
drop function public.mediumia_campaign_wait_done(uuid,text,text);
create function public.mediumia_campaign_wait_done(p_campaign_id uuid, p_email_hash text, p_result text, p_code_id uuid default null) returns boolean
language plpgsql security definer set search_path='' as $$
declare w public.mediumia_campaign_waitlist;
begin
 if p_result not in ('served','retry','later') then return false; end if;
 select * into w from public.mediumia_campaign_waitlist where campaign_id=p_campaign_id and email_hash=p_email_hash and sending_at is not null for update;
 if w.email_hash is null or (p_code_id is not null and w.code_id is distinct from p_code_id) then return false; end if;
 if p_result='served' then
  delete from public.mediumia_campaign_waitlist where campaign_id=p_campaign_id and email_hash=p_email_hash;
 elsif p_result='retry' then
  update public.mediumia_campaign_waitlist set sending_at=null where campaign_id=p_campaign_id and email_hash=p_email_hash;
 else
  update public.mediumia_campaign_waitlist set sending_at=null, code_id=null, created_at=clock_timestamp() where campaign_id=p_campaign_id and email_hash=p_email_hash;
  delete from public.mediumia_campaign_codes where id=w.code_id and used_at is null;
 end if;
 return true;
end $$;

-- Envois dont on ignore l'issue depuis plus d'une heure : à vérifier chez Brevo. Le cadeau
-- reste réservé et l'inscription gardée en attendant, sans limite de durée avant la fin.
create function public.mediumia_campaign_wait_pending(p_campaign_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
begin
 -- Interrompu avant la réservation : rien n'a pu partir.
 update public.mediumia_campaign_waitlist set sending_at=null where campaign_id=p_campaign_id and code_id is null and sending_at<clock_timestamp()-interval '1 hour';
 -- Cadeau ouvert : l'e-mail était donc arrivé.
 delete from public.mediumia_campaign_waitlist x where x.campaign_id=p_campaign_id
  and exists(select from public.mediumia_campaign_claims k where k.campaign_id=x.campaign_id and k.email_hash=x.email_hash);
 return (select coalesce(jsonb_agg(jsonb_build_object('emailHash',q.email_hash,'codeId',q.code_id,'sentAt',q.sending_at) order by q.sending_at),'[]'::jsonb) from (
  select * from public.mediumia_campaign_waitlist where campaign_id=p_campaign_id and code_id is not null and sending_at<clock_timestamp()-interval '1 hour' order by sending_at limit 100) q);
end $$;

-- Administration : des nombres, aucune adresse. Un envoi en cours depuis moins de dix minutes
-- n'est pas une anomalie.
create function public.mediumia_campaign_waiting(p_campaign_id uuid) returns jsonb
language sql stable security definer set search_path='' as $$
 select jsonb_build_object('reserved',public.mediumia_campaign_taken(p_campaign_id,0,clock_timestamp()),
  'expired',(select count(*) from public.mediumia_campaign_reservations where campaign_id=p_campaign_id)-public.mediumia_campaign_taken(p_campaign_id,0,clock_timestamp()),
  'waiting',(select count(*) from public.mediumia_campaign_waitlist where campaign_id=p_campaign_id and code_id is null),
  'uncertain',(select count(*) from public.mediumia_campaign_waitlist where campaign_id=p_campaign_id and code_id is not null and sending_at<clock_timestamp()-interval '10 minutes'),
  'uncertainSince',(select min(sending_at) from public.mediumia_campaign_waitlist where campaign_id=p_campaign_id and code_id is not null and sending_at<clock_timestamp()-interval '10 minutes'));
$$;

create or replace function public.mediumia_campaign_cleanup() returns int
language plpgsql security definer set search_path='' as $$
declare v_count int;
begin
 delete from public.mediumia_campaign_codes where link_expires_at<now();
 get diagnostics v_count = row_count;
 update public.mediumia_campaign_codes set optin_email=null where optin_email is not null and created_at<now()-interval '7 days';
 delete from public.mediumia_campaign_waitlist w using public.mediumia_campaigns c where c.id=w.campaign_id and c.ends_at<=now();
 return v_count;
end $$;

revoke all on function public.mediumia_campaign_held(uuid,timestamptz), public.mediumia_campaign_taken(uuid,int,timestamptz,text), public.mediumia_campaign_quota_guard(), public.mediumia_campaign_wait_reserve(uuid,uuid,text,text,text,text,text,boolean),
 public.mediumia_campaign_wait_done(uuid,text,text,uuid), public.mediumia_campaign_wait_pending(uuid), public.mediumia_campaign_waiting(uuid) from public, anon, authenticated;
grant execute on function public.mediumia_campaign_held(uuid,timestamptz), public.mediumia_campaign_taken(uuid,int,timestamptz,text), public.mediumia_campaign_wait_reserve(uuid,uuid,text,text,text,text,text,boolean),
 public.mediumia_campaign_wait_done(uuid,text,text,uuid), public.mediumia_campaign_wait_pending(uuid), public.mediumia_campaign_waiting(uuid) to service_role;

notify pgrst, 'reload schema';
