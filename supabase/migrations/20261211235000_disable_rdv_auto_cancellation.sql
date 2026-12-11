-- Disable automatic cancellation of confirmed appointments, including the legacy sweep.
-- Manual customer and owner cancellation APIs remain independent.
-- Keep signatures, security mode, grants and existing recovery routines intact.
CREATE OR REPLACE FUNCTION public.claim_rdv_balance_auto_cancel(p_booking_id uuid, p_now timestamptz DEFAULT now())
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp'
AS $function$
BEGIN
 RETURN jsonb_build_object('ok',false,'error','cancel_blocked','reason','auto_cancel_disabled');
END;
$function$;
CREATE OR REPLACE FUNCTION public.finalize_rdv_balance_auto_cancel(p_booking_id uuid, p_now timestamptz DEFAULT now())
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path TO 'public','pg_temp'
AS $function$
BEGIN
 RETURN jsonb_build_object('ok',false,'error','booking_no_longer_due_for_balance_cancel','reason','auto_cancel_disabled');
END;
$function$;
