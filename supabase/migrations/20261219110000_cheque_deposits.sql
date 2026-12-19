-- Chèques à dépôt différé : suivi de la remise en banque.
--
-- L'encaissement comptable reste l'écriture existante (rdv_financial_entries,
-- payment_method = 'check') : ce suivi ne crée ni ne modifie aucune écriture
-- de recette. Il indique seulement, pour chaque chèque reçu, la date de
-- remise prévue, la remise effective ou l'impayé.
-- Un seul suivi par écriture (unique financial_entry_id) : pas de doublon.

create table if not exists public.rdv_cheque_deposits (
  id uuid primary key default gen_random_uuid(),
  practitioner_id uuid not null references public.booking_practitioners(id),
  financial_entry_id uuid not null unique references public.rdv_financial_entries(id),
  booking_id uuid references public.bookings(id),
  amount_cents integer not null check (amount_cents > 0),
  cheque_number text check (cheque_number is null or char_length(cheque_number) <= 40),
  bank_name text check (bank_name is null or char_length(bank_name) <= 80),
  drawer_name text check (drawer_name is null or char_length(drawer_name) <= 120),
  received_on date not null,
  deposit_planned_on date,
  status text not null default 'pending' check (status in ('pending', 'deposited', 'bounced')),
  deposited_on date,
  bounced_on date,
  note text check (note is null or char_length(note) <= 500),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  check (deposit_planned_on is null or deposit_planned_on >= received_on),
  check ((status = 'deposited') = (deposited_on is not null)),
  check ((status = 'bounced') = (bounced_on is not null)),
  check (deposited_on is null or deposited_on >= received_on),
  check (bounced_on is null or bounced_on >= received_on)
);
create index if not exists idx_rdv_cheque_deposits_pending
  on public.rdv_cheque_deposits (practitioner_id, status, deposit_planned_on);
alter table public.rdv_cheque_deposits enable row level security;
revoke all on public.rdv_cheque_deposits from public, anon, authenticated;
