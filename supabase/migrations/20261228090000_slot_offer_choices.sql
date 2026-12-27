-- Dates proposées par le secrétariat : jusqu'à trois places retenues pour une
-- même personne, avec un seul lien. Colonnes ajoutées, rien n'est modifié ni
-- supprimé ; l'ancienne version du site les ignore.
alter table public.booking_slot_offers
  add column if not exists group_id uuid,
  add column if not exists request_id uuid references public.booking_requests(id) on delete set null,
  add column if not exists service_flexible boolean not null default false;
create index if not exists booking_slot_offers_request_idx on public.booking_slot_offers (request_id) where request_id is not null;
create index if not exists booking_slot_offers_group_idx on public.booking_slot_offers (group_id) where group_id is not null;
comment on column public.booking_slot_offers.group_id is 'Places proposées ensemble : dès que l''une est réservée, les autres sont libérées.';
comment on column public.booking_slot_offers.request_id is 'Demande du secrétariat à laquelle répond cette proposition.';
comment on column public.booking_slot_offers.service_flexible is 'La personne choisit elle-même sa séance (même durée).';
