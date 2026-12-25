#!/bin/bash
# Banc d'essai de la fermeture automatique : PostgreSQL local jetable, aucune donnée réelle.
set -euo pipefail
cd "$(dirname "$0")/.."
unset PGHOST PGHOSTADDR PGPORT PGUSER PGDATABASE PGSERVICE PGSERVICEFILE PGOPTIONS PGPASSWORD
d=$(mktemp -d "${TMPDIR:-/tmp}/guard.XXXXXXXX")
initdb -D "$d/db" -U qa --no-locale -E UTF8 -A trust >/dev/null
pg_ctl -D "$d/db" -o "-k $d -c listen_addresses='' -c shared_buffers=12MB" -l "$d/log" -w start >/dev/null
trap 'pg_ctl -D "$d/db" -m fast -w stop >/dev/null; rm -rf "$d"' EXIT
db(){ psql -X -qAt -U qa -d postgres -h "$d" -v ON_ERROR_STOP=1 "$@"; }
export PGOPTIONS='-c client_min_messages=notice'
db <<'SQL' >/dev/null
set client_min_messages=warning;
create role anon;create role authenticated;create role service_role bypassrls;
create schema auth;
create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
create table booking_practitioners(owner_id uuid,slug text);
insert into booking_practitioners values(md5('owner')::uuid,'sebastien-seguin');
\i supabase/migrations/20260828060000_create_api_rate_limits.sql
\i supabase/migrations/20261217220000_lumia_collector_accounts.sql
\i supabase/migrations/20261217223000_lumia_access_by_email.sql
\i supabase/migrations/20261219213903_lumia_reliability.sql
\i supabase/migrations/20261219223851_lumia_oracle_purchases.sql
\i supabase/migrations/20261220080851_lumia_oracle_finance.sql
\i supabase/migrations/20261220190200_lumia_receipts.sql
\i supabase/migrations/20261221220000_oracle_stock_guard.sql
update lumia_oracle_mode set stock_limit=224;
SQL
db -c "select md5(string_agg(proname||prosrc,'' order by proname)) from pg_proc where proname in ('lumia_claim_oracle_stock','lumia_oracle_confirm','lumia_oracle_settle','lumia_oracle_refund','lumia_allocate_access')" > "$d/before"
db -f supabase/migrations/20261225120000_oracle_sales_guard.sql
db -c "select md5(prosrc) from pg_proc where proname='lumia_oracle_findings'" > "$d/findings"
db -f supabase/migrations/20261225150000_oracle_declined_retry.sql
db <<'SQL'
-- Outils du banc : chaque scénario part d'un état vierge et est annulé.
create schema t;
create function t.new(k text) returns uuid language sql as $$
 insert into public.lumia_oracle_orders(id,secret_hash,buyer_email,beneficiary_email,beneficiary_hash,environment,paypal_order_id,terms_version)
 values(md5(k)::uuid,repeat('b',64),k||'@example.invalid',k||'@example.invalid',md5(k)||md5(k),'sandbox','ORDER'||k,'qa') returning id $$;
create function t.claim(k text,ago interval) returns uuid language plpgsql as $$
declare i uuid:=t.new(k);begin
 assert public.lumia_claim_oracle_stock('sandbox',i,'ORDER'||k)='claimed';
 update public.lumia_oracle_orders set capture_started_at=now()-ago where id=i; return i;end $$;
create function t.pay(k text,ago interval default '0') returns text language sql as $$
 select public.lumia_oracle_settle(md5(k)::uuid,'ORDER'||k,'CAPTURE'||k,'{"address":{"postal_code":"75001"}}',2000,143,now()-ago) $$;
create function t.sold(k text,ago interval default '0') returns text language plpgsql as $$
begin perform t.claim(k,ago); return t.pay(k,ago);end $$;
create function t.notice(k text,kind text,tries int,ago interval,done boolean,ord text default null) returns void language sql as $$
 insert into public.lumia_oracle_receipts(environment,event_id,kind,resource_id,order_id,attempts,received_at,finished,next_at)
 values('sandbox',k,kind,case when kind like 'CHECKOUT%' then ord else 'RES'||k end,case when kind like '%COMPLETED' then ord end,tries,now()-ago,done,now()+interval '1 hour') $$;
create function t.stock() returns int language sql as 'select stock_limit from public.lumia_oracle_mode';
create function t.rules() returns text language sql as $$
 select coalesce(string_agg(distinct rule,',' order by rule),'') from public.lumia_oracle_incidents where cleared_at is null and resolved_at is null $$;
create function t.tick(m interval default '0') returns text language sql as 'select public.lumia_oracle_guard_tick(clock_timestamp()+m)';
create procedure t.run(name text,body text) language plpgsql as $$
begin
 begin execute 'do $x$ declare o uuid; n int; s text; owner uuid:=md5(''owner'')::uuid; begin '||body||' raise exception ''__ok''; end $x$';
 exception when others then
  if sqlerrm='__ok' then raise notice 'OK   %',name; else raise exception 'ECHEC % -> %',name,sqlerrm; end if;
 end;
end $$;
create function t.refused(q text) returns text language plpgsql as $$
begin execute q; return 'accepté'; exception when others then return sqlerrm; end $$;

\echo == Situations normales : les ventes restent ouvertes
call t.run('aucune commande','assert t.tick()=''ok'' and t.stock()=224 and t.rules()='''';');
call t.run('paiement engagé depuis 9 min','perform t.claim(''a'',''9 min''); assert t.tick()=''ok'' and t.rules()='''' and t.stock()=224;');
call t.run('paiement engagé depuis 10 à 29 min : alerte seule','perform t.claim(''a'',''11 min''); assert t.tick()=''ok'' and t.rules()=''payment_slow''; assert t.tick(''18 min'')=''ok'' and t.stock()=224;');
call t.run('paiement lent puis confirmé : alerte effacée','perform t.claim(''a'',''11 min''); perform t.tick(); assert t.pay(''a'')=''paid''; assert t.tick()=''ok'' and t.rules()='''' and t.stock()=224;');
call t.run('mise en attente PayPal pendant 3 jours','o:=t.claim(''a'',''3 days''); perform public.lumia_oracle_note_capture(o,''pending''); assert t.tick()=''ok'' and t.rules()=''payment_pending'' and t.stock()=224;');
call t.run('5 cartes refusées','for n in 1..5 loop o:=t.claim(''a''||n,''2 hours''); perform public.lumia_oracle_release_declined(o,''ORDERa''||n); end loop; assert t.tick()=''ok'' and t.rules()=''payment_declined'' and t.stock()=224; assert t.tick(''25 hours'')=''ok'' and t.rules()='''';');
call t.run('20 paniers abandonnés','for n in 1..20 loop o:=t.new(''a''||n); update public.lumia_oracle_orders set created_at=now()-interval ''5 hours'' where id=o; end loop; assert t.tick()=''ok'' and t.rules()='''';');
call t.run('client hors zone, validé mais non débité','perform t.new(''a''); perform t.notice(''e'',''CHECKOUT.ORDER.APPROVED'',8,''3 hours'',false,''ORDERa''); assert t.tick()=''ok'' and t.rules()=''approval_unpaid'' and t.stock()=224;');
call t.run('notification de rendez-vous en échec','perform t.notice(''e'',''PAYMENT.CAPTURE.COMPLETED'',8,''3 hours'',false,''ORDERRDV''); assert t.tick()=''ok'' and t.rules()=''notice_unlinked'' and t.stock()=224;');
call t.run('remboursement (rendez-vous ou Oracle) non enregistré','perform t.notice(''e'',''PAYMENT.CAPTURE.REFUNDED'',8,''3 hours'',false); assert t.tick()=''ok'' and t.rules()=''refund_unrecorded'' and t.stock()=224;');
call t.run('notification Oracle à la 4e tentative','perform t.claim(''a'',''8 min''); perform t.notice(''e'',''PAYMENT.CAPTURE.COMPLETED'',4,''8 min'',false,''ORDERa''); assert t.tick()=''ok'' and t.stock()=224;');
call t.run('vente complète avec notification','perform t.sold(''a'',''5 hours''); update public.lumia_oracle_guard set armed_at=now()-interval ''1 day''; perform t.notice(''e'',''PAYMENT.CAPTURE.COMPLETED'',1,''5 hours'',true,''ORDERa''); assert t.tick()=''ok'' and t.rules()='''';');
call t.run('notification en retard de 1 à 3 h : alerte seule','update public.lumia_oracle_guard set armed_at=now()-interval ''1 day''; perform t.sold(''a'',''61 min''); assert t.tick()=''ok'' and t.rules()=''notice_late'' and t.stock()=224;');
call t.run('commande remboursée en totalité','perform t.sold(''a'',''1 min''); update public.lumia_oracle_orders set captured_at=now()-interval ''1 min'',vat_bps=2000; assert public.lumia_oracle_refund(''CAPTUREa'',''REFUND0001'',3469,143,now())=''refunded''; assert t.tick(''10 hours'')=''ok'' and t.stock()=224;');
call t.run('ventes antérieures à l''installation','perform t.sold(''a'',''5 hours''); assert t.tick()=''ok'' and t.rules()='''';');

\echo == Situations anormales : les ventes ferment
call t.run('paiement bloqué 30 min','o:=t.claim(''a'',''30 min''); assert t.tick()=''closed'' and t.stock()=0 and t.rules()=''payment_blocked,payment_slow''; assert public.lumia_claim_oracle_stock(''sandbox'',null,null)=''closed'';');
call t.run('2 paiements bloqués 10 min','perform t.claim(''a'',''11 min''); perform t.claim(''b'',''11 min''); assert t.tick()=''closed'' and t.stock()=0;');
call t.run('1 bloqué 11 min et 1 normal 2 min : ouvert','perform t.claim(''a'',''11 min''); perform t.claim(''b'',''2 min''); assert t.tick()=''ok'' and t.stock()=224;');
call t.run('accès Lumïa manquant, sans délai','insert into public.lumia_collector_access(serial,issued_at,email_hash,suspended_at) values(9001,now(),md5(''a'')||md5(''a''),now()); perform t.claim(''a'',''1 min''); assert t.pay(''a'')=''paid_review''; assert t.tick()=''closed'' and t.rules()=''access_missing'' and t.stock()=0;');
call t.run('commande payée incomplète 10 min','perform t.sold(''a'',''1 min''); update public.lumia_oracle_orders set vat_bps=null; assert t.tick()=''ok''; assert t.tick(''10 min'')=''closed'' and t.rules()=''order_incomplete'';');
call t.run('notification Oracle : 5 échecs et 30 min','perform t.claim(''a'',''5 min''); perform t.notice(''e'',''PAYMENT.CAPTURE.COMPLETED'',5,''31 min'',false,''ORDERa''); assert t.tick()=''closed'' and t.rules()=''notice_failed'';');
call t.run('aucune notification 3 h après le paiement','update public.lumia_oracle_guard set armed_at=now()-interval ''1 day''; perform t.sold(''a'',''181 min''); assert t.tick()=''closed'' and t.rules()=''notice_late,notice_missing'';');

\echo == Commandes engagées, ventes fermées
call t.run('paiement déjà pris : rattaché, accès créé','perform t.claim(''a'',''31 min''); assert t.tick()=''closed''; assert t.pay(''a'')=''paid''; assert (select status=''paid'' and access_serial is not null and vat_bps=2000 and shipping is not null from public.lumia_oracle_orders); assert t.stock()=0;');
call t.run('client validé, pas débité : refusé puis accepté après réouverture','perform t.claim(''a'',''31 min''); o:=t.new(''b''); perform t.tick(); assert public.lumia_claim_oracle_stock(''sandbox'',o,''ORDERb'')=''closed''; assert (select capture_started_at is null from public.lumia_oracle_orders where id=o); perform t.pay(''a''); perform public.lumia_oracle_resolve_incident(id,owner,''Paiement vu dans PayPal'') from public.lumia_oracle_incidents where closes; assert public.lumia_oracle_reopen_sales(owner,''Contrôle terminé'')=224; assert public.lumia_claim_oracle_stock(''sandbox'',o,''ORDERb'')=''claimed'';');
call t.run('remboursement enregistré, accès suspendu','perform t.sold(''a'',''1 min''); perform t.claim(''b'',''31 min''); assert t.tick()=''closed''; assert public.lumia_oracle_refund(''CAPTUREa'',''REFUND0001'',3469,143,now())=''refunded''; assert (select suspended_at is not null from public.lumia_collector_access c join public.lumia_oracle_orders o on o.access_serial=c.serial where o.paypal_order_id=''ORDERa'');');
call t.run('la surveillance ne modifie aucune commande, accès ou remboursement','perform t.sold(''a'',''5 hours''); perform t.claim(''b'',''40 min''); select md5((select jsonb_agg(to_jsonb(x) order by id)::text from public.lumia_oracle_orders x)||(select jsonb_agg(to_jsonb(x) order by serial)::text from public.lumia_collector_access x)||(select count(*) from public.lumia_oracle_refunds)) into s; assert t.tick()=''closed''; assert s=(select md5((select jsonb_agg(to_jsonb(x) order by id)::text from public.lumia_oracle_orders x)||(select jsonb_agg(to_jsonb(x) order by serial)::text from public.lumia_collector_access x)||(select count(*) from public.lumia_oracle_refunds)));');

\echo == Carte refusée
call t.run('refus : commande et coffret libérés, appel rejouable','update public.lumia_oracle_mode set stock_limit=1; o:=t.claim(''a'',''1 min''); assert public.lumia_claim_oracle_stock(''sandbox'',null,null)=''closed''; assert public.lumia_oracle_release_declined(o,''ORDERa'')=1; assert public.lumia_oracle_release_declined(o,''ORDERa'')=1; assert public.lumia_claim_oracle_stock(''sandbox'',null,null)=''available'';');
call t.run('reprise : refusée sans demande du client, acceptée une seule fois','o:=t.claim(''a'',''1 min''); perform public.lumia_oracle_release_declined(o,''ORDERa''); assert public.lumia_claim_oracle_stock(''sandbox'',o,''ORDERa'')=''declined''; assert public.lumia_claim_oracle_stock(''sandbox'',o,''ORDERa'',2)=''declined''; assert public.lumia_claim_oracle_stock(''sandbox'',o,''ORDERa'',null)=''declined''; assert public.lumia_claim_oracle_stock(''sandbox'',o,''ORDERa'',1)=''claimed''; assert public.lumia_claim_oracle_stock(''sandbox'',o,''ORDERa'',1)=''review''; assert t.pay(''a'')=''paid''; assert t.tick()=''ok'' and t.rules()='''';');
call t.run('nouvelle commande du même client après un refus : acceptée','o:=t.claim(''a'',''1 min''); perform public.lumia_oracle_release_declined(o,''ORDERa''); o:=t.new(''b''); update public.lumia_oracle_orders set buyer_email=''a@example.invalid'',beneficiary_hash=md5(''a'')||md5(''a'') where id=o; assert public.lumia_claim_oracle_stock(''sandbox'',o,''ORDERb'')=''claimed''; assert t.pay(''b'')=''paid''; assert public.lumia_claim_oracle_stock(''sandbox'',md5(''a'')::uuid,''ORDERa'',1)=''duplicate'';');
call t.run('ventes fermées : reprise refusée avant tout débit','o:=t.claim(''a'',''1 min''); perform public.lumia_oracle_release_declined(o,''ORDERa''); update public.lumia_oracle_mode set stock_limit=0; assert public.lumia_claim_oracle_stock(''sandbox'',o,''ORDERa'',1)=''closed'';');
call t.run('commande payée ou inconnue : jamais libérée','o:=t.claim(''a'',''1 min''); perform t.pay(''a''); assert t.refused(''select public.lumia_oracle_release_declined(md5(''''a'''')::uuid,''''ORDERa'''')'')=''invalid_order''; assert t.refused(''select public.lumia_oracle_release_declined(md5(''''a'''')::uuid,''''AUTRE'''')'')=''invalid_order'';');
call t.run('second essai bloqué après un refus : les ventes ferment bien','o:=t.claim(''a'',''1 min''); perform public.lumia_oracle_note_capture(o,''pending''); update public.lumia_oracle_capture_states set noted_at=now()-interval ''2 hours''; perform public.lumia_oracle_release_declined(o,''ORDERa''); assert public.lumia_claim_oracle_stock(''sandbox'',o,''ORDERa'',1)=''claimed''; assert t.tick(''29 min'')=''ok''; assert t.tick(''31 min'')=''closed'' and t.stock()=0;');

\echo == Réouverture humaine uniquement
call t.run('cause disparue : reste fermé','perform t.claim(''a'',''31 min''); perform t.tick(); perform t.pay(''a''); assert t.tick()=''already_closed'' and t.stock()=0; assert (select cleared_at is not null and resolved_at is null from public.lumia_oracle_incidents where closes);');
call t.run('réouverture refusée tant qu''une cause est ouverte','perform t.claim(''a'',''31 min''); perform t.tick(); assert t.refused(''select public.lumia_oracle_reopen_sales(md5(''''owner'''')::uuid,''''Je rouvre quand même'''')'')=''incidents_open'';');
call t.run('contournement direct du stock refusé','perform t.claim(''a'',''31 min''); perform t.tick(); assert t.refused(''update public.lumia_oracle_mode set stock_limit=224'')=''sales_closed_by_guard''; assert t.stock()=0;');
call t.run('autre compte refusé','perform t.claim(''a'',''31 min''); perform t.tick(); select id into n from public.lumia_oracle_incidents where closes; assert t.refused(format(''select public.lumia_oracle_resolve_incident(%s,md5(''''intrus'''')::uuid,''''Je valide tout'''')'',n))=''forbidden''; assert t.refused(''select public.lumia_oracle_reopen_sales(null,''''Je valide tout'''')'')=''forbidden'';');
call t.run('note obligatoire','perform t.claim(''a'',''31 min''); perform t.tick(); select id into n from public.lumia_oracle_incidents where closes; assert t.refused(format(''select public.lumia_oracle_resolve_incident(%s,md5(''''owner'''')::uuid,''''ok'''')'',n))=''note_required'';');
call t.run('vérifié puis rouvert : même cause ne referme pas, nouvelle cause referme','perform t.claim(''a'',''31 min''); perform t.tick(); perform public.lumia_oracle_resolve_incident(id,owner,''Client non débité, vu'') from public.lumia_oracle_incidents where closes; assert t.tick()=''ok'' and t.stock()=0; assert public.lumia_oracle_reopen_sales(owner,''Contrôle terminé'')=224; assert t.tick(''5 hours'')=''ok'' and t.stock()=224; perform t.claim(''c'',''31 min''); assert t.tick()=''closed'' and t.stock()=0;');
call t.run('nouvelle panne pendant la réouverture : refusée','perform t.claim(''a'',''31 min''); perform t.tick(); perform public.lumia_oracle_resolve_incident(id,owner,''Client non débité, vu'') from public.lumia_oracle_incidents where closes; o:=t.new(''z''); update public.lumia_oracle_orders set capture_started_at=now()-interval ''1 hour'' where id=o; assert t.refused(''select public.lumia_oracle_reopen_sales(md5(''''owner'''')::uuid,''''Je rouvre maintenant'''')'')=''incidents_open'';');
call t.run('fermeture manuelle respectée','update public.lumia_oracle_mode set stock_limit=0; assert t.tick()=''ok'' and t.stock()=0; assert t.refused(''select public.lumia_oracle_reopen_sales(md5(''''owner'''')::uuid,''''Je rouvre maintenant'''')'')=''not_closed_by_guard''; update public.lumia_oracle_mode set stock_limit=100; assert (select count(*)=2 from public.lumia_oracle_sales_log where action=''stock_changed'');');
call t.run('plafond personnalisé restauré à l''identique','update public.lumia_oracle_mode set stock_limit=57; perform t.claim(''a'',''31 min''); perform t.tick(); perform public.lumia_oracle_resolve_incident(id,owner,''Client non débité, vu'') from public.lumia_oracle_incidents where closes; assert public.lumia_oracle_reopen_sales(owner,''Contrôle terminé'')=57;');
call t.run('historique : cause, stock, auteur, note','perform t.claim(''a'',''31 min''); perform t.tick(); perform t.tick(); perform public.lumia_oracle_resolve_incident(id,owner,''Client non débité, vu'') from public.lumia_oracle_incidents where closes; perform public.lumia_oracle_reopen_sales(owner,''Contrôle terminé''); assert (select array_agg(action order by id)=array[''closed_auto'',''reopened''] from public.lumia_oracle_sales_log); assert (select stock_from=224 and stock_to=0 and cardinality(incidents)=1 from public.lumia_oracle_sales_log where action=''closed_auto''); assert (select actor=owner and note=''Contrôle terminé'' from public.lumia_oracle_sales_log where action=''reopened''); assert (public.lumia_oracle_guard_status()->''history''->1->''causes'')::text=''["payment_blocked"]'';');
call t.run('résumé sans donnée client','perform t.sold(''client'',''1 min''); perform t.claim(''b'',''31 min''); perform t.tick(); s:=public.lumia_oracle_guard_status()::text; assert s not like ''%@%'' and s not like ''%75001%'' and s not like ''%CAPTURE%'' and s like ''%"closedAuto": true%'';');
call t.run('surveillance arrêtée : signalée','perform t.tick(''-11 min''); assert (public.lumia_oracle_guard_status()->>''stale'')::boolean; perform t.tick(); assert not (public.lumia_oracle_guard_status()->>''stale'')::boolean;');

\echo == Droits
do $$declare r text; bad text;begin
 foreach r in array array['anon','authenticated','service_role'] loop
  select string_agg(t,',') into bad from unnest(array['lumia_oracle_guard','lumia_oracle_incidents','lumia_oracle_sales_log','lumia_oracle_capture_states']) t where has_table_privilege(r,'public.'||t,'select,insert,update,delete');
  assert bad is null,r||' '||bad;
 end loop;
 assert not exists(select from pg_proc p,unnest(array['anon','authenticated']) who where p.proname ~ '^lumia_oracle_(findings|guard|stock_lock|resolve|reopen|note|release)' and has_function_privilege(who,p.oid,'execute'));
 assert not has_function_privilege('anon','public.lumia_claim_oracle_stock(text,uuid,text,integer)','execute') and not has_function_privilege('authenticated','public.lumia_claim_oracle_stock(text,uuid,text,integer)','execute');
 assert not has_function_privilege('service_role','public.lumia_oracle_guard_tick(timestamptz)','execute');
 raise notice 'OK   aucun accès public, robot non déclenchable depuis le site';
end $$;
SQL
echo "== Concurrence : une vente et une fermeture au même instant"
db -c "select t.claim('stuck','31 min'),t.new('rush')" >/dev/null
PGAPPNAME=sale db -c "begin;select lumia_claim_oracle_stock('sandbox',md5('rush')::uuid,'ORDERrush');select pg_sleep(1);commit" > "$d/sale" & a=$!
for i in {1..40}; do [[ $(db -c "select count(*) from pg_stat_activity where application_name='sale' and wait_event='PgSleep'") == 1 ]] && break; sleep .03; done
db -c "select lumia_oracle_guard_tick()" > "$d/tick"; wait "$a"
{ grep -qx claimed "$d/sale" && grep -qx closed "$d/tick"; } || { echo "ECHEC   la vente commencée aboutit, la fermeture attend puis s'applique"; exit 1; }
echo "OK   la vente commencée aboutit, la fermeture attend puis s'applique"
{ db -c "select t.pay('rush')" | grep -qx paid; } || { echo "ECHEC   cette vente est encaissée et reçoit son accès, ventes fermées"; exit 1; }
echo "OK   cette vente est encaissée et reçoit son accès, ventes fermées"
echo "== Retour arrière"
db -c "select md5(jsonb_agg(to_jsonb(x) order by id)::text) from lumia_oracle_orders x" > "$d/o1"
db -f docs/lumia-test/annuler-carte-refusee.sql >/dev/null
{ db -c "select md5(prosrc) from pg_proc where proname='lumia_oracle_findings'" | cmp -s - "$d/findings"; } || { echo "ECHEC   surveillance d'origine"; exit 1; }
echo "OK   correction de la carte refusée retirée, surveillance d'origine rétablie"
db -f docs/lumia-test/retirer-surveillance.sql >/dev/null
{ db -c "select md5(jsonb_agg(to_jsonb(x) order by id)::text) from lumia_oracle_orders x" | cmp -s - "$d/o1"; } || { echo "ECHEC   commandes identiques"; exit 1; }
echo "OK   commandes identiques"
{ db -c "select md5(string_agg(proname||prosrc,'' order by proname)) from pg_proc where proname in ('lumia_claim_oracle_stock','lumia_oracle_confirm','lumia_oracle_settle','lumia_oracle_refund','lumia_allocate_access')" | cmp -s - "$d/before"; } || { echo "ECHEC   fonctions de vente, d'accès et de remboursement d'origine"; exit 1; }
echo "OK   fonctions de vente, d'accès et de remboursement d'origine"
{ [[ $(db -c "select stock_limit from lumia_oracle_mode") == 0 ]]; } || { echo "ECHEC   ventes toujours fermées après le retrait"; exit 1; }
echo "OK   ventes toujours fermées après le retrait"
{ [[ $(db -c "select jsonb_array_length(sales_log) from lumia_oracle_guard_archive") -ge 1 ]]; } || { echo "ECHEC   historique archivé"; exit 1; }
echo "OK   historique archivé"
{ db -c "update lumia_oracle_mode set stock_limit=224;select lumia_claim_oracle_stock('sandbox',null,null)" | grep -qx available; } || { echo "ECHEC   réouverture manuelle possible"; exit 1; }
echo "OK   réouverture manuelle possible"
# Chaque ligne OK ci-dessus est obligatoire.
{ db -f supabase/migrations/20261225120000_oracle_sales_guard.sql && db -f docs/lumia-test/retirer-surveillance.sql >/dev/null 2>&1 && [[ $(db -c "select count(*) from lumia_oracle_guard_archive") == 2 ]]; } || { echo "ECHEC   réinstallation puis second retrait possibles"; exit 1; }
echo "OK   réinstallation puis second retrait possibles"
echo "TOUT EST VERT"
