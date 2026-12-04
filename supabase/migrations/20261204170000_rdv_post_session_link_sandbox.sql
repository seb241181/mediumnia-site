-- Pilotage expérimental : post-session cabinet, Sandbox uniquement.
-- Never activate on production without a separate reviewed migration.
ALTER TABLE public.bookings ADD COLUMN IF NOT EXISTS balance_post_session_link_at timestamptz;
COMMENT ON COLUMN public.bookings.balance_post_session_link_at IS 'Explicit post-session link authorization (sandbox pilot); never automatic.';
CREATE OR REPLACE FUNCTION public.issue_rdv_post_session_balance_link(p_actor uuid,p_booking_id uuid,p_expected_updated_at timestamptz,p_expected_due_cents integer,p_token_hash text,p_operation text)
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO public,pg_temp AS $$
DECLARE b public.bookings; s public.booking_services; due integer; deadline timestamptz;
BEGIN
  IF p_actor IS NULL OR p_booking_id IS NULL OR p_operation NOT IN ('issue','revoke') OR p_operation IS NULL THEN
    RETURN jsonb_build_object('ok',false,'error','invalid_request');
  END IF;
  SELECT * INTO b FROM public.bookings WHERE id=p_booking_id FOR UPDATE;
  IF NOT FOUND OR NOT EXISTS (SELECT 1 FROM public.booking_practitioners p WHERE p.id=b.practitioner_id AND p.owner_id=p_actor) THEN
    RETURN jsonb_build_object('ok',false,'error','booking_not_found');
  END IF;
  IF b.updated_at IS DISTINCT FROM p_expected_updated_at THEN RETURN jsonb_build_object('ok',false,'error','booking_changed'); END IF;
  IF EXISTS(SELECT 1 FROM public.rdv_balance_payments WHERE booking_id=b.id) THEN RETURN jsonb_build_object('ok',false,'error','payment_review_required'); END IF;
  IF p_operation='revoke' THEN
    IF b.balance_post_session_link_at IS NULL THEN RETURN jsonb_build_object('ok',false,'error','link_not_found'); END IF;
    UPDATE public.bookings SET balance_payment_token_hash=NULL,balance_payment_token_expires_at=now(),balance_late_payment_until=now(),updated_at=now() WHERE id=b.id;
    RETURN jsonb_build_object('ok',true,'revoked',true);
  END IF;
  SELECT * INTO s FROM public.booking_services WHERE id=b.service_id AND practitioner_id=b.practitioner_id;
  IF NOT FOUND OR s.modality <> ARRAY['in-person']::text[] OR COALESCE(b.modality,'in-person') <> 'in-person'
    OR b.status <> 'confirmed' OR b.booking_source <> 'mediumia' OR b.session_outcome <> 'completed'
    OR b.ends_at > now() OR b.balance_paid_at IS NOT NULL OR b.balance_cancel_claimed_at IS NOT NULL
    OR b.owner_cancel_claimed_at IS NOT NULL OR (b.balance_payment_token_hash IS NOT NULL AND b.balance_post_session_link_at IS NULL)
    OR p_token_hash IS NULL OR p_token_hash !~ '^[a-f0-9]{64}$' THEN
    RETURN jsonb_build_object('ok',false,'error','booking_not_payable');
  END IF;
  due := b.booked_price_cents - public.rdv_booking_paid_cents(b.id);
  IF due IS NULL OR due <= 0 OR due IS DISTINCT FROM p_expected_due_cents OR public.rdv_balance_external_payment_cents(b.id) <> 0 THEN
    RETURN jsonb_build_object('ok',false,'error','balance_changed');
  END IF;
  deadline:=now()+interval '7 days';
  UPDATE public.bookings SET balance_post_session_link_at=now(),balance_payment_token_hash=p_token_hash,
    balance_payment_token_expires_at=deadline,balance_late_payment_until=deadline,updated_at=now() WHERE id=b.id;
  RETURN jsonb_build_object('ok',true,'amount_cents',due,'expires_at',deadline);
END $$;
REVOKE ALL ON FUNCTION public.issue_rdv_post_session_balance_link(uuid,uuid,timestamptz,integer,text,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.issue_rdv_post_session_balance_link(uuid,uuid,timestamptz,integer,text,text) TO service_role;

-- Serialize non-PayPal receipts with token issuance and prevent duplicate collection.
CREATE OR REPLACE FUNCTION public.guard_rdv_post_session_manual_receipt()
RETURNS trigger LANGUAGE plpgsql SET search_path TO public,pg_temp AS $$
DECLARE b public.bookings; due integer;
BEGIN
  IF NEW.booking_id IS NULL OR NEW.direction <> 'income' OR NEW.payment_method='paypal' THEN RETURN NEW; END IF;
  SELECT * INTO b FROM public.bookings WHERE id=NEW.booking_id FOR UPDATE;
  IF NOT FOUND OR b.balance_post_session_link_at IS NULL THEN RETURN NEW; END IF;
  IF (b.balance_payment_token_hash IS NOT NULL AND b.balance_payment_token_expires_at>now())
     OR EXISTS(SELECT 1 FROM public.rdv_balance_payments WHERE booking_id=b.id AND status<>'captured') THEN
    RAISE EXCEPTION 'post_session_link_active';
  END IF;
  due:=b.booked_price_cents-public.rdv_booking_paid_cents(b.id);
  IF due IS NULL OR due<NEW.gross_cents THEN RAISE EXCEPTION 'post_session_balance_changed'; END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER rdv_post_session_manual_receipt_guard BEFORE INSERT ON public.rdv_financial_entries
FOR EACH ROW EXECUTE FUNCTION public.guard_rdv_post_session_manual_receipt();

-- Invalidate the link after changing the appointment or its completed status.
CREATE OR REPLACE FUNCTION public.invalidate_rdv_post_session_link()
RETURNS trigger LANGUAGE plpgsql SET search_path TO public,pg_temp AS $$
BEGIN
  IF OLD.balance_post_session_link_at IS NOT NULL AND (
    NEW.starts_at IS DISTINCT FROM OLD.starts_at OR NEW.ends_at IS DISTINCT FROM OLD.ends_at
    OR NEW.service_id IS DISTINCT FROM OLD.service_id OR NEW.practitioner_id IS DISTINCT FROM OLD.practitioner_id
    OR NEW.modality IS DISTINCT FROM OLD.modality OR NEW.status IS DISTINCT FROM OLD.status
    OR NEW.session_outcome IS DISTINCT FROM OLD.session_outcome
  ) THEN
    IF EXISTS(SELECT 1 FROM public.rdv_balance_payments WHERE booking_id=OLD.id AND status='capture_in_progress') THEN
      RAISE EXCEPTION 'post_session_payment_in_progress';
    END IF;
    NEW.balance_payment_token_hash:=NULL;
    NEW.balance_payment_token_expires_at:=now();
    NEW.balance_late_payment_until:=now();
  END IF;
  RETURN NEW;
END $$;
CREATE TRIGGER rdv_post_session_link_invalidate BEFORE UPDATE ON public.bookings FOR EACH ROW EXECUTE FUNCTION public.invalidate_rdv_post_session_link();

CREATE OR REPLACE FUNCTION public.create_or_get_rdv_balance_payment(p_token_hash text, p_client_checkout_id uuid, p_paypal_env text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_booking public.bookings;
  v_service public.booking_services;
  v_payment public.rdv_balance_payments;
  v_paid INTEGER;
  v_due INTEGER;
BEGIN
  IF p_token_hash IS NULL OR length(p_token_hash) <> 64 OR p_paypal_env NOT IN ('sandbox', 'live') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_balance_token');
  END IF;

  SELECT * INTO v_booking
  FROM public.bookings
  WHERE balance_payment_token_hash = p_token_hash
  FOR UPDATE;

  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'balance_token_not_found');
  END IF;

  IF v_booking.status <> 'confirmed' OR v_booking.booking_source <> 'mediumia' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'booking_not_payable');
  END IF;

  IF v_booking.balance_cancel_claimed_at IS NOT NULL THEN
    RETURN jsonb_build_object('ok', false, 'error', 'balance_cancel_in_progress');
  END IF;

  IF v_booking.balance_payment_token_expires_at IS NULL
     OR now() >= v_booking.balance_payment_token_expires_at
     OR now() >= COALESCE(v_booking.balance_late_payment_until, v_booking.starts_at - INTERVAL '48 hours') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'balance_payment_expired');
  END IF;

  SELECT * INTO v_service FROM public.booking_services WHERE id = v_booking.service_id;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', false, 'error', 'balance_video_only');
  END IF;
  IF v_booking.balance_post_session_link_at IS NOT NULL THEN
    IF p_paypal_env <> 'sandbox' OR v_booking.owner_cancel_claimed_at IS NOT NULL OR v_booking.session_outcome <> 'completed'
      OR v_booking.ends_at > now() OR v_service.modality <> ARRAY['in-person']::text[]
      OR COALESCE(v_booking.modality, 'in-person') <> 'in-person'
      OR public.rdv_balance_external_payment_cents(v_booking.id) <> 0 THEN
      RETURN jsonb_build_object('ok', false, 'error', 'booking_not_payable');
    END IF;
  ELSIF NOT ('video' = ANY(v_service.modality)) THEN
    RETURN jsonb_build_object('ok', false, 'error', 'balance_video_only');
  END IF;

  v_paid := public.rdv_booking_paid_cents(v_booking.id);
  v_due := GREATEST(COALESCE(v_booking.booked_price_cents, 0) - v_paid, 0);
  IF v_due <= 0 OR v_booking.balance_paid_at IS NOT NULL THEN
    RETURN jsonb_build_object(
      'ok', true,
      'already_paid', true,
      'booking_id', v_booking.id,
      'amount_cents', 0,
      'currency', 'EUR'
    );
  END IF;

  SELECT * INTO v_payment
  FROM public.rdv_balance_payments
  WHERE booking_id = v_booking.id
  FOR UPDATE;

  IF FOUND THEN
    IF v_payment.paypal_env <> p_paypal_env OR v_payment.amount_cents <> v_due OR v_payment.currency <> 'EUR' THEN
      RETURN jsonb_build_object('ok', false, 'error', 'balance_payment_intent_mismatch');
    END IF;
    IF v_payment.status = 'order_pending' AND v_payment.paypal_order_id IS NULL THEN
      UPDATE public.rdv_balance_payments SET updated_at = now() WHERE id = v_payment.id;
    END IF;
    RETURN jsonb_build_object(
      'ok', true,
      'existing', true,
      'booking_id', v_booking.id,
      'payment_id', v_payment.id,
      'paypal_order_id', v_payment.paypal_order_id,
      'payment_status', v_payment.status,
      'amount_cents', v_payment.amount_cents,
      'currency', v_payment.currency,
      'service_title', v_service.title,
      'starts_at', v_booking.starts_at,
      'customer_first_name', v_booking.customer_first_name
    );
  END IF;

  INSERT INTO public.rdv_balance_payments(
    booking_id, client_checkout_id, paypal_env, amount_cents, currency
  ) VALUES (
    v_booking.id, p_client_checkout_id, p_paypal_env, v_due, 'EUR'
  ) RETURNING * INTO v_payment;

  RETURN jsonb_build_object(
    'ok', true,
    'existing', false,
    'booking_id', v_booking.id,
    'payment_id', v_payment.id,
    'paypal_order_id', NULL,
    'payment_status', v_payment.status,
    'amount_cents', v_payment.amount_cents,
    'currency', v_payment.currency,
    'service_title', v_service.title,
    'starts_at', v_booking.starts_at,
    'customer_first_name', v_booking.customer_first_name
  );
END;
$function$;
CREATE OR REPLACE FUNCTION public.claim_rdv_balance_capture(p_paypal_order_id text)
 RETURNS jsonb
 LANGUAGE plpgsql
 SECURITY DEFINER
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_payment public.rdv_balance_payments;
  v_booking public.bookings;
  v_paid INTEGER;
  v_due INTEGER;
BEGIN
  SELECT * INTO v_payment
  FROM public.rdv_balance_payments
  WHERE paypal_order_id = p_paypal_order_id
  FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'error', 'balance_payment_not_found'); END IF;

  SELECT * INTO v_booking FROM public.bookings WHERE id = v_payment.booking_id FOR UPDATE;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'error', 'booking_not_found'); END IF;

  IF v_payment.status = 'captured' THEN
    RETURN jsonb_build_object(
      'ok', true, 'already_captured', true,
      'booking_id', v_booking.id,
      'amount_cents', v_payment.amount_cents,
      'currency', v_payment.currency,
      'paypal_capture_id', v_payment.paypal_capture_id
    );
  END IF;

  IF v_booking.balance_post_session_link_at IS NOT NULL AND (
    v_payment.paypal_env <> 'sandbox'
    OR v_booking.owner_cancel_claimed_at IS NOT NULL
    OR v_booking.session_outcome <> 'completed' OR v_booking.ends_at > now()
    OR COALESCE(v_booking.modality, 'in-person') <> 'in-person'
    OR v_booking.balance_payment_token_expires_at IS NULL
    OR now() >= v_booking.balance_payment_token_expires_at
    OR public.rdv_balance_external_payment_cents(v_booking.id) <> 0
    OR NOT EXISTS (SELECT 1 FROM public.booking_services s WHERE s.id = v_booking.service_id AND s.modality = ARRAY['in-person']::text[])
  ) THEN RETURN jsonb_build_object('ok', false, 'error', 'balance_payment_expired'); END IF;

  v_paid := public.rdv_booking_paid_cents(v_booking.id);
  v_due := GREATEST(COALESCE(v_booking.booked_price_cents, 0) - v_paid, 0);

  IF v_booking.status <> 'confirmed'
     OR v_booking.balance_cancel_claimed_at IS NOT NULL
     OR now() >= COALESCE(v_booking.balance_late_payment_until, v_booking.starts_at - INTERVAL '48 hours')
     OR v_due <= 0
     OR v_due <> v_payment.amount_cents
  THEN
    RETURN jsonb_build_object('ok', false, 'error', 'balance_payment_expired');
  END IF;

  IF v_payment.status = 'capture_in_progress'
     AND v_payment.capture_claimed_at IS NOT NULL
     AND v_payment.capture_claimed_at > now() - INTERVAL '10 minutes'
  THEN
    RETURN jsonb_build_object('ok', false, 'error', 'balance_capture_in_progress');
  END IF;

  UPDATE public.rdv_balance_payments
  SET status = 'capture_in_progress', capture_claimed_at = now(), updated_at = now(), last_error_code = NULL
  WHERE id = v_payment.id;

  RETURN jsonb_build_object(
    'ok', true,
    'booking_id', v_booking.id,
    'payment_id', v_payment.id,
    'amount_cents', v_payment.amount_cents,
    'currency', v_payment.currency,
    'paypal_env', v_payment.paypal_env
  );
END;
$function$;
REVOKE ALL ON FUNCTION public.create_or_get_rdv_balance_payment(text,uuid,text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.create_or_get_rdv_balance_payment(text,uuid,text) TO service_role;
REVOKE ALL ON FUNCTION public.claim_rdv_balance_capture(text) FROM PUBLIC,anon,authenticated;
GRANT EXECUTE ON FUNCTION public.claim_rdv_balance_capture(text) TO service_role;
