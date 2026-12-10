-- Owner explicitly confirms a session which may end before the scheduled hour.
-- No financial write and no automatic completion; review dispatch remains independent.
CREATE OR REPLACE FUNCTION public.rdv_set_session_outcome(p_owner_id uuid, p_booking_id uuid, p_outcome text, p_expected_updated_at timestamp with time zone)
 RETURNS jsonb
 LANGUAGE plpgsql
 SET search_path TO 'public', 'pg_temp'
AS $function$
DECLARE
  v_booking public.bookings;
BEGIN
  IF p_owner_id IS NULL OR p_booking_id IS NULL OR p_expected_updated_at IS NULL
     OR p_outcome IS NULL
     OR p_outcome NOT IN ('completed', 'to_reschedule', 'pending') THEN
    RETURN jsonb_build_object('ok', false, 'error', 'invalid_request');
  END IF;

  SELECT b.* INTO v_booking
  FROM public.bookings b
  JOIN public.booking_practitioners p
    ON p.id = b.practitioner_id AND p.owner_id = p_owner_id
  WHERE b.id = p_booking_id
  FOR UPDATE OF b;
  IF NOT FOUND THEN RETURN jsonb_build_object('ok', false, 'error', 'booking_not_found'); END IF;

  IF v_booking.status <> 'confirmed' OR v_booking.booking_source <> 'mediumia' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'booking_not_markable');
  END IF;
  IF v_booking.updated_at IS DISTINCT FROM p_expected_updated_at THEN
    RETURN jsonb_build_object('ok', false, 'error', 'booking_changed');
  END IF;
  IF p_outcome = 'completed' AND v_booking.starts_at > clock_timestamp() THEN
    RETURN jsonb_build_object('ok', false, 'error', 'appointment_not_finished');
  END IF;
  IF p_outcome = 'completed' AND v_booking.session_outcome = 'to_reschedule' THEN
    RETURN jsonb_build_object('ok', false, 'error', 'move_required');
  END IF;
  IF v_booking.session_outcome = p_outcome THEN
    RETURN jsonb_build_object('ok', true, 'already', true, 'outcome', p_outcome);
  END IF;

  UPDATE public.bookings SET
    session_outcome = p_outcome,
    session_outcome_at = clock_timestamp(),
    session_outcome_by = p_owner_id
  WHERE id = p_booking_id;

  INSERT INTO public.rdv_session_outcome_events
    (booking_id, practitioner_id, actor_id, previous_outcome, next_outcome)
  VALUES (v_booking.id, v_booking.practitioner_id, p_owner_id,
          v_booking.session_outcome, p_outcome);

  RETURN jsonb_build_object('ok', true, 'already', false, 'outcome', p_outcome);
EXCEPTION WHEN lock_not_available THEN
  RETURN jsonb_build_object('ok', false, 'error', 'booking_busy');
END;
$function$;
