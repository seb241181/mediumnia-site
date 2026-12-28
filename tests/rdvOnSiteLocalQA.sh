#!/bin/bash
# Base PostgreSQL jetable et locale : rendez-vous en présence confirmé sans acompte.
set -euo pipefail
cd "$(dirname "$0")/.."
unset PGHOST PGHOSTADDR PGPORT PGUSER PGDATABASE PGSERVICE PGSERVICEFILE PGOPTIONS PGPASSWORD
d=$(mktemp -d "${TMPDIR:-/tmp}/onsite.XXXXXXXX"); sock=$(mktemp -d /tmp/onsite-socket.XXXXXXXX)
initdb -D "$d/db" -U qa --no-locale -E UTF8 -A trust >/dev/null
pg_ctl -D "$d/db" -o "-k $sock -c listen_addresses='' -c shared_buffers=12MB" -l "$d/log" -w start >/dev/null
trap 'pg_ctl -D "$d/db" -m fast -w stop >/dev/null; echo "PostgreSQL TEST arrêté"' EXIT
psql -X -qAt -U qa -d postgres -h "$sock" -v ON_ERROR_STOP=1 <<'SQL'
create role anon;create role authenticated;create role service_role bypassrls;
create table booking_practitioners(id uuid primary key,is_active boolean default true,booking_enabled boolean default true,booking_horizon_days int default 90,min_advance_hours int default 24,buffer_before_min int default 0,buffer_after_min int default 0,max_per_day int);
create table booking_services(id uuid primary key,practitioner_id uuid,title text,is_active boolean default true,booking_mode text default 'instant',reservation_payment_kind text default 'arrhes',price_cents int default 7000,reservation_payment_cents int default 2000,currency text default 'EUR',modality text[],duration_min int default 60);
create table bookings(id uuid primary key default gen_random_uuid(),practitioner_id uuid,service_id uuid,customer_first_name text,customer_last_name text,customer_email text,customer_phone text,customer_message text,starts_at timestamptz,ends_at timestamptz,timezone text,status text,booked_price_cents int,reservation_payment_cents int,booking_source text,modality text,video_channel text,created_at timestamptz default now());
create table rdv_booking_holds(id uuid primary key default gen_random_uuid(),practitioner_id uuid,service_id uuid,starts_at timestamptz,ends_at timestamptz,selected_modality text,video_channel text,customer_first_name text,customer_last_name text,customer_email text,customer_phone text,customer_message text,service_price_cents int,reservation_payment_cents int,currency text,status text,expires_at timestamptz,terms_version text,early_performance_requested_at timestamptz,payment_choice text,slot_offer_id uuid,converted_booking_id uuid,updated_at timestamptz);
create table rdv_paypal_payments(id uuid primary key default gen_random_uuid(),hold_id uuid,status text,paypal_capture_id text,captured_at timestamptz,last_error_code text,updated_at timestamptz);
create table rdv_bank_booking_requests(id uuid primary key,hold_id uuid,client_checkout_id uuid unique,transfer_reference text,amount_cents int,payment_choice text,status text not null default 'pending' check(status in ('pending','confirmed','expired','cancelled')),transfer_reminder_at timestamptz,created_at timestamptz default now(),updated_at timestamptz);
create table payment_help_settings(enabled_at timestamptz,transfer_reminder_since timestamptz); create table rdv_incomplete_followup(id uuid,state text);
\i supabase/migrations/20261228120000_rdv_bank_instant_24h.sql
\i supabase/migrations/20261229080000_rdv_on_site_payment.sql
insert into booking_practitioners(id) values(md5('p')::uuid);
insert into booking_services(id,practitioner_id,modality) values(md5('c')::uuid,md5('p')::uuid,'{in-person}'),(md5('v')::uuid,md5('p')::uuid,'{video}');
create function go(k text,mail text,days int,svc text default 'c',m text default 'in-person',fn text default 'on') returns jsonb language plpgsql as $$
declare s timestamptz:=date_trunc('day',now())+make_interval(days=>days,hours=>9); begin
 if fn='bank' then return create_rdv_bank_booking_request(md5('p')::uuid,md5(svc)::uuid,s,s+interval '1 hour',m,null,'Claire','Test',mail,'0600000001',null,md5(k)::uuid,'arrhes','v-test',true); end if;
 return create_rdv_on_site_booking(md5('p')::uuid,md5(svc)::uuid,s,s+interval '1 hour',m,null,'Claire','Test',mail,'0600000001',null,md5(k)::uuid,'arrhes','v-test',true); end $$;
do $$ declare r jsonb; r2 jsonb; b bookings; h uuid; begin
 r:=go('1','A@example.invalid',5); assert (r->>'ok')::boolean,r::text;
 select * into b from bookings; assert b.status='confirmed' and b.booked_price_cents=7000 and b.reservation_payment_cents=0 and b.booking_source='manual' and b.modality='in-person','confirmé, rien encaissé';
 assert (select status='on_site' from rdv_bank_booking_requests) and (select status='converted' and converted_booking_id=b.id from rdv_booking_holds);
 r2:=go('1','a@example.invalid',5); assert (r2->>'existing')::boolean and r2->>'booking_id'=r->>'booking_id' and (select count(*)=1 from bookings),'deux clics : un seul rendez-vous';
 assert go('2','b@example.invalid',5)->>'error'='slot_unavailable','horaire déjà pris'; assert (select count(*)=1 from bookings);
 assert go('1','a@example.invalid',6)->>'error'='checkout_context_changed';
 assert go('3','c@example.invalid',7,'v','video')->>'error'='not_on_site','la visio passe par le RIB'; assert go('3','c@example.invalid',0)->>'error'='bank_too_close';
 -- Sa propre tentative PayPal non aboutie ne bloque pas ; un encaissement en cours, si.
 insert into rdv_booking_holds(practitioner_id,service_id,starts_at,ends_at,customer_email,status,expires_at) values(md5('p')::uuid,md5('c')::uuid,date_trunc('day',now())+interval '8 days 9 hours',date_trunc('day',now())+interval '8 days 10 hours','d@example.invalid','payment_pending',now()+interval '10 minutes') returning id into h;
 insert into rdv_paypal_payments(hold_id,status) values(h,'capturing'); assert go('4','d@example.invalid',8)->>'error'='payment_in_progress';
 update rdv_paypal_payments set status='order_pending'; assert (go('4','d@example.invalid',8)->>'ok')::boolean; assert (select status='expired' from rdv_booking_holds where id=h);
 -- Demande de virement déjà faite : elle devient un rendez-vous réglé sur place. Annulée : jamais.
 assert (go('5','e@example.invalid',9,fn:='bank')->>'ok')::boolean; assert (go('5','e@example.invalid',9)->>'ok')::boolean; assert (select count(*)=3 from bookings);
 assert (go('6','f@example.invalid',10,fn:='bank')->>'ok')::boolean; update rdv_bank_booking_requests set status='cancelled' where client_checkout_id=md5('6')::uuid; assert go('6','f@example.invalid',10)->>'error'='request_expired'; assert (select count(*)=3 from bookings);
 assert not has_function_privilege('anon','create_rdv_on_site_booking(uuid,uuid,timestamptz,timestamptz,text,text,text,text,text,text,text,uuid,text,text,boolean)','execute');
 assert not has_function_privilege('authenticated','create_rdv_on_site_booking(uuid,uuid,timestamptz,timestamptz,text,text,text,text,text,text,text,uuid,text,text,boolean)','execute');
end $$;
select 'Toutes les règles sont vérifiées';
SQL
