-- D1C: disposable PG17 only, not a migration. Evidence is synthetic and independently seeded.
SET ROLE j10_owner;
CREATE TABLE j10_private.invoice_fixture(
 order_id uuid PRIMARY KEY REFERENCES j10_private.commercial_orders(id),
 invoiced_ht_minor bigint NOT NULL CHECK(invoiced_ht_minor BETWEEN 0 AND 1000000000000),
 confirmed boolean NOT NULL
);
CREATE TABLE j10_private.reconciliation_fixture(
 payment_id uuid PRIMARY KEY REFERENCES j10_private.simulated_payments(id), matched boolean NOT NULL
);
CREATE TABLE j10_private.export_audit(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), actor uuid NOT NULL REFERENCES j10_private.memberships(actor),
 from_day date NOT NULL, to_day date NOT NULL, row_count int NOT NULL CHECK(row_count BETWEEN 0 AND 100),
 digest text NOT NULL CHECK(digest ~ '^[a-f0-9]{64}$'), occurred_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TRIGGER invoice_fixture_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON j10_private.invoice_fixture FOR EACH STATEMENT EXECUTE FUNCTION j10_private.reject_ledger_mutation();
CREATE TRIGGER reconciliation_fixture_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON j10_private.reconciliation_fixture FOR EACH STATEMENT EXECUTE FUNCTION j10_private.reject_ledger_mutation();
CREATE TRIGGER export_audit_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON j10_private.export_audit FOR EACH STATEMENT EXECUTE FUNCTION j10_private.reject_ledger_mutation();
CREATE FUNCTION j10_private.require_projection(p_hash text,p_scope text,p_from date,p_to date) RETURNS void
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,j10_private AS $$
BEGIN
 IF current_setting('server_version_num')::int<>170012 OR current_setting('transaction_isolation')<>'read committed'
    OR NOT j10_private.authorize_probe(p_hash,p_scope) THEN RAISE EXCEPTION 'denied' USING ERRCODE='42501'; END IF;
 IF p_from IS NULL OR p_to IS NULL OR p_from<date '2000-01-01' OR p_to>date '2100-01-01'
    OR p_to-p_from NOT BETWEEN 1 AND 31 THEN RAISE EXCEPTION 'invalid period' USING ERRCODE='22023'; END IF;
END $$;
CREATE FUNCTION j10_private.commercial_page(p_hash text,p_from date,p_to date,p_after uuid,p_limit int) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,j10_private AS $$
DECLARE result jsonb;
BEGIN
 PERFORM j10_private.require_projection(p_hash,'commercial:view',p_from,p_to);
 IF p_limit IS NULL OR p_limit NOT BETWEEN 1 AND 100 THEN RAISE EXCEPTION 'invalid limit' USING ERRCODE='22023'; END IF;
 IF p_after IS NOT NULL AND NOT EXISTS(SELECT 1 FROM j10_private.commercial_orders o WHERE o.id=p_after
 AND o.created_at>=p_from::timestamp AT TIME ZONE 'UTC' AND o.created_at<p_to::timestamp AT TIME ZONE 'UTC')
 THEN RAISE EXCEPTION 'invalid cursor' USING ERRCODE='22023'; END IF;
 WITH page AS (SELECT o.id,o.origin,o.accepted_minor,o.currency,
 (SELECT coalesce(sum(p.amount_minor),0) FROM j10_private.simulated_payments p WHERE p.order_id=o.id) paid
 FROM j10_private.commercial_orders o WHERE o.created_at>=p_from::timestamp AT TIME ZONE 'UTC'
 AND o.created_at<p_to::timestamp AT TIME ZONE 'UTC' AND (p_after IS NULL OR o.id>p_after)
 ORDER BY o.id LIMIT p_limit+1), visible AS (SELECT * FROM page ORDER BY id LIMIT p_limit)
 SELECT jsonb_build_object('items',coalesce((SELECT jsonb_agg(jsonb_build_object('id',id,'origin',origin,
 'acceptedMinor',accepted_minor::text,'simulatedPaidMinor',paid::text,'currency',currency,'contact',null,
 'manufacturable',false) ORDER BY id) FROM visible),'[]'::jsonb),
 'nextCursor',CASE WHEN (SELECT count(*) FROM page)>p_limit THEN (SELECT id FROM visible ORDER BY id DESC LIMIT 1) ELSE NULL END)
 INTO result;
 RETURN result;
END $$;
CREATE FUNCTION j10_private.commercial_summary(p_hash text,p_from date,p_to date) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,j10_private AS $$
DECLARE result jsonb;
BEGIN
 PERFORM j10_private.require_projection(p_hash,'commercial:view',p_from,p_to);
 WITH orders AS (SELECT o.id,f.invoiced_ht_minor,f.confirmed FROM j10_private.commercial_orders o
 LEFT JOIN j10_private.invoice_fixture f ON f.order_id=o.id
 WHERE o.created_at>=p_from::timestamp AT TIME ZONE 'UTC' AND o.created_at<p_to::timestamp AT TIME ZONE 'UTC'),
 payments AS (SELECT p.amount_minor,r.matched FROM j10_private.simulated_payments p
 JOIN orders o ON o.id=p.order_id LEFT JOIN j10_private.reconciliation_fixture r ON r.payment_id=p.id)
 SELECT jsonb_build_object('registeredOrders',(SELECT count(*) FROM orders),
 'invoicedHtMinor',(SELECT CASE WHEN count(*)=count(invoiced_ht_minor) THEN coalesce(sum(invoiced_ht_minor),0)::text END FROM orders),
 'confirmedOrders',(SELECT CASE WHEN count(*)=count(confirmed) THEN count(*) FILTER(WHERE confirmed) END FROM orders),
 'simulatedReceivedTtcMinor',(SELECT coalesce(sum(amount_minor),0)::text FROM payments),
 'receivedTtcMinor',null,
 'reconciliationGaps',(SELECT CASE WHEN count(*)=count(matched) THEN count(*) FILTER(WHERE NOT matched) END FROM payments),
 'basis','ORDER_CREATION_COHORT_UTC','financeEvidence','SYNTHETIC_ONLY','paymentBasis','GROSS_SIMULATED_NO_REFUNDS')
 INTO result;
 RETURN result;
END $$;
CREATE FUNCTION j10_private.commercial_export(p_hash text,p_from date,p_to date) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,j10_private AS $$
DECLARE payload text; n int; digest text; aid uuid; who uuid;
BEGIN
 PERFORM j10_private.require_projection(p_hash,'commercial:export',p_from,p_to);
 SELECT actor INTO STRICT who FROM j10_private.sessions WHERE token_hash=p_hash;
 WITH selected AS (SELECT o.id,o.origin,o.accepted_minor,o.currency,
 (SELECT coalesce(sum(p.amount_minor),0) FROM j10_private.simulated_payments p WHERE p.order_id=o.id) paid
 FROM j10_private.commercial_orders o WHERE o.created_at>=p_from::timestamp AT TIME ZONE 'UTC'
 AND o.created_at<p_to::timestamp AT TIME ZONE 'UTC' ORDER BY o.id LIMIT 101)
 SELECT count(*)::int,'order_id,origin,accepted_minor,simulated_paid_minor,currency'||chr(10)||
 coalesce(string_agg(id::text||','||origin||','||accepted_minor::text||','||paid::text||','||currency,chr(10) ORDER BY id)||chr(10),'')
 INTO n,payload FROM selected;
 IF n>100 THEN RAISE EXCEPTION 'export too large' USING ERRCODE='22023'; END IF;
 PERFORM j10_private.require_projection(p_hash,'commercial:export',p_from,p_to);
 digest:=encode(sha256(convert_to(payload,'UTF8')),'hex');
 INSERT INTO j10_private.export_audit(actor,from_day,to_day,row_count,digest) VALUES(who,p_from,p_to,n,digest) RETURNING id INTO aid;
 RETURN jsonb_build_object('csv',payload,'sha256',digest,'rowCount',n,'auditId',aid);
END $$;
REVOKE ALL ON ALL TABLES IN SCHEMA j10_private FROM PUBLIC;
REVOKE ALL ON FUNCTION j10_private.require_projection(text,text,date,date),j10_private.commercial_page(text,date,date,uuid,int),j10_private.commercial_summary(text,date,date),j10_private.commercial_export(text,date,date) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION j10_private.commercial_page(text,date,date,uuid,int),j10_private.commercial_summary(text,date,date),j10_private.commercial_export(text,date,date) TO j10_probe;
RESET ROLE;
