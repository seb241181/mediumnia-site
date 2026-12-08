CREATE OR REPLACE FUNCTION public.attach_rdv_balance_paypal_order(p_payment_id uuid, p_paypal_order_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_booking_id UUID;
  v_booking public.bookings;
  v_payment public.rdv_balance_payments;
BEGIN
  IF p_payment_id IS NULL OR p_paypal_order_id IS NULL OR p_paypal_order_id !~ '^[A-Za-z0-9_-]{5,80}$' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_paypal_order');
  END IF;
  SELECT booking_id INTO v_booking_id FROM public.rdv_balance_payments WHERE id = p_payment_id;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'error', 'balance_payment_not_found'); END IF;

  SELECT * INTO v_booking FROM public.bookings WHERE id = v_booking_id FOR UPDATE;
  SELECT * INTO v_payment FROM public.rdv_balance_payments WHERE id = p_payment_id FOR UPDATE;

  IF v_payment.paypal_order_id IS NOT NULL THEN
    RETURN jsonb_build_object('ok', true, 'paypal_order_id', v_payment.paypal_order_id, 'reused', true);
  END IF;
  IF v_booking.status <> 'confirmed' OR v_booking.balance_cancel_claimed_at IS NOT NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'balance_cancel_in_progress');
  END IF;
  IF v_payment.status <> 'order_pending'
     OR (v_booking.balance_post_session_link_at IS NULL AND now() >= COALESCE(v_booking.balance_late_payment_until, v_booking.starts_at - INTERVAL '48 hours'))
     OR (v_booking.balance_post_session_link_at IS NOT NULL AND (
       v_payment.paypal_env <> 'sandbox' OR v_booking.session_outcome <> 'completed'
       OR v_booking.ends_at > now() OR v_booking.owner_cancel_claimed_at IS NOT NULL
       OR v_booking.balance_payment_token_hash IS NULL OR v_booking.balance_payment_token_expires_at IS NULL
       OR now() >= v_booking.balance_payment_token_expires_at
       OR COALESCE(v_booking.modality,'in-person') <> 'in-person'
       OR NOT EXISTS(SELECT 1 FROM public.booking_services s WHERE s.id=v_booking.service_id AND s.modality=ARRAY['in-person']::text[])
       OR public.rdv_booking_paid_cents(v_booking.id) + v_payment.amount_cents <> v_booking.booked_price_cents
       OR public.rdv_balance_external_payment_cents(v_booking.id) <> 0
     )) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'balance_payment_expired');
  END IF;

  UPDATE public.rdv_balance_payments
  SET paypal_order_id = p_paypal_order_id, last_error_code = NULL, updated_at = now()
  WHERE id = v_payment.id;
  RETURN jsonb_build_object('ok', true, 'paypal_order_id', p_paypal_order_id, 'reused', false);
END;
$function$;
