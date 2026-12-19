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
create function qa_start(k text, cap int default 10000) returns text language sql as $$
 select lumia_begin(md5('alice')::uuid,md5(k)::uuid,md5(k)::uuid,'qa',true,40,150,1000,cap,repeat('e',64),repeat('f',64),3000000)
$$;
do $$
begin
 assert not has_table_privilege('authenticated','public.lumia_notes','select');
 assert not has_table_privilege('anon','public.lumia_requests','select');
 assert not has_function_privilege('authenticated','lumia_manage(uuid,text,text,text)','execute');
 assert not has_function_privilege('service_role','lumia_collector_claim(uuid,uuid)','execute');
end $$;
set role service_role;
do $$
declare u uuid:=md5('alice')::uuid; o uuid:=md5('owner')::uuid; a text:='a@example.invalid'; h text:=repeat('a',64);
begin
 begin
 perform lumia_manage(u,a,h,'grant');raise exception 'unexpected access';
 exception when raise_exception then assert sqlerrm='forbidden';end;
 assert lumia_manage(o,a,h,'grant')='reserved';
 assert lumia_manage(o,a,h,'grant')='reserved';
 assert (select count(*)=1 from lumia_match_email(h,u));
 assert (select count(*)=0 from lumia_match_email(h,md5('bob')::uuid));
 assert lumia_manage(o,a,h,'suspend')='suspended';
 assert (select count(*)=0 from lumia_match_email(h,u));
 assert lumia_manage(o,a,h,'restore')='active';
 assert (select count(*)=1 from lumia_match_email(h,u));
end $$;
reset role;
update auth.users set email='new@example.invalid' where id=md5('alice')::uuid;
set role service_role;
do $$ begin
 assert lumia_manage(md5('owner')::uuid,'new@example.invalid',repeat('c',64),'grant')='active';
 assert (select count(*)=1 from lumia_collector_access where issued_at is not null);
 assert (select count(*)=1 from lumia_match_email(repeat('c',64),md5('alice')::uuid));
 assert qa_start('cap',1)='budget';
 insert into lumia_daily_usage(day,micro_usd)
 values(date_trunc('month',now() at time zone 'UTC')::date-1,3000000);
 assert lumia_begin(md5('alice')::uuid,md5('month')::uuid,md5('month')::uuid,'qa',true,40,150,1000,10000,repeat('e',64),repeat('f',64),999)='budget';
end $$;
SQL
PGAPPNAME=lumiaA db -c "set role service_role;begin;select qa_start('same');select pg_sleep(2);commit" > "$d/a" &
a=$!
for i in {1..30}; do
 if [[ $(db -c "select count(*) from pg_stat_activity where application_name='lumiaA' and wait_event='PgSleep'") == 1 ]]; then break; fi
 sleep .04
done
PGAPPNAME=lumiaB db -c "set role service_role;select qa_start('same')" > "$d/b" &
b=$!
sleep .3
db -c "select a.pid,b.pid,b.wait_event_type from pg_stat_activity a,pg_stat_activity b where a.application_name='lumiaA' and b.application_name='lumiaB' and a.pid=any(pg_blocking_pids(b.pid))"|grep Lock
wait "$a";wait "$b"
grep -x new "$d/a"
grep -x running "$d/b"
db <<'SQL'
set role service_role;
do $$
declare u uuid:=md5('alice')::uuid; k uuid:=md5('same')::uuid;
 t jsonb:='{"message":"qa","answer":"qa","cards":[7,12]}';
begin
 assert lumia_finish(u,k,30,10,8,t)->>'answer'='qa';
 assert lumia_finish(u,k,30,10,8,t)->>'answer'='qa';
 assert qa_start('same')='done';
 assert (select count(*)=1 from lumia_collector_turns);
 assert (select count(*)=1 and sum(micro_usd)=8 from lumia_requests);
 insert into lumia_notes(user_id,story,symbols)values(u,'qa','qa');
 perform lumia_forget(u,k);
 assert not exists(select from lumia_collector_turns);
 assert exists(select from lumia_notes);
 assert (lumia_finish(u,k,30,10,8,t)->>'id') is null;
 perform lumia_forget(u,null);
 assert not exists(select from lumia_notes);
 assert (select count(*)=1 and sum(input_tokens)=30 and sum(output_tokens)=10 and sum(micro_usd)=8 from lumia_daily_usage where day=(now() at time zone 'UTC')::date);
 assert lumia_begin(md5('bob')::uuid,md5('month2')::uuid,md5('month2')::uuid,'qa',true,40,150,1000,10000,repeat('d',64),repeat('f',64),1007)='budget';
end $$;
reset role;
delete from auth.users where id=md5('alice')::uuid;
insert into auth.users values(md5('new')::uuid,'new@example.invalid',now());
set role service_role;
do $$
declare o uuid:=md5('owner')::uuid; h text:=repeat('c',64); u uuid:=md5('new')::uuid;
begin
 assert lumia_manage(o,'new@example.invalid',h,'grant')='review';
 assert (select count(*)=0 from lumia_match_email(h,u));
 assert lumia_manage(o,'new@example.invalid',h,'restore')='reserved';
 assert (select count(*)=1 from lumia_match_email(h,u));
 raise notice 'Accès, récupération, concurrence, budget, conservation et suppression PASS';
end $$;
SQL
