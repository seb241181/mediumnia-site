#!/bin/bash
# Base PostgreSQL jetable et locale : rappel de virement avant la séance.
set -euo pipefail
cd "$(dirname "$0")/.."
unset PGHOST PGHOSTADDR PGPORT PGUSER PGDATABASE PGSERVICE PGSERVICEFILE PGOPTIONS PGPASSWORD
d=$(mktemp -d "${TMPDIR:-/tmp}/rappel.XXXXXXXX"); sock=$(mktemp -d /tmp/rappel-socket.XXXXXXXX)
initdb -D "$d/db" -U qa --no-locale -E UTF8 -A trust >/dev/null
pg_ctl -D "$d/db" -o "-k $sock -c listen_addresses='' -c shared_buffers=12MB" -l "$d/log" -w start >/dev/null
trap 'pg_ctl -D "$d/db" -m fast -w stop >/dev/null; echo "PostgreSQL TEST arrêté"' EXIT
# L'heure de Paris est figée à midi : le test donne le même résultat jour et nuit.
sed "s/extract(hour from now() at time zone 'Europe\/Paris') between 9 and 19/(select h from public.hour_now) between 9 and 19/" supabase/migrations/20261228234500_rdv_transfer_reminder.sql > "$d/m.sql"
grep -q 'public.hour_now' "$d/m.sql"
psql -X -qAt -U qa -d postgres -h "$sock" -v ON_ERROR_STOP=1 -v m="$d/m.sql" <<'SQL'
create role anon;create role authenticated;create role service_role bypassrls;
create schema net; create table net.sent(url text,body jsonb);
create function net.http_post(url text,body jsonb,timeout_milliseconds integer) returns bigint language sql as 'insert into net.sent values(url,body) returning 1::bigint';
create table hour_now(h int); insert into hour_now values(12);
create table payment_help_settings(enabled_at timestamptz,endpoint text); insert into payment_help_settings values(now(),'https://test.invalid');
create table payment_help_ticks(id uuid primary key default gen_random_uuid());
create function payment_help_collect() returns integer language sql as 'select 0'; create function payment_help_collect_unfinished() returns integer language sql as 'select 0';
create function payment_help_due() returns setof integer language sql as 'select 1 where false';
create table booking_services(id int,title text); insert into booking_services values(1,'Guidance');
create table rdv_booking_holds(id uuid primary key default gen_random_uuid(),service_id int default 1,status text default 'payment_pending',converted_booking_id uuid,starts_at timestamptz default now()+interval '2 days',customer_email text default 'A@example.invalid',customer_first_name text);
create table rdv_bank_booking_requests(id uuid primary key default gen_random_uuid(),hold_id uuid,status text default 'pending',amount_cents int default 2000,transfer_reference text,created_at timestamptz default now()-interval '3 days');
create table rdv_incomplete_followup(id uuid,state text);
create function payment_help_tick() returns boolean language sql as 'select false';
\i :m
with h as (insert into rdv_booking_holds default values returning id) insert into rdv_bank_booking_requests(hold_id) select id from h;
create function n() returns bigint language sql as 'select count(*) from rdv_transfer_reminder_due()';
do $$ declare r uuid:=(select id from rdv_bank_booking_requests); begin
 assert n()=0,'éteint par défaut'; assert not payment_help_tick();
 update payment_help_settings set transfer_reminder_since=now(); assert n()=0,'aucun rattrapage des anciens';
 update payment_help_settings set transfer_reminder_since=now()-interval '9 days'; assert n()=1;
 update hour_now set h=8; assert n()=0,'jamais la nuit'; update hour_now set h=12;
 update rdv_booking_holds set starts_at=now()+interval '4 days'; assert n()=0,'trop tôt';
 update rdv_booking_holds set starts_at=now()+interval '3 hours'; assert n()=0,'trop tard'; update rdv_booking_holds set starts_at=now()+interval '2 days';
 update rdv_bank_booking_requests set created_at=now()-interval '5 hours'; assert n()=0,'RIB tout juste reçu'; update rdv_bank_booking_requests set created_at=now()-interval '3 days';
 update rdv_bank_booking_requests set status='confirmed'; assert n()=0,'virement reçu'; update rdv_bank_booking_requests set status='pending';
 insert into rdv_incomplete_followup select id,'contacted' from rdv_booking_holds; assert n()=0,'suivi en main'; delete from rdv_incomplete_followup;
 assert payment_help_tick(); assert (select count(*)=1 from net.sent);
 assert rdv_transfer_reminder_claim(r); assert not rdv_transfer_reminder_claim(r),'jamais deux fois'; assert n()=0;
 assert rdv_transfer_reminder_release(r); assert n()=1;
 assert not has_function_privilege('anon','rdv_transfer_reminder_due()','execute') and not has_function_privilege('authenticated','rdv_transfer_reminder_claim(uuid)','execute');
end $$;
select 'Toutes les règles sont vérifiées';
SQL
