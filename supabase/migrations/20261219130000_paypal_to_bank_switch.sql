-- Passage sécurisé de PayPal au virement (cas Johanna) et renvoi du RIB.
--
-- 1. Une cliente qui abandonne PayPal pour le virement était bloquée par sa
--    propre tentative PayPal (hold payment_pending de 15 min) : « créneau
--    indisponible ». Désormais, lors de la création de la demande de virement,
--    sous le même verrou praticien que la capture PayPal, ses tentatives
--    PayPal NON ENCAISSÉES pour le même créneau, la même prestation et le même
--    e-mail sont clôturées (hold 'expired', paiement 'expired',
--    last_error_code 'switched_to_bank'). La capture PayPal ultérieure de cette
--    commande est alors refusée (hold_not_capturable) : pas de double paiement.
--    Une tentative en cours d'encaissement ou déjà encaissée bloque le passage
--    (payment_in_progress) : jamais de virement par-dessus un paiement PayPal.
-- 2. Traçabilité du renvoi du RIB (compteur + date), pour éviter les envois
--    répétés.
-- Seul un bloc est inséré dans create_rdv_bank_booking_request ; le reste de
-- la fonction est inchangé.

alter table public.rdv_bank_booking_requests
  add column if not exists rib_resent_at timestamptz,
  add column if not exists rib_resend_count integer not null default 0 check (rib_resend_count >= 0);

do $$
declare
  v_def text;
  v_anchor text := $a$  select * into v_practitioner from public.booking_practitioners
    where id=p_practitioner_id and is_active and booking_enabled;$a$;
  v_block text := $b$  -- Passage PayPal -> virement : tentative PayPal de la même cliente sur le
  -- même créneau et la même prestation.
  -- Ordre des verrous : la capture PayPal verrouille les lignes puis le verrou
  -- praticien ; ici le verrou praticien est déjà pris. On tente donc les
  -- lignes en NOWAIT : si une capture les tient, on répond « paiement en
  -- cours » au lieu d'attendre (pas d'interblocage).
  begin
    perform 1 from public.rdv_booking_holds h
      where h.practitioner_id=p_practitioner_id and h.service_id=p_service_id
        and h.starts_at=p_starts_at and lower(h.customer_email)=lower(trim(p_email))
      for update nowait;
    perform 1 from public.rdv_paypal_payments p join public.rdv_booking_holds h on h.id=p.hold_id
      where h.practitioner_id=p_practitioner_id and h.service_id=p_service_id
        and h.starts_at=p_starts_at and lower(h.customer_email)=lower(trim(p_email))
      for update of p nowait;
  exception when lock_not_available then
    return jsonb_build_object('ok',false,'error','payment_in_progress');
  end;
  if exists(select 1 from public.rdv_booking_holds h
      left join public.rdv_paypal_payments p on p.hold_id=h.id
      where h.practitioner_id=p_practitioner_id and h.service_id=p_service_id
        and h.starts_at=p_starts_at and lower(h.customer_email)=lower(trim(p_email))
        and (h.status in ('payment_capturing','payment_captured') or p.paypal_capture_id is not null
             or p.status in ('capturing','captured'))) then
    return jsonb_build_object('ok',false,'error','payment_in_progress');
  end if;
  update public.rdv_paypal_payments p set status='expired', last_error_code='switched_to_bank'
    from public.rdv_booking_holds h
    where p.hold_id=h.id and h.practitioner_id=p_practitioner_id and h.service_id=p_service_id
      and h.starts_at=p_starts_at and lower(h.customer_email)=lower(trim(p_email))
      and h.status='payment_pending' and p.paypal_capture_id is null
      and p.status not in ('capturing','captured');
  update public.rdv_booking_holds h set status='expired'
    where h.practitioner_id=p_practitioner_id and h.service_id=p_service_id
      and h.starts_at=p_starts_at and lower(h.customer_email)=lower(trim(p_email))
      and h.status='payment_pending'
      and not exists(select 1 from public.rdv_bank_booking_requests r where r.hold_id=h.id);
$b$;
begin
  select pg_get_functiondef(p.oid) into v_def from pg_proc p
    join pg_namespace n on n.oid=p.pronamespace
    where n.nspname='public' and p.proname='create_rdv_bank_booking_request';
  if v_def is null then raise exception 'create_rdv_bank_booking_request introuvable'; end if;
  if position('switched_to_bank' in v_def) > 0 then return; end if; -- déjà appliqué
  if position(v_anchor in v_def) = 0 then raise exception 'create_rdv_bank_booking_request: ancre introuvable'; end if;
  execute replace(v_def, v_anchor, v_block || v_anchor);
end $$;
