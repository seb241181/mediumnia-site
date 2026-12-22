#!/bin/bash
set -euo pipefail
cd "$(dirname "$0")/.."
unset PGHOST PGHOSTADDR PGPORT PGUSER PGDATABASE PGSERVICE PGSERVICEFILE PGOPTIONS PGPASSWORD
d=$(mktemp -d "${TMPDIR:-/tmp}/lumia.XXXXXXXX")
# Socket privé court même quand TMPDIR macOS est long.
sock=$(mktemp -d /tmp/lumia-socket.XXXXXXXX)
initdb -D "$d/db" -U qa --no-locale -E UTF8 -A trust >/dev/null
pg_ctl -D "$d/db" -o "-k $sock -c listen_addresses='' -c shared_buffers=12MB" -l "$d/log" -w start >/dev/null
trap 'pg_ctl -D "$d/db" -m fast -w stop >/dev/null; echo "PostgreSQL TEST arrêté"' EXIT
db(){ psql -X -qAt -U qa -d postgres -h "$sock" -v ON_ERROR_STOP=1 "$@"; }
db <<'SQL'
create role anon;create role authenticated;create role service_role bypassrls;
create schema auth;
create table auth.users(id uuid primary key,email text,email_confirmed_at timestamptz);
insert into auth.users values(md5('alice')::uuid,'a@example.invalid',now()),(md5('bob')::uuid,'b@example.invalid',now());
create table booking_practitioners(owner_id uuid,slug text);
insert into booking_practitioners values(md5('owner')::uuid,'sebastien-seguin');
\i supabase/migrations/20260828060000_create_api_rate_limits.sql
\i supabase/migrations/20261217220000_lumia_collector_accounts.sql
\i supabase/migrations/20261217223000_lumia_access_by_email.sql
\i supabase/migrations/20261219213903_lumia_reliability.sql
\i supabase/migrations/20261219223851_lumia_oracle_purchases.sql
update public.lumia_collector_access set issued_at=now();
insert into public.lumia_oracle_orders(id,secret_hash,buyer_email,beneficiary_email,beneficiary_hash,environment,paypal_order_id,terms_version)
values(md5('order1')::uuid,repeat('b',64),'payer@example.invalid','a@example.invalid',repeat('a',64),'sandbox','ORDER-ONE','test'),
(md5('order2')::uuid,repeat('b',64),'payer@example.invalid','a@example.invalid',repeat('a',64),'sandbox','ORDER-TWO','test'),
(md5('order3')::uuid,repeat('b',64),'b@example.invalid','b@example.invalid',repeat('c',64),'sandbox','ORDER-THREE','test');
do $$begin
 assert not has_table_privilege('authenticated','public.lumia_oracle_orders','select');
 assert not has_function_privilege('authenticated','public.lumia_oracle_confirm(uuid,text,text,jsonb)','execute');
 assert not has_function_privilege('service_role','public.lumia_allocate_access(text,text,text,uuid)','execute');
 assert (select count(*)=500 from lumia_collector_access where issued_at is not null);
 assert (select count(*)=0 from lumia_access_notifications);
end $$;
SQL
PGAPPNAME=oracleA db -c "set role service_role;begin;select lumia_oracle_confirm(md5('order1')::uuid,'ORDER-ONE','CAPTURE-ONE','{}');select pg_sleep(2);commit" > "$d/a" &
a=$!
for i in {1..30}; do
 if [[ $(db -c "select count(*) from pg_stat_activity where application_name='oracleA' and wait_event='PgSleep'") == 1 ]]; then break; fi
 sleep .04
done
PGAPPNAME=oracleB db -c "set role service_role;select lumia_oracle_confirm(md5('order1')::uuid,'ORDER-ONE','CAPTURE-ONE','{}')" > "$d/b" &
b=$!
sleep .3
db -c "select a.pid,b.pid,b.wait_event_type from pg_stat_activity a,pg_stat_activity b where a.application_name='oracleA' and b.application_name='oracleB' and a.pid=any(pg_blocking_pids(b.pid))"|grep Lock
wait "$a";wait "$b"
grep -x paid "$d/a";grep -x paid "$d/b"
db <<'SQL'
set role service_role;
do $$
declare owner uuid:=md5('owner')::uuid; alice uuid:=md5('alice')::uuid; bob uuid:=md5('bob')::uuid;
begin
 assert (select count(*)=501 from lumia_collector_access);
 assert (select count(*)=1 from lumia_access_notifications);
 assert (select source='gift_purchase' from lumia_collector_access where serial=501);
 assert (select count(*)=1 from lumia_match_email(repeat('a',64),alice));
 assert lumia_oracle_confirm(md5('order2')::uuid,'ORDER-TWO','CAPTURE-TWO','{}')='paid';
 assert (select count(*)=501 from lumia_collector_access);
 assert (select count(*)=1 from lumia_access_notifications);
 begin
  perform lumia_oracle_confirm(md5('order3')::uuid,'ORDER-THREE','CAPTURE-ONE','{}');
  raise exception 'duplicate_capture_accepted';
 exception when unique_violation then null;end;
 assert (select paypal_capture_id is null from lumia_oracle_orders where id=md5('order3')::uuid);
 assert lumia_oracle_confirm(md5('order3')::uuid,'ORDER-THREE','CAPTURE-THREE','{}')='paid';
 assert (select source='purchase' from lumia_collector_access where serial=502);
 assert (select count(*)=1 from lumia_match_email(repeat('c',64),bob));
 assert lumia_manage_with_source(owner,'old@example.invalid',repeat('d',64),'grant','legacy')='reserved';
 assert lumia_manage_with_source(owner,'gift@example.invalid',repeat('e',64),'grant','gift')='reserved';
 assert (select source='legacy' from lumia_collector_access where serial=503);
 assert (select source='gift' from lumia_collector_access where serial=504);
 assert lumia_manage_with_source(owner,'gift@example.invalid',repeat('e',64),'grant','gift')='reserved';
 assert (select count(*)=4 from lumia_access_notifications);
 assert lumia_manage_with_source(owner,'gift@example.invalid',repeat('e',64),'suspend','gift')='suspended';
 assert lumia_manage_with_source(owner,'gift@example.invalid',repeat('e',64),'restore','gift')='reserved';
 begin
  perform lumia_manage_with_source(alice,'fake@example.invalid',repeat('f',64),'grant','gift');
  raise exception 'unauthorized';
 exception when raise_exception then assert sqlerrm='forbidden';end;
 raise notice 'Extension registre, achats, cadeau, ancien, idempotence, droits et notifications PASS';
end $$;
SQL
db <<'SQL'
\i supabase/migrations/20261220080851_lumia_oracle_finance.sql
\i supabase/migrations/20261220190200_lumia_receipts.sql
do $$ declare t timestamptz:=now();begin
 assert not has_function_privilege('authenticated','public.lumia_oracle_refund(text,text,integer,integer,timestamptz)','execute');
 assert not has_table_privilege('anon','lumia_oracle_refunds','select');
 perform lumia_oracle_settle(id,paypal_order_id,paypal_capture_id,shipping,2000,143,t) from lumia_oracle_orders;
 assert (select count(*)=3 from lumia_oracle_orders where vat_bps=2000 and dispatch_notice_at is not null);
 assert lumia_oracle_settle(md5('order1')::uuid,'ORDER-ONE','CAPTURE-ONE','{}',0,1,t)='paid';
 assert (select vat_bps=2000 and paypal_fee_cents=143 from lumia_oracle_orders where id=md5('order1')::uuid);
 assert lumia_oracle_refund('CAPTURE-ONE','REFUND01',1100,0,t)='partial';
 assert lumia_oracle_refund('CAPTURE-ONE','REFUND01',1100,0,t)='replay';
 begin
  perform lumia_oracle_refund('CAPTURE-ONE','REFUND02',2370,0,t);
  raise exception 'excess accepted';
 exception when raise_exception then assert sqlerrm='refund_exceeds_sale';end;
 assert lumia_oracle_refund('CAPTURE-ONE','REFUND02',2369,0,t)='refunded';
 assert (select sum(net_cents)=2891 from lumia_oracle_refunds);
 assert (select suspended_at is null from lumia_collector_access where serial=501);
 assert lumia_oracle_refund('CAPTURE-TWO','REFUND03',3469,null,t)='refunded';
 assert (select suspended_at is not null from lumia_collector_access where serial=501);
 assert (select count(*)=0 from lumia_match_email(repeat('a',64),md5('alice')::uuid));
 perform lumia_manage_with_source(md5('owner')::uuid,'b@example.invalid',repeat('c',64),'grant','legacy');
 assert lumia_oracle_refund('CAPTURE-THREE','REFUND04',3469,143,t)='refunded';
 assert (select suspended_at is null from lumia_collector_access where serial=502);
 raise notice 'Tax snapshot, partial/full refunds, replay, independent access, RLS PASS';
end $$;
SQL
db <<'SQL'
\i supabase/migrations/20261220190100_lumia_legacy_import.sql
do $$
declare a uuid:=md5('owner')::uuid; b uuid:=md5('lot')::uuid; h text:=repeat('d',64);
 r jsonb:=jsonb_build_object('email','old@example.invalid','origin','etsy','ref','E1','h',h,'d','2025-01-01');
 rows jsonb:=jsonb_build_array(r,r||'{"ref":"E2"}',r||jsonb_build_object('ref','E5','email','extra@example.invalid','h',repeat('1',64))); res jsonb;
 notification_count int:=(select count(*) from lumia_access_notifications);
begin
 assert not has_function_privilege('authenticated','public.lumia_import_legacy(uuid,uuid,text,jsonb)','execute');
 begin
 perform lumia_import_legacy(md5('alice')::uuid,b,h,rows); raise exception 'wrong owner allowed';
 exception when others then assert sqlerrm='forbidden';end;
 res:=lumia_import_legacy(a,b,h,rows);
 assert res='{"created":1,"linked":3}'::jsonb;
 assert lumia_import_legacy(a,b,h,rows)=res;
 assert lumia_import_legacy(a,md5('lot2')::uuid,h,rows)='{"created":0,"linked":0}'::jsonb;
 assert (select count(*)=notification_count from lumia_access_notifications);
 assert (select count(*)=2 from auth.users);
 assert (select count(*)=1 from lumia_collector_access where email_hash=h);
 begin
 perform lumia_import_legacy(a,md5('lot3')::uuid,h,jsonb_build_array(
 r||jsonb_build_object('ref','E3','email','new@example.invalid','h',repeat('f',64)),
 r||jsonb_build_object('ref','E4','email','a@example.invalid','h',repeat('a',64))));
 raise exception 'suspended accepted';
 exception when others then assert sqlerrm='rights_review';end;
 assert not exists(select from lumia_legacy_refs where reference='E3');
 assert not exists(select from lumia_collector_access where email_hash=repeat('f',64));
 insert into auth.users values(md5('old')::uuid,'old@example.invalid',now());
 assert (select count(*)=1 from lumia_match_email(h,md5('old')::uuid));
 raise notice 'Import, rollback, claim, replay, suspension PASS';
end $$;
SQL
db <<'SQL'
do $$ begin
 assert not has_table_privilege('authenticated','public.lumia_oracle_receipts','select');
 assert not has_function_privilege('service_role','public.lumia_oracle_confirm(uuid,text,text,jsonb)','execute');
 assert not has_table_privilege('service_role','public.lumia_oracle_mode','update');
 begin
   update lumia_oracle_mode set environment='live';
   perform lumia_oracle_settle(id,paypal_order_id,paypal_capture_id,shipping,2000,143,now()) from lumia_oracle_orders;
   raise exception 'cross_environment';
 exception when others then assert sqlerrm='invalid_settlement'; end;
end $$;
set role service_role;
insert into lumia_oracle_receipts(environment,event_id,kind,resource_id)
 select 'sandbox','QA-EVENT','PAYMENT.CAPTURE.COMPLETED','CAPTURE01' from generate_series(1,2) on conflict do nothing;
SQL
db -c "select count(*) from lumia_oracle_receipts" |grep -x 1
PGAPPNAME=claimA db -c "begin; update lumia_oracle_receipts set attempts=1 where attempts=0 returning event_id; select pg_sleep(1);commit" > "$d/claim" &
a=$!
for i in {1..30}; do
 if [[ $(db -c "select count(*) from pg_stat_activity where application_name='claimA' and wait_event='PgSleep'") == 1 ]]; then break; fi
 sleep .03
done
PGAPPNAME=claimB db -c "update lumia_oracle_receipts set attempts=1 where attempts=0 returning event_id" > "$d/second" &
b=$!
sleep .2
db -c "select a.pid,b.pid,b.wait_event_type from pg_stat_activity a,pg_stat_activity b where a.application_name='claimA' and b.application_name='claimB' and a.pid=any(pg_blocking_pids(b.pid))"|grep Lock
wait "$a";wait "$b"
grep -x QA-EVENT "$d/claim"
test ! -s "$d/second"
pg_ctl -D "$d/db" -m fast -w restart -l "$d/log" >/dev/null
db -c "select event_id from lumia_oracle_receipts where attempts=1 and not finished" |grep QA-EVENT
# Scheduler dry run with local stand-ins only. No extension and no HTTP.
db <<'SQL'
create schema cron;create schema vault;create schema net;
create table cron.job(jobname text unique, cmd text);
create table vault.decrypted_secrets(name text,decrypted_secret text);
insert into vault.decrypted_secrets values('lumia_worker_token',repeat('x',32)),('lumia_worker_origin','https://mediumia-lumia-test-qa.vercel.app');
create function cron.schedule(text,text,text) returns void language sql as 'insert into cron.job values($1,$3)';
create function net.http_post(url text, headers jsonb, body jsonb, timeout_milliseconds int) returns int language plpgsql as $$
begin
 assert url='https://mediumia-lumia-test-qa.vercel.app/api/rdv-config?oraclePurchaseAction=recover';
 assert headers->>'Authorization'='Bearer '||repeat('x',32);
 return 1;
end $$;
\i docs/lumia-test/installer-reprise.sql
do $$declare hits int; job text:=(select cmd from cron.job);begin
 assert strpos(job,repeat('x',32))=0;
 execute job into hits; assert hits=1;
 update lumia_oracle_receipts set finished=true;
 execute job into hits; assert hits is null;
 raise notice 'Scheduler dry run PASS';
end $$;
SQL
db <<'SQL'
\i supabase/migrations/20261221220000_oracle_stock_guard.sql
do $$begin
 assert not has_function_privilege('authenticated','public.lumia_claim_oracle_stock(text,uuid,text)','execute');
 assert not has_function_privilege('anon','public.lumia_claim_oracle_stock(text,uuid,text)','execute');
 assert lumia_claim_oracle_stock('sandbox',null,null)='closed';
end $$;
insert into lumia_oracle_orders(id,secret_hash,buyer_email,beneficiary_email,beneficiary_hash,environment,paypal_order_id,terms_version)
select md5(k)::uuid,repeat('e',64),k||'@example.invalid',k||'@example.invalid',md5(k)||md5(k),'sandbox','ORDER'||k,'qa' from unnest(array['qa1','qa2']) k;
update lumia_oracle_mode set stock_limit=(select count(*)+1 from lumia_oracle_orders where paypal_capture_id is not null or capture_started_at is not null);
SQL
PGAPPNAME=stockA db -c "set role service_role; begin; select lumia_claim_oracle_stock('sandbox',md5('qa1')::uuid,'ORDERqa1'); select pg_sleep(2); commit" > "$d/stockA" &
a=$!
for i in {1..40}; do
 if [[ $(db -c "select count(*) from pg_stat_activity where application_name='stockA' and wait_event='PgSleep'") == 1 ]]; then break; fi
 sleep .03
done
PGAPPNAME=stockB db -c "set role service_role; select lumia_claim_oracle_stock('sandbox',md5('qa2')::uuid,'ORDERqa2')" > "$d/stockB" &
b=$!
sleep .2
db -c "select a.pid,b.pid,b.wait_event_type from pg_stat_activity a,pg_stat_activity b where a.application_name='stockA' and b.application_name='stockB' and a.pid=any(pg_blocking_pids(b.pid))"|grep Lock
wait "$a";wait "$b"
grep -x claimed "$d/stockA";grep -x closed "$d/stockB"
db <<'SQL'
do $$declare old_count int;begin
 assert lumia_claim_oracle_stock('sandbox',md5('qa1')::uuid,'ORDERqa1')='review';
 assert lumia_claim_oracle_stock('live',null,null)='closed';
 update lumia_oracle_mode set stock_limit=stock_limit+1;
 update lumia_oracle_orders set buyer_email='qa1@example.invalid',beneficiary_email='qa1@example.invalid',beneficiary_hash=md5('qa1')||md5('qa1') where paypal_order_id='ORDERqa2';
 assert lumia_claim_oracle_stock('sandbox',md5('qa2')::uuid,'ORDERqa2')='duplicate';
 select count(*) into old_count from lumia_access_notifications;
 assert lumia_oracle_settle(md5('qa1')::uuid,'ORDERqa1','CAPTUREQA1','{"name":"Fictif","address":{"postal_code":"75001"}}',2000,143,now())='paid';
 assert lumia_oracle_settle(md5('qa1')::uuid,'ORDERqa1','CAPTUREQA1','{}',2000,143,now())='paid';
 assert lumia_claim_oracle_stock('sandbox',md5('qa2')::uuid,'ORDERqa2')='duplicate';
 assert (select shipping->'address'->>'postal_code'='75001' and dispatch_notice_at is not null from lumia_oracle_orders where paypal_order_id='ORDERqa1');
 assert (select count(*)=old_count+1 from lumia_access_notifications);
 assert (select owner_id is null from lumia_collector_access where email_hash=md5('qa1')||md5('qa1'));
 insert into auth.users values(md5('qa1')::uuid,'qa1@example.invalid',now());
 assert (select count(*)=1 from lumia_match_email(md5('qa1')||md5('qa1'),md5('qa1')::uuid));
 assert (select count(*)=1 from lumia_match_email(md5('qa1')||md5('qa1'),md5('qa1')::uuid));
 raise notice 'Stock, replay, delivery and post-purchase signup PASS';
end $$;
SQL
