#!/bin/bash
# Base PostgreSQL jetable et locale : transfert d'un accès Lumïa.
set -euo pipefail
cd "$(dirname "$0")/.."
unset PGHOST PGHOSTADDR PGPORT PGUSER PGDATABASE PGSERVICE PGSERVICEFILE PGOPTIONS PGPASSWORD
d=$(mktemp -d "${TMPDIR:-/tmp}/lumia.XXXXXXXX")
sock=$(mktemp -d /tmp/lumia-socket.XXXXXXXX)
initdb -D "$d/db" -U qa --no-locale -E UTF8 -A trust >/dev/null
pg_ctl -D "$d/db" -o "-k $sock -c listen_addresses='' -c shared_buffers=12MB" -l "$d/log" -w start >/dev/null
trap 'pg_ctl -D "$d/db" -m fast -w stop >/dev/null; echo "PostgreSQL TEST arrêté"' EXIT
db(){ psql -X -qAt -U qa -d postgres -h "$sock" -v ON_ERROR_STOP=1 "$@"; }
db <<'SQL'
create role anon;create role authenticated;create role service_role bypassrls;
create schema auth;
create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
insert into auth.users select md5(n)::uuid,n||'@example.invalid',now() from unnest(array['achat','recoit','utilise','ouvert','deja','double','tiers']) n;
create table booking_practitioners(owner_id uuid,slug text);
insert into booking_practitioners values(md5('owner')::uuid,'sebastien-seguin');
\i supabase/migrations/20260828060000_create_api_rate_limits.sql
\i supabase/migrations/20261217220000_lumia_collector_accounts.sql
\i supabase/migrations/20261217223000_lumia_access_by_email.sql
\i supabase/migrations/20261219213903_lumia_reliability.sql
\i supabase/migrations/20261219223851_lumia_oracle_purchases.sql
\i supabase/migrations/20261220080851_lumia_oracle_finance.sql
\i supabase/migrations/20261220190100_lumia_legacy_import.sql
\i supabase/migrations/20261220190200_lumia_receipts.sql
\i supabase/migrations/20261228210000_lumia_access_transfer.sql
create function h(t text) returns text language sql as $$select encode(sha256(convert_to(t,'UTF8')),'hex')$$;
create function m(t text) returns text language sql as $$select t||'@example.invalid'$$;
create function own(f text,t text,s integer default null) returns text language sql as $$select lumia_transfer_access('owner',md5('owner')::uuid,h(f),m(t),h(t),s)->>'state'$$;
create function buy(u text,t text,s integer default null) returns text language sql as $$select lumia_transfer_access('buyer',md5(u)::uuid,null,m(t),h(t),s)->>'state'$$;
select lumia_manage_with_source(md5('owner')::uuid,m(n),h(n),'grant','legacy') from unnest(array['achat','utilise','ouvert','deja','double','coupe']) n;
insert into lumia_legacy_batches values(md5('b')::uuid,md5('owner')::uuid,repeat('a',64),now(),null);
insert into lumia_legacy_refs values('paypal','R1','2026-12-13',h('achat'),1,md5('b')::uuid),('paypal','R2','2026-07-04',h('double'),5,md5('b')::uuid),('etsy','R3','2026-07-04',h('double'),5,md5('b')::uuid);
select count(*) from lumia_match_email(h('utilise'),md5('utilise')::uuid);
select count(*) from lumia_match_email(h('ouvert'),md5('ouvert')::uuid);
select count(*) from lumia_match_email(h('deja'),md5('deja')::uuid);
insert into lumia_collector_turns(user_id,conversation_id,cards,message,answer) values(md5('utilise')::uuid,md5('c')::uuid,'{1}','privé','privé');
do $$
declare avant integer; r jsonb;
begin
 assert not has_function_privilege('authenticated','lumia_transfer_access(text,uuid,text,text,text,integer)','execute');
 assert not has_function_privilege('anon','lumia_transfer_access(text,uuid,text,text,text,integer)','execute');
 assert not has_table_privilege('authenticated','lumia_access_transfers','select');
 assert not has_table_privilege('service_role','lumia_access_transfers','insert');
 select count(*) into avant from lumia_collector_access where issued_at is not null;
 -- Vérifier n'écrit rien.
 r:=lumia_transfer_access('owner',md5('owner')::uuid,h('achat'),m('recoit'),h('recoit'));
 assert r->>'state'='ready' and (r->>'serial')::int=1 and r->>'purchased'='2026-12-13' and (r->>'account')::bool and not (r->>'activated')::bool, r::text;
 assert (select email_hash=h('achat') from lumia_collector_access where serial=1) and (select count(*)=0 from lumia_access_transfers);
 -- Refus, tous sans écriture.
 assert own('inconnu','recoit')='not_found'; assert own('utilise','recoit',2)='used'; assert own('double','recoit',5)='several';
 assert own('achat','deja',1)='already'; assert own('achat','recoit',2)='changed';
 assert buy('utilise','recoit',2)='used'; assert buy('tiers','recoit',1)='not_found';
 begin perform lumia_transfer_access('owner',md5('tiers')::uuid,h('achat'),m('recoit'),h('recoit'),1); raise exception 'usurpation';
 exception when raise_exception then assert sqlerrm='forbidden'; end;
 assert (select count(*)=0 from lumia_access_transfers);
 -- Transfert, puis reprise après coupure : une seule écriture.
 assert own('achat','recoit',1)='done'; assert own('achat','recoit',1)='done';
 assert (select count(*)=1 from lumia_access_transfers) and (select count(*)=1 from lumia_access_log where operation='transfer');
 assert (select count(*)=0 from lumia_match_email(h('achat'),md5('achat')::uuid)), 'acheteur';
 assert (select count(*)=1 from lumia_match_email(h('recoit'),md5('recoit')::uuid)), 'reçoit';
 assert (select recipient=m('recoit') from lumia_access_notifications where serial=1);
 assert buy('recoit','tiers',1)='review';
 -- L'acheteur a ouvert Lumïa sans l'utiliser : il peut l'offrir lui-même, une fois.
 assert buy('ouvert','ouvert',3)='same';
 assert buy('ouvert','nouveau',3)='done'; assert buy('ouvert','nouveau',3)='done';
 assert (select owner_id is null and claimed_at is null and email_hash=h('nouveau') from lumia_collector_access where serial=3);
 assert (select count(*)=0 from lumia_match_email(h('ouvert'),md5('ouvert')::uuid));
 perform lumia_manage_with_source(md5('owner')::uuid,m('coupe'),h('coupe'),'suspend','legacy');
 assert own('coupe','tiers',6)='suspended';
 assert (select count(*)=avant from lumia_collector_access where issued_at is not null), 'aucun accès créé';
 assert (select user_id=md5('utilise')::uuid from lumia_collector_turns), 'conversation intacte';
 raise notice 'Transfert, refus, reprise, droits et confidentialité PASS';
end $$;
SQL
# Deux transferts du même accès en même temps : un seul gagne.
db -c "begin;select own('double2','x');select lumia_manage_with_source(md5('owner')::uuid,m('course'),h('course'),'grant','legacy');commit" >/dev/null
n=$(db -c "select serial from lumia_collector_access where email_hash=h('course')")
db -c "begin;select own('course','a1',$n);select pg_sleep(1);commit" >"$d/a" & a=$!
sleep .3; db -c "select own('course','a2',$n)" >"$d/b"; wait "$a"
grep -qx done "$d/a"; grep -qx not_found "$d/b"; [[ $(db -c "select count(*) from lumia_access_transfers where serial=$n") == 1 ]]
echo "Concurrence PASS"
