-- Schéma minimal et fictif pour éprouver le verrou de rdv_collection_pay.
do $$ begin
  if not exists (select 1 from pg_roles where rolname='anon') then create role anon; create role authenticated; create role service_role; end if;
end $$;
create table booking_practitioners (id uuid primary key, owner_id uuid);
create table booking_services (id uuid primary key, practitioner_id uuid, price_cents int, vat_rate_bps int);
create table bookings (id uuid primary key, practitioner_id uuid, service_id uuid, status text, booking_source text, session_outcome text,
  booked_price_cents int, starts_at timestamptz, google_event_id text, customer_first_name text, customer_last_name text, customer_email text);
create table rdv_booking_holds (id uuid primary key, google_event_id text);
create table rdv_balance_payments (id uuid primary key, booking_id uuid, status text);
create table rdv_financial_entries (id uuid primary key default gen_random_uuid(), practitioner_id uuid, booking_id uuid, service_id uuid,
  source text, entry_kind text, direction text, payment_method text, occurred_at timestamptz, gross_cents int, net_cents int, vat_cents int,
  vat_rate_bps int, vat_status text, currency text, service_price_cents int, appointment_starts_at timestamptz, customer_name text,
  customer_email text, external_booking_ref text, external_payment_ref text, note text, unique (source, external_payment_ref));
insert into booking_practitioners values ('11111111-1111-4111-8111-111111111111','22222222-2222-4222-8222-222222222222');
insert into booking_services values ('33333333-3333-4333-8333-333333333333','11111111-1111-4111-8111-111111111111',7000,2000);
insert into bookings values ('44444444-4444-4444-8444-444444444444','11111111-1111-4111-8111-111111111111','33333333-3333-4333-8333-333333333333',
  'confirmed','mediumia',null,7000,now()-interval '2 days',null,'Client','Fictif',null);
