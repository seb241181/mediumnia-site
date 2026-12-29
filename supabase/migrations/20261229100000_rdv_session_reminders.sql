-- « Rappels de demain » : note seulement qu'un rappel a été fait à la main.
-- Aucune donnée personnelle : la référence de la séance et son heure.
-- Additive : aucune table, colonne ou donnée existante n'est modifiée.
create table public.rdv_session_reminders(
 practitioner_id uuid not null references public.booking_practitioners(id) on delete cascade,
 ref text not null check(ref ~ '^(booking|google):[A-Za-z0-9_-]+$' and char_length(ref)<=1040),
 starts_at timestamptz not null,
 done_by uuid,
 done_at timestamptz not null default now(),
 primary key(practitioner_id,ref,starts_at)
);
alter table public.rdv_session_reminders enable row level security;
revoke all on public.rdv_session_reminders from public, anon, authenticated;
grant select, insert, update, delete on public.rdv_session_reminders to service_role;
