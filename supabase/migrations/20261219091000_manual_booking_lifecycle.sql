-- Rendez-vous saisis par le secrétariat (booking_source = 'manual') :
-- ils doivent pouvoir être déplacés et annulés comme ceux de MediumIA.
-- On ne change qu'une condition dans chaque fonction existante, en
-- réécrivant sa définition actuelle (aucune autre règle n'est modifiée).
-- Les réservations Reservio restent exclues.
do $$
declare
  v_def text;
  v_new text;
begin
  select pg_get_functiondef('public.rdv_admin_reschedule_booking(uuid, uuid, timestamptz, timestamptz, timestamptz, text, boolean)'::regprocedure) into v_def;
  v_new := replace(v_def,
    $q$v_booking.booking_source <> 'mediumia'$q$,
    $q$v_booking.booking_source NOT IN ('mediumia', 'manual')$q$);
  if v_new = v_def and position($q$NOT IN ('mediumia', 'manual')$q$ in v_def) = 0 then
    raise exception 'rdv_admin_reschedule_booking: condition introuvable';
  end if;
  execute v_new;

  select pg_get_functiondef(p.oid) into v_def from pg_proc p
    join pg_namespace n on n.oid = p.pronamespace
    where n.nspname = 'public' and p.proname = 'lumia_execute_mediumia_booking_cancel';
  if v_def is null then raise exception 'lumia_execute_mediumia_booking_cancel introuvable'; end if;
  v_new := replace(v_def,
    $q$v_booking.booking_source IS DISTINCT FROM 'mediumia'$q$,
    $q$v_booking.booking_source NOT IN ('mediumia', 'manual')$q$);
  if v_new = v_def and position($q$NOT IN ('mediumia', 'manual')$q$ in v_def) = 0 then
    raise exception 'lumia_execute_mediumia_booking_cancel: condition introuvable';
  end if;
  execute v_new;
end $$;
