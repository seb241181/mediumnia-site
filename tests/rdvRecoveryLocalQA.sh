#!/bin/bash
# Base PostgreSQL jetable et locale : règles du rattrapage des paiements validés.
set -euo pipefail
cd "$(dirname "$0")/.."
unset PGHOST PGHOSTADDR PGPORT PGUSER PGDATABASE PGSERVICE PGSERVICEFILE PGOPTIONS PGPASSWORD
d=$(mktemp -d "${TMPDIR:-/tmp}/recov.XXXXXXXX")
sock=$(mktemp -d /tmp/recov-socket.XXXXXXXX)
initdb -D "$d/db" -U qa --no-locale -E UTF8 -A trust >/dev/null
pg_ctl -D "$d/db" -o "-k $sock -c listen_addresses='' -c shared_buffers=12MB" -l "$d/log" -w start >/dev/null
trap 'pg_ctl -D "$d/db" -m fast -w stop >/dev/null; echo "PostgreSQL TEST arrêté"' EXIT
psql -X -qAt -U qa -d postgres -h "$sock" -v ON_ERROR_STOP=1 <<'SQL'
create role anon;create role authenticated;create role service_role bypassrls;
create schema cron; create function cron.schedule(text,text,text) returns bigint language sql as 'select 1::bigint';
create schema net; create table net.sent(url text,body jsonb);
create function net.http_post(url text,body jsonb,timeout_milliseconds integer) returns bigint language sql as 'insert into net.sent values(url,body) returning 1::bigint';
create table booking_practitioners(id uuid primary key default gen_random_uuid());
create table booking_requests(id uuid primary key default gen_random_uuid());
create table bookings(practitioner_id uuid,status text,created_at timestamptz default now(),customer_email text,customer_phone text);
create table rdv_booking_holds(id uuid primary key default gen_random_uuid(),practitioner_id uuid,status text default 'payment_pending',converted_booking_id uuid,
 starts_at timestamptz default now()+interval '9 days',created_at timestamptz,customer_email text,customer_phone text);
create table rdv_paypal_payments(id uuid primary key default gen_random_uuid(),hold_id uuid,paypal_order_id text,paypal_capture_id text,captured_at timestamptz,
 paypal_env text default 'live',status text default 'order_pending',capture_attempts integer default 0,last_error_code text,created_at timestamptz);
create table rdv_incomplete_followup(id uuid primary key,state text);
\i supabase/migrations/20261228230000_rdv_ignored_contacts_payment_recovery.sql
insert into booking_practitioners values(md5('p')::uuid);
create function add_order(o text,age interval,mail text default null) returns uuid language plpgsql as $$
declare h uuid; begin
 insert into rdv_booking_holds(practitioner_id,created_at,customer_email,customer_phone) values(md5('p')::uuid,now()-age,coalesce(mail,o||'@example.invalid'),null) returning id into h;
 insert into rdv_paypal_payments(hold_id,paypal_order_id,created_at) values(h,o,now()-age); return h; end $$;
create function can(o text) returns text language sql as $$select coalesce((select capturable::text from rdv_recovery_candidates() where order_id=o),'absent')$$;
create function seen(o text,s text,ago interval) returns void language sql as $$update rdv_paypal_payments set paypal_order_state=s,paypal_state_checked_at=now()-ago where paypal_order_id=o$$;
do $$ declare h uuid; begin
 h:=add_order('A','10 minutes');
 assert can('A')='absent','éteint par défaut'; assert not rdv_recovery_tick();
 update rdv_payment_recovery_settings set enabled_at=now(),endpoint='https://test.invalid/recover';
 assert can('A')='false','première lecture : jamais encaissée';
 assert rdv_recovery_tick(); assert (select count(*)=1 from net.sent);
 assert rdv_recovery_note('A','APPROVED'); assert can('A')='absent','vient d’être lue';
 perform seen('A','APPROVED','2 minutes'); assert can('A')='true','validée depuis deux passages';
 perform seen('A','CREATED','4 minutes'); assert can('A')='false','pas validée';
 perform seen('A','APPROVED','2 minutes');
 -- Autre démarche depuis, suivi pris en main, refus de carte, encaissement déjà demandé : on ne touche à rien.
 insert into bookings values(md5('p')::uuid,'confirmed',now(),'a@example.invalid',null); assert can('A')='false','réservé depuis'; delete from bookings;
 perform add_order('A2','4 minutes','a@example.invalid'); assert can('A')='false','nouvelle tentative'; delete from rdv_paypal_payments where paypal_order_id='A2'; delete from rdv_booking_holds x where x.id<>h;
 insert into rdv_incomplete_followup values(h,'contacted'); assert can('A')='false','suivi en main'; delete from rdv_incomplete_followup;
 update rdv_paypal_payments set capture_attempts=1; assert can('A')='false'; update rdv_paypal_payments set capture_attempts=0;
 update rdv_paypal_payments set last_error_code='paypal_instrument_declined'; assert can('A')='absent','carte refusée'; update rdv_paypal_payments set last_error_code=null;
 update rdv_booking_holds set status='expired'; assert can('A')='false','créneau rendu'; update rdv_booking_holds set status='payment_pending';
 update rdv_booking_holds set starts_at=now()+interval '30 minutes'; assert can('A')='false','séance trop proche'; update rdv_booking_holds set starts_at=now()+interval '9 days';
 update rdv_paypal_payments set paypal_env='sandbox'; assert can('A')='absent','autre environnement'; update rdv_paypal_payments set paypal_env='live';
 assert can('A')='true';
 update rdv_paypal_payments set status='captured',paypal_capture_id='X'; assert can('A')='absent'; assert not rdv_recovery_note('A','VOIDED');
 -- Après 45 minutes : encore relue, jamais encaissée.
 perform add_order('L','1 hour'); perform seen('L','APPROVED','20 minutes'); assert can('L')='false','trop tard pour encaisser seul';
 -- Trop récent, trop ancien : lecture seule une fois, puis plus rien.
 perform add_order('N','1 minute'); assert can('N')='absent';
 perform add_order('V','5 days'); assert can('V')='false'; perform rdv_recovery_note('V','APPROVED'); perform seen('V','APPROVED','1 day'); assert can('V')='absent';
 perform add_order('T','70 days'); assert can('T')='absent';
 -- Jeton : une seule fois.
 assert rdv_recovery_use_tick((select id from rdv_payment_recovery_ticks limit 1)); assert not rdv_recovery_use_tick(gen_random_uuid());
 assert not has_function_privilege('anon','rdv_recovery_candidates()','execute') and not has_function_privilege('authenticated','rdv_recovery_note(text,text)','execute');
 assert not has_function_privilege('service_role','rdv_recovery_tick()','execute');
 assert not has_table_privilege('authenticated','rdv_ignored_contacts','select');
 insert into rdv_ignored_contacts(practitioner_id,contact_key,contact) values(md5('p')::uuid,'600000001','06');
 begin insert into rdv_ignored_contacts(practitioner_id,contact_key,contact) values(md5('p')::uuid,'06','06'); raise exception 'clé invalide acceptée'; exception when check_violation then null; end;
end $$;
select 'Toutes les règles sont vérifiées';
SQL
