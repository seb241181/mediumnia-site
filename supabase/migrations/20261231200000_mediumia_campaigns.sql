-- Campagnes événementielles MediumIA. Première campagne : « L’Enveloppe des Possibles ».
-- Un cadeau = un crédit ChronoSphère offert (courtesy / gift1) déjà prévu en base :
-- aucun paiement simulé, montant 0, donc rien dans le chiffre d’affaires.
-- Aucune modification des packs achetés, des rendez-vous ni des paiements.
-- Tout est réservé au serveur (service_role).
--
-- Vie privée : l’adresse n’est gardée que sous forme d’empreinte, sauf quand la
-- personne a coché les actualités, et seulement jusqu’à la vérification.

create table public.mediumia_campaigns(
 id uuid primary key default gen_random_uuid(),
 slug text not null unique check(slug ~ '^[a-z0-9]+(-[a-z0-9]+)*$' and length(slug) between 3 and 60),
 name text not null check(length(btrim(name)) between 3 and 80),
 gift_title text not null check(length(btrim(gift_title)) between 3 and 80),
 gift_description text not null check(length(btrim(gift_description)) between 3 and 400),
 message text not null check(length(btrim(message)) between 10 and 2000),
 appearance jsonb not null default '{}'::jsonb check(jsonb_typeof(appearance)='object' and length(appearance::text)<=2000),
 starts_at timestamptz not null,
 -- Fin exclue : « jusqu’au 7 janvier inclus » s’écrit 8 janvier 00:00, heure de Paris.
 ends_at timestamptz not null,
 quota int not null check(quota between 1 and 100000),
 granted_count int not null default 0,
 status text not null default 'draft' check(status in ('draft','active','suspended')),
 -- Arrêt d’urgence : plus de nouveau cadeau ET plus d’appel IA pour cette campagne.
 emergency_stop boolean not null default false,
 -- Millionièmes de dollar : la devise facturée par les fournisseurs d’IA.
 ai_budget_microusd bigint not null default 30000000 check(ai_budget_microusd between 0 and 1000000000),
 ai_reserve_microusd bigint not null default 100000 check(ai_reserve_microusd between 1000 and 10000000),
 -- La messagerie est partagée avec les rendez-vous : la campagne ne prend que sa part.
 daily_email_limit int not null default 30 check(daily_email_limit between 0 and 5000),
 created_at timestamptz not null default now(),
 updated_at timestamptz not null default now(),
 updated_by uuid,
 constraint mediumia_campaigns_dates check(ends_at>starts_at),
 -- Dernier rempart : même une erreur de code ne peut pas dépasser le quota.
 constraint mediumia_campaigns_quota check(granted_count between 0 and quota));

create table public.mediumia_campaign_claims(
 id uuid primary key default gen_random_uuid(),
 campaign_id uuid not null references public.mediumia_campaigns(id) on delete restrict,
 -- Adresse ramenée à sa forme unique (sans « +alias »), puis empreinte.
 email_hash text not null check(email_hash ~ '^[0-9a-f]{64}$'),
 -- Empreinte de l’adresse telle qu’elle a été saisie : la même que pour les lectures et les achats.
 contact_hash text not null check(contact_hash ~ '^[0-9a-f]{64}$'),
 pack_id uuid not null unique references public.chronosphere_credit_packs(id) on delete cascade,
 source text not null default 'direct' check(source ~ '^[a-z0-9-]{1,40}$'),
 created_at timestamptz not null default now(),
 constraint mediumia_campaign_claims_one_per_email unique(campaign_id,email_hash));

create table public.mediumia_campaign_codes(
 id uuid primary key default gen_random_uuid(),
 campaign_id uuid not null references public.mediumia_campaigns(id) on delete cascade,
 email_hash text not null check(email_hash ~ '^[0-9a-f]{64}$'),
 contact_hash text not null check(contact_hash ~ '^[0-9a-f]{64}$'),
 code_hash text not null check(code_hash ~ '^[0-9a-f]{64}$'),
 link_hash text not null unique check(link_hash ~ '^[0-9a-f]{64}$'),
 source text not null default 'direct' check(source ~ '^[a-z0-9-]{1,40}$'),
 -- Rempli seulement si la case des actualités est cochée ; vidé dès la vérification.
 optin_email text check(optin_email is null or length(optin_email)<=254),
 attempts int not null default 0,
 created_at timestamptz not null default now(),
 expires_at timestamptz not null,
 link_expires_at timestamptz not null,
 used_at timestamptz);
create index mediumia_campaign_codes_email on public.mediumia_campaign_codes(campaign_id,email_hash,created_at desc);
create index mediumia_campaign_codes_day on public.mediumia_campaign_codes(campaign_id,created_at);

create table public.mediumia_campaign_daily(
 campaign_id uuid not null references public.mediumia_campaigns(id) on delete cascade,
 day date not null,
 source text not null check(source ~ '^[a-z0-9-]{1,40}$'),
 metric text not null check(metric in ('visit','open')),
 total bigint not null default 0,
 primary key(campaign_id,day,source,metric));

create table public.mediumia_campaign_ai_usage(
 id uuid primary key default gen_random_uuid(),
 campaign_id uuid not null references public.mediumia_campaigns(id) on delete cascade,
 pack_id uuid references public.chronosphere_credit_packs(id) on delete set null,
 draw_id uuid,
 status text not null default 'reserved' check(status in ('reserved','settled')),
 reserved_microusd bigint not null check(reserved_microusd>=0),
 cost_microusd bigint check(cost_microusd>=0),
 -- Vrai si un fournisseur n’a pas renvoyé son décompte : coût maximal retenu.
 estimated boolean not null default false,
 input_tokens int not null default 0,
 output_tokens int not null default 0,
 models text not null default '',
 succeeded boolean,
 created_at timestamptz not null default now(),
 settled_at timestamptz,
 constraint mediumia_campaign_ai_usage_settled check((status='settled')=(cost_microusd is not null)));
create index mediumia_campaign_ai_usage_campaign on public.mediumia_campaign_ai_usage(campaign_id,status);
create index mediumia_campaign_ai_usage_pack on public.mediumia_campaign_ai_usage(pack_id);

alter table public.mediumia_campaigns enable row level security;
alter table public.mediumia_campaign_claims enable row level security;
alter table public.mediumia_campaign_codes enable row level security;
alter table public.mediumia_campaign_daily enable row level security;
alter table public.mediumia_campaign_ai_usage enable row level security;
revoke all on public.mediumia_campaigns, public.mediumia_campaign_claims, public.mediumia_campaign_codes, public.mediumia_campaign_daily, public.mediumia_campaign_ai_usage from public, anon, authenticated;
grant select, insert, update, delete on public.mediumia_campaigns, public.mediumia_campaign_claims, public.mediumia_campaign_codes, public.mediumia_campaign_daily, public.mediumia_campaign_ai_usage to service_role;

-- État vu par le public. Une seule définition, lue par la page et par l’attribution.
create function public.mediumia_campaign_state(p_status text, p_stop boolean, p_starts timestamptz, p_ends timestamptz, p_granted int, p_quota int, p_at timestamptz) returns text
language sql immutable set search_path='' as $$
 select case
  when p_status='draft' then 'draft'
  when p_at>=p_ends then 'ended'
  when p_stop or p_status='suspended' then 'paused'
  when p_at<p_starts then 'upcoming'
  when p_granted>=p_quota then 'full'
  else 'open' end;
$$;

-- Campagne à afficher : celle demandée, sinon l’ouverte, sinon la prochaine, sinon la dernière.
create function public.mediumia_campaign_current(p_slug text default null) returns jsonb
language plpgsql stable security definer set search_path='' as $$
declare c public.mediumia_campaigns; v_now timestamptz := clock_timestamp(); v_state text;
begin
 select * into c from public.mediumia_campaigns x
 where x.status<>'draft' and (p_slug is null or x.slug=p_slug) and (p_slug is not null or x.ends_at>v_now-interval '30 days')
 order by case public.mediumia_campaign_state(x.status,x.emergency_stop,x.starts_at,x.ends_at,x.granted_count,x.quota,v_now)
  when 'open' then 0 when 'full' then 1 when 'paused' then 2 when 'upcoming' then 3 else 4 end, x.starts_at
 limit 1;
 if c.id is null then return null; end if;
 v_state := public.mediumia_campaign_state(c.status,c.emergency_stop,c.starts_at,c.ends_at,c.granted_count,c.quota,v_now);
 return jsonb_build_object('id',c.id,'slug',c.slug,'name',c.name,'giftTitle',c.gift_title,'giftDescription',c.gift_description,
  -- Le message ne sort pas du serveur avant l’ouverture.
  'message',case when v_state in ('open','full') then c.message end,
  'appearance',c.appearance,'startsAt',c.starts_at,'endsAt',c.ends_at,'quota',c.quota,'state',v_state);
end $$;

create function public.mediumia_campaign_count(p_campaign_id uuid, p_metric text, p_source text) returns void
language plpgsql security definer set search_path='' as $$
begin
 insert into public.mediumia_campaign_daily as d(campaign_id,day,source,metric,total)
 select c.id,(clock_timestamp() at time zone 'Europe/Paris')::date,p_source,p_metric,1 from public.mediumia_campaigns c where c.id=p_campaign_id and c.status<>'draft'
 on conflict(campaign_id,day,source,metric) do update set total=d.total+1;
end $$;

-- Demande d’un code. Le verrou sur la campagne rend les plafonds exacts, même en rafale.
create function public.mediumia_campaign_request_code(p_campaign_id uuid, p_email_hash text, p_contact_hash text, p_code_hash text, p_link_hash text, p_source text, p_optin_email text default null) returns jsonb
language plpgsql security definer set search_path='' as $$
declare c public.mediumia_campaigns; v_now timestamptz; v_state text; v_id uuid;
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
 -- Jour UTC : c’est ainsi que la messagerie remet son compteur à zéro.
 if (select count(*) from public.mediumia_campaign_codes where campaign_id=c.id and created_at>=(date_trunc('day',v_now at time zone 'UTC') at time zone 'UTC'))>=c.daily_email_limit then
  return jsonb_build_object('ok',false,'reason','daily_limit'); end if;
 insert into public.mediumia_campaign_codes(campaign_id,email_hash,contact_hash,code_hash,link_hash,source,optin_email,created_at,expires_at,link_expires_at)
 values(c.id,p_email_hash,p_contact_hash,p_code_hash,p_link_hash,p_source,p_optin_email,v_now,v_now+interval '20 minutes',c.ends_at) returning id into v_id;
 return jsonb_build_object('ok',true,'id',v_id);
end $$;

-- Vérifie l’adresse (code tapé, ou lien reçu) puis attribue le cadeau, dans la même
-- transaction. Rejouer la demande rend toujours le même cadeau.
create function public.mediumia_campaign_claim(p_campaign_id uuid, p_email_hash text, p_code_hash text, p_link_hash text, p_pack_token_hash text, p_consent_version text) returns jsonb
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

 v_state := public.mediumia_campaign_state(c.status,c.emergency_stop,c.starts_at,c.ends_at,c.granted_count,c.quota,v_now);
 if v_state<>'open' then return jsonb_build_object('ok',false,'reason',v_state); end if;

 insert into public.chronosphere_credit_packs(pack_token_hash,amount_cents,currency,credits_total,credits_remaining,status,consent_version,product_type,grant_kind,grant_reference)
 values(p_pack_token_hash,0,'EUR',1,1,'active',p_consent_version,'gift1','courtesy','campaign:'||c.id||':'||p_email_hash) returning id into v_pack_id;
 insert into public.mediumia_campaign_claims(campaign_id,email_hash,contact_hash,pack_id,source,created_at) values(c.id,p_email_hash,k.contact_hash,v_pack_id,k.source,v_now);
 update public.mediumia_campaigns set granted_count=granted_count+1 where id=c.id;
 update public.mediumia_campaign_codes set used_at=v_now, optin_email=null, link_expires_at=v_now+interval '6 months' where id=k.id;
 return jsonb_build_object('ok',true,'outcome','granted','optinEmail',k.optin_email);
end $$;

-- Avant chaque appel IA d’un cadeau : réserve un montant. Les réservations comptent
-- comme dépensées, donc cent lectures lancées ensemble ne dépassent pas le plafond.
create function public.mediumia_campaign_ai_reserve(p_draw_id uuid) returns jsonb
language plpgsql security definer set search_path='' as $$
declare c public.mediumia_campaigns; v_pack uuid; v_campaign uuid; v_spent bigint; v_id uuid;
begin
 select d.pack_id, k.campaign_id into v_pack, v_campaign from public.chronosphere_pack_draws d join public.mediumia_campaign_claims k on k.pack_id=d.pack_id where d.id=p_draw_id;
 if v_campaign is null then return jsonb_build_object('ok',true); end if;
 select * into c from public.mediumia_campaigns where id=v_campaign for update;
 if c.emergency_stop then return jsonb_build_object('ok',false,'reason','emergency_stop'); end if;
 -- Une lecture qui échoue rend le crédit : sans cette limite, un seul cadeau relancé
 -- en boucle pourrait vider le budget de tous.
 if (select count(*) from public.mediumia_campaign_ai_usage where pack_id=v_pack)>=6 then return jsonb_build_object('ok',false,'reason','too_many_attempts'); end if;
 select coalesce(sum(case when status='settled' then cost_microusd else reserved_microusd end),0) into v_spent from public.mediumia_campaign_ai_usage where campaign_id=c.id;
 if v_spent+c.ai_reserve_microusd>c.ai_budget_microusd then return jsonb_build_object('ok',false,'reason','ai_budget_reached'); end if;
 insert into public.mediumia_campaign_ai_usage(campaign_id,pack_id,draw_id,reserved_microusd) values(c.id,v_pack,p_draw_id,c.ai_reserve_microusd) returning id into v_id;
 return jsonb_build_object('ok',true,'usageId',v_id);
end $$;

create function public.mediumia_campaign_ai_settle(p_usage_id uuid, p_cost_microusd bigint, p_input int, p_output int, p_models text, p_estimated boolean, p_succeeded boolean) returns boolean
language plpgsql security definer set search_path='' as $$
begin
 update public.mediumia_campaign_ai_usage set status='settled', cost_microusd=greatest(0,p_cost_microusd), input_tokens=greatest(0,p_input), output_tokens=greatest(0,p_output),
  models=left(coalesce(p_models,''),200), estimated=coalesce(p_estimated,false), succeeded=p_succeeded, settled_at=clock_timestamp()
 where id=p_usage_id and status='reserved';
 return found;
end $$;

-- Suivi pour l’administration. « Achats » : personnes servies qui ont payé quelque
-- chose APRÈS avoir reçu leur cadeau, reconnues par l’empreinte de leur adresse.
create function public.mediumia_campaign_stats(p_campaign_id uuid, p_include_sandbox boolean default false) returns jsonb
language sql stable security definer set search_path='' as $$
 with g as (
  select k.*, exists(select from public.chronosphere_pack_draws d where d.pack_id=k.pack_id and d.status='completed') as drawn
  from public.mediumia_campaign_claims k where k.campaign_id=p_campaign_id
 ), paid as (
  select encode(sha256(convert_to(lower(btrim(f.customer_email)),'UTF8')),'hex') h, f.occurred_at at_, f.gross_cents cents, 'rdv:'||coalesce(f.booking_id,f.id) ref
   from public.rdv_financial_entries f where f.direction='income' and f.entry_kind in ('arrhes','balance','full_payment') and f.gross_cents>0 and f.customer_email is not null
  union all select encode(sha256(convert_to(lower(btrim(x.buyer_email)),'UTF8')),'hex'), x.paid_at, x.price_cents, 'carte:'||x.id
   from public.gift_cards x where x.status in ('active','used') and (x.paypal_env='live' or p_include_sandbox)
  union all select encode(sha256(convert_to(lower(btrim(o.buyer_email)),'UTF8')),'hex'), o.captured_at, o.amount_cents-o.refunded_cents, 'oracle:'||o.id
   from public.lumia_oracle_orders o where o.captured_at is not null and o.amount_cents>o.refunded_cents and (o.environment='live' or p_include_sandbox)
  union all select encode(sha256(convert_to(lower(btrim(m.payer_email)),'UTF8')),'hex'), m.captured_at, m.amount_cents, 'formation:'||m.id
   from public.mediumia_paypal_purchases m where m.status in ('captured','provisioned') and (m.paypal_env='live' or p_include_sandbox)
  union all select encode(sha256(convert_to(lower(btrim(q.email)),'UTF8')),'hex'), q.paid_at, q.amount_cents, 'question:'||q.id
   from public.mediumia_email_questions q where q.paid_at is not null and q.status<>'refunded' and (q.paypal_env='live' or p_include_sandbox)
  union all select t.delivery_email_hash, t.captured_at, t.amount_cents, 'tirage:'||t.id
   from public.chronosphere_paid_draws t where t.captured_at is not null and t.delivery_email_hash is not null and (t.paypal_env='live' or p_include_sandbox)
  union all select distinct d.delivery_email_hash, p.captured_at, p.amount_cents, 'pack:'||p.id
   from public.chronosphere_credit_packs p join public.chronosphere_pack_draws d on d.pack_id=p.id
   where p.grant_kind='purchase' and p.captured_at is not null and d.delivery_email_hash is not null and (p.paypal_env='live' or p_include_sandbox)
 ), bought as (
  select g.id, g.source, p.ref, p.cents from g join paid p on p.h=g.contact_hash and p.at_>g.created_at
 ), seen as (
  select d.source, sum(d.total) filter(where d.metric='visit') visits, sum(d.total) filter(where d.metric='open') opens from public.mediumia_campaign_daily d where d.campaign_id=p_campaign_id group by 1
 ), sources as (
  select s.source, coalesce(max(n.visits),0) visits, coalesce(max(n.opens),0) opens,
   (select count(*) from g where g.source=s.source) gifts, (select count(*) from g where g.source=s.source and g.drawn) draws,
   (select count(distinct b.id) from bought b where b.source=s.source) buyers
  from (select source from seen union select source from g) s left join seen n on n.source=s.source group by s.source
 ), ai as (
  select coalesce(sum(cost_microusd) filter(where status='settled'),0) cost, coalesce(sum(reserved_microusd) filter(where status='reserved'),0) reserved,
   count(*) filter(where status='settled') calls, count(*) filter(where succeeded) readings, bool_or(estimated) estimated,
   coalesce(sum(input_tokens),0) tin, coalesce(sum(output_tokens),0) tout from public.mediumia_campaign_ai_usage where campaign_id=p_campaign_id
 )
 select jsonb_build_object(
  'visits',(select coalesce(sum(visits),0) from sources),'opens',(select coalesce(sum(opens),0) from sources),
  'gifts',(select count(*) from g),'draws',(select count(*) from g where drawn),
  'buyers',(select count(distinct id) from bought),'purchases',(select count(distinct ref) from bought),'purchasesCents',(select coalesce(sum(cents),0) from bought),
  'codesToday',(select count(*) from public.mediumia_campaign_codes where campaign_id=p_campaign_id and created_at>=(date_trunc('day',now() at time zone 'UTC') at time zone 'UTC')),
  'ai',(select jsonb_build_object('costMicrousd',cost,'reservedMicrousd',reserved,'calls',calls,'readings',readings,'estimated',coalesce(estimated,false),'inputTokens',tin,'outputTokens',tout) from ai),
  'sources',(select coalesce(jsonb_agg(to_jsonb(s) order by s.visits desc,s.gifts desc,s.source),'[]'::jsonb) from sources s));
$$;

-- Ménage quotidien : codes et liens périmés, et adresses gardées pour un accord jamais confirmé.
create function public.mediumia_campaign_cleanup() returns int
language plpgsql security definer set search_path='' as $$
declare v_count int;
begin
 delete from public.mediumia_campaign_codes where link_expires_at<now();
 get diagnostics v_count = row_count;
 update public.mediumia_campaign_codes set optin_email=null where optin_email is not null and created_at<now()-interval '7 days';
 return v_count;
end $$;

revoke all on function public.mediumia_campaign_state(text,boolean,timestamptz,timestamptz,int,int,timestamptz), public.mediumia_campaign_current(text), public.mediumia_campaign_count(uuid,text,text),
 public.mediumia_campaign_request_code(uuid,text,text,text,text,text,text), public.mediumia_campaign_claim(uuid,text,text,text,text,text), public.mediumia_campaign_ai_reserve(uuid),
 public.mediumia_campaign_ai_settle(uuid,bigint,int,int,text,boolean,boolean), public.mediumia_campaign_stats(uuid,boolean), public.mediumia_campaign_cleanup() from public, anon, authenticated;
grant execute on function public.mediumia_campaign_state(text,boolean,timestamptz,timestamptz,int,int,timestamptz), public.mediumia_campaign_current(text), public.mediumia_campaign_count(uuid,text,text),
 public.mediumia_campaign_request_code(uuid,text,text,text,text,text,text), public.mediumia_campaign_claim(uuid,text,text,text,text,text), public.mediumia_campaign_ai_reserve(uuid),
 public.mediumia_campaign_ai_settle(uuid,bigint,int,int,text,boolean,boolean), public.mediumia_campaign_stats(uuid,boolean), public.mediumia_campaign_cleanup() to service_role;

-- Première campagne, en BROUILLON : appliquer cette migration n’ouvre rien au public.
-- Du 1er au 7 janvier 2027 inclus, heure de Paris.
insert into public.mediumia_campaigns(slug,name,gift_title,gift_description,message,appearance,starts_at,ends_at,quota)
values('enveloppe-des-possibles','L’Enveloppe des Possibles','Un tirage ChronoSphère complet offert',
 'Trois cartes choisies par vos nombres, reliées à votre thème natal et au ciel du moment.',
 $msg$Une nouvelle année s’ouvre devant vous. Et si les possibilités étaient plus nombreuses que vous ne l’imaginiez ?

Pour accompagner vos premiers pas en 2027, Sébastien et moi vous invitons à découvrir ChronoSphère.

Un tirage vous est offert. Prenez le temps d’explorer ce qu’il pourrait éclairer dans votre cheminement.

Lumineuse année 2027.

Lumïa 💫$msg$,
 '{"palette":"nuit","particles":"douces","intro":"Une enveloppe vous attend.","openLabel":"Ouvrir l’enveloppe"}'::jsonb,
 '2027-01-01 00:00 Europe/Paris','2027-01-08 00:00 Europe/Paris',300)
on conflict(slug) do nothing;
