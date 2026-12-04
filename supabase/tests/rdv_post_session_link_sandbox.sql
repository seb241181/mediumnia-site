BEGIN;
DO $$
DECLARE svc public.booking_services%ROWTYPE; own uuid; bid uuid:=gen_random_uuid(); b public.bookings%ROWTYPE; r jsonb; h text:=encode(digest(gen_random_uuid()::text,'sha256'),'hex'); h2 text:=encode(digest(gen_random_uuid()::text,'sha256'),'hex'); payid uuid; orderid text:='TEST-'||gen_random_uuid()::text; captureid text:='TEST-'||gen_random_uuid()::text; price int; deposit int; due int; net int;
BEGIN
SELECT s.* INTO svc FROM public.booking_services s JOIN public.booking_practitioners p ON p.id=s.practitioner_id WHERE s.modality=ARRAY['in-person']::text[] AND p.owner_id IS NOT NULL AND s.price_cents>0 ORDER BY s.created_at LIMIT 1;
SELECT owner_id INTO own FROM public.booking_practitioners WHERE id=svc.practitioner_id;
price:=svc.price_cents;deposit:=COALESCE(svc.reservation_payment_cents,0);due:=price-deposit;
ASSERT own IS NOT NULL AND due>0,'fixture prerequisite';
INSERT INTO public.bookings(id,practitioner_id,service_id,customer_first_name,customer_last_name,customer_email,starts_at,ends_at,booked_price_cents,reservation_payment_cents,booking_source,modality,status,session_outcome)
VALUES(bid,svc.practitioner_id,svc.id,'TEST','Post-session','fixture@example.invalid','2000-01-04 10:00+00','2000-01-04 11:00+00',price,svc.reservation_payment_cents,'mediumia','in-person','confirmed','completed') RETURNING * INTO b;
IF deposit>0 THEN
net:=round(deposit::numeric*10000/(10000+svc.vat_rate_bps));
INSERT INTO public.rdv_financial_entries(practitioner_id,booking_id,service_id,source,entry_kind,direction,payment_method,occurred_at,gross_cents,net_cents,vat_cents,vat_rate_bps,vat_status,currency,service_price_cents,external_payment_ref)
VALUES(b.practitioner_id,b.id,b.service_id,'mediumia','arrhes','income','paypal',now(),deposit,net,deposit-net,svc.vat_rate_bps,'taxable','EUR',price,'TEST-'||bid::text);
END IF;
r:=public.issue_rdv_post_session_balance_link(gen_random_uuid(),bid,b.updated_at,due,h,'issue'); ASSERT r->>'error'='booking_not_found','owner refusal';
r:=public.issue_rdv_post_session_balance_link(own,bid,b.updated_at,due+1,h,'issue'); ASSERT r->>'error'='balance_changed','amount refusal';
r:=public.issue_rdv_post_session_balance_link(own,bid,b.updated_at,due,h,'issue'); ASSERT (r->>'ok')::boolean AND (r->>'amount_cents')::integer=due,'issue correct amount';
SELECT * INTO b FROM public.bookings WHERE id=bid;
ASSERT b.balance_late_payment_until IS NULL AND b.balance_payment_token_expires_at>now(),'separate deadline';
r:=public.issue_rdv_post_session_balance_link(own,bid,b.updated_at,due,h2,'revoke'); ASSERT (r->>'revoked')::boolean,'revoke';
r:=public.create_or_get_rdv_balance_payment(h,gen_random_uuid(),'sandbox'); ASSERT NOT (r->>'ok')::boolean,'revoked token refused';
SELECT * INTO b FROM public.bookings WHERE id=bid;
r:=public.issue_rdv_post_session_balance_link(own,bid,b.updated_at,due,h2,'issue'); ASSERT (r->>'ok')::boolean,'reissue';
r:=public.create_or_get_rdv_balance_payment(h2,gen_random_uuid(),'live'); ASSERT NOT (r->>'ok')::boolean,'live refused';
BEGIN
net:=round(due::numeric*10000/(10000+svc.vat_rate_bps));
INSERT INTO public.rdv_financial_entries(practitioner_id,booking_id,service_id,source,entry_kind,direction,payment_method,occurred_at,gross_cents,net_cents,vat_cents,vat_rate_bps,vat_status,currency,service_price_cents,external_payment_ref)
VALUES(b.practitioner_id,b.id,b.service_id,'mediumia','balance','income','card',now(),due,net,due-net,svc.vat_rate_bps,'taxable','EUR',price,'TEST-manual-'||bid::text);
RAISE EXCEPTION 'manual guard failed';
EXCEPTION WHEN OTHERS THEN IF SQLERRM<>'post_session_link_active' THEN RAISE; END IF; END;
r:=public.create_or_get_rdv_balance_payment(h2,gen_random_uuid(),'sandbox'); ASSERT (r->>'ok')::boolean AND (r->>'amount_cents')::integer=due,'create correct balance';
payid:=(r->>'payment_id')::uuid;
r:=public.create_or_get_rdv_balance_payment(h2,gen_random_uuid(),'sandbox'); ASSERT (r->>'payment_id')::uuid=payid AND (r->>'existing')::boolean,'same intent';
r:=public.attach_rdv_balance_paypal_order(payid,orderid); ASSERT (r->>'ok')::boolean,'attach';
r:=public.claim_rdv_balance_capture(orderid); ASSERT (r->>'ok')::boolean,'claim';
r:=public.claim_rdv_balance_capture(orderid); ASSERT r->>'error'='balance_capture_in_progress','double claim refused';
r:=public.finalize_rdv_balance_capture(orderid,captureid,now(),'sandbox',due,'EUR'); ASSERT (r->>'ok')::boolean AND public.rdv_booking_paid_cents(bid)=price,'simulated finalize';
r:=public.finalize_rdv_balance_capture(orderid,captureid,now(),'sandbox',due,'EUR'); ASSERT (r->>'already_captured')::boolean AND public.rdv_booking_paid_cents(bid)=price,'finalize replay';
END $$;
ROLLBACK;
SELECT 'PASS: owner, amount, separate expiry, revoke, sandbox only, manual guard, single intent, capture and replay; rolled back' AS result;