-- J10 D1B disposable laboratory only. Never a hosted migration.
SET ROLE j10_owner;
CREATE TABLE j10_private.web_intake(
 receipt uuid PRIMARY KEY, accepted_minor bigint NOT NULL CHECK(accepted_minor BETWEEN 1 AND 1000000000000),
 currency text NOT NULL CHECK(currency='MAD'), visual_hash text NOT NULL CHECK(visual_hash ~ '^[a-f0-9]{64}$')
);
CREATE TABLE j10_private.commercial_orders(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), receipt uuid NOT NULL UNIQUE REFERENCES j10_private.web_intake(receipt),
 origin text NOT NULL DEFAULT 'PANOKIT_WEB' CHECK(origin='PANOKIT_WEB'),
 accepted_minor bigint NOT NULL CHECK(accepted_minor BETWEEN 1 AND 1000000000000),
 currency text NOT NULL CHECK(currency='MAD'), visual_hash text NOT NULL CHECK(visual_hash ~ '^[a-f0-9]{64}$'),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE j10_private.simulated_payments(
 id uuid PRIMARY KEY DEFAULT gen_random_uuid(), order_id uuid NOT NULL REFERENCES j10_private.commercial_orders(id),
 idem uuid NOT NULL UNIQUE, amount_minor bigint NOT NULL CHECK(amount_minor BETWEEN 1 AND 1000000000000),
 kind text NOT NULL DEFAULT 'SIMULATED' CHECK(kind='SIMULATED'), created_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE TABLE j10_private.commercial_audit(
 seq bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 order_id uuid NOT NULL REFERENCES j10_private.commercial_orders(id),
 payment_id uuid UNIQUE REFERENCES j10_private.simulated_payments(id), actor uuid NOT NULL REFERENCES j10_private.memberships(actor),
 event text NOT NULL CHECK(event IN ('ORDER_REGISTERED','SIMULATED_PAYMENT_RECORDED')),
 occurred_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 CHECK((event='ORDER_REGISTERED')=(payment_id IS NULL))
);
CREATE UNIQUE INDEX commercial_one_creation ON j10_private.commercial_audit(order_id) WHERE event='ORDER_REGISTERED';
CREATE FUNCTION j10_private.reject_ledger_mutation() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog,j10_private AS $$
BEGIN RAISE EXCEPTION 'immutable laboratory ledger' USING ERRCODE='42501'; END $$;
CREATE TRIGGER intake_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON j10_private.web_intake FOR EACH STATEMENT EXECUTE FUNCTION j10_private.reject_ledger_mutation();
CREATE TRIGGER order_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON j10_private.commercial_orders FOR EACH STATEMENT EXECUTE FUNCTION j10_private.reject_ledger_mutation();
CREATE TRIGGER payment_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON j10_private.simulated_payments FOR EACH STATEMENT EXECUTE FUNCTION j10_private.reject_ledger_mutation();
CREATE TRIGGER audit_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON j10_private.commercial_audit FOR EACH STATEMENT EXECUTE FUNCTION j10_private.reject_ledger_mutation();
CREATE FUNCTION j10_private.require_ledger_writer(p_hash text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,j10_private AS $$
DECLARE s j10_private.sessions%ROWTYPE; a j10_private.memberships%ROWTYPE;
BEGIN
 IF session_user <> 'j10_writer' OR current_database() NOT IN ('panokit_j10_security_lab','panokit_j03_industrial_lab') OR
    host(inet_server_addr()) IS DISTINCT FROM '127.0.0.1' OR current_setting('server_version_num')::int <> 170012 OR
    current_setting('transaction_isolation') <> 'read committed' OR
    p_hash IS NULL OR p_hash !~ '^[a-f0-9]{64}$' THEN RAISE EXCEPTION 'denied' USING ERRCODE='42501'; END IF;
 SELECT * INTO s FROM j10_private.sessions WHERE token_hash=p_hash FOR SHARE;
 IF NOT FOUND OR s.revoked OR NOT s.totp_verified OR s.expires_at<=clock_timestamp() THEN RAISE EXCEPTION 'denied' USING ERRCODE='42501'; END IF;
 SELECT * INTO a FROM j10_private.memberships WHERE actor=s.actor FOR SHARE;
 IF NOT FOUND OR NOT a.active OR NOT a.can_view OR a.kind<>'admin' OR s.expires_at<=clock_timestamp() THEN RAISE EXCEPTION 'denied' USING ERRCODE='42501'; END IF;
 RETURN a.actor;
END $$;
CREATE FUNCTION j10_private.register_web_order(p_hash text,p_receipt uuid) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,j10_private AS $$
DECLARE who uuid; src j10_private.web_intake%ROWTYPE; oid uuid;
BEGIN
 who:=j10_private.require_ledger_writer(p_hash);
 SELECT * INTO src FROM j10_private.web_intake WHERE receipt=p_receipt FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'unknown trusted receipt' USING ERRCODE='22023'; END IF;
 PERFORM j10_private.require_ledger_writer(p_hash);
 SELECT id INTO oid FROM j10_private.commercial_orders WHERE receipt=p_receipt;
 IF FOUND THEN RETURN oid; END IF;
 INSERT INTO j10_private.commercial_orders(receipt,accepted_minor,currency,visual_hash)
 VALUES(src.receipt,src.accepted_minor,src.currency,src.visual_hash) RETURNING id INTO oid;
 INSERT INTO j10_private.commercial_audit(order_id,actor,event) VALUES(oid,who,'ORDER_REGISTERED');
 RETURN oid;
END $$;
CREATE FUNCTION j10_private.record_simulated_payment(p_hash text,p_order uuid,p_idem uuid,p_amount bigint) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,j10_private AS $$
DECLARE who uuid; ord j10_private.commercial_orders%ROWTYPE; prior j10_private.simulated_payments%ROWTYPE; pid uuid; paid numeric;
BEGIN
 who:=j10_private.require_ledger_writer(p_hash);
 IF p_idem IS NULL OR p_amount IS NULL OR p_amount NOT BETWEEN 1 AND 1000000000000 THEN RAISE EXCEPTION 'invalid payment' USING ERRCODE='22023'; END IF;
 -- Serialize the global idempotency key, then the order. READ COMMITTED ensures fresh sums after waits.
 PERFORM pg_advisory_xact_lock(hashtextextended(p_idem::text,710));
 SELECT * INTO ord FROM j10_private.commercial_orders WHERE id=p_order FOR UPDATE;
 IF NOT FOUND THEN RAISE EXCEPTION 'unknown order' USING ERRCODE='22023'; END IF;
 PERFORM j10_private.require_ledger_writer(p_hash);
 SELECT * INTO prior FROM j10_private.simulated_payments WHERE idem=p_idem;
 IF FOUND THEN
  IF prior.order_id<>p_order OR prior.amount_minor<>p_amount THEN RAISE EXCEPTION 'idempotency conflict' USING ERRCODE='22023'; END IF;
  RETURN prior.id;
 END IF;
 SELECT coalesce(sum(amount_minor),0) INTO paid FROM j10_private.simulated_payments WHERE order_id=p_order;
 IF paid+p_amount>ord.accepted_minor THEN RAISE EXCEPTION 'amount exceeds accepted total' USING ERRCODE='22023'; END IF;
 INSERT INTO j10_private.simulated_payments(order_id,idem,amount_minor) VALUES(p_order,p_idem,p_amount) RETURNING id INTO pid;
 INSERT INTO j10_private.commercial_audit(order_id,payment_id,actor,event) VALUES(p_order,pid,who,'SIMULATED_PAYMENT_RECORDED');
 RETURN pid;
END $$;
CREATE FUNCTION j10_private.read_commercial_order(p_hash text,p_order uuid)
RETURNS TABLE(id uuid,origin text,accepted_minor bigint,paid_minor numeric,currency text,manufacturable boolean)
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,j10_private AS $$
BEGIN
 IF NOT j10_private.authorize_probe(p_hash,'commercial:view') THEN RAISE EXCEPTION 'denied' USING ERRCODE='42501'; END IF;
 RETURN QUERY SELECT o.id,o.origin,o.accepted_minor,
 (SELECT coalesce(sum(p.amount_minor),0) FROM j10_private.simulated_payments p WHERE p.order_id=o.id),o.currency,false
 FROM j10_private.commercial_orders o WHERE o.id=p_order;
END $$;
REVOKE ALL ON ALL TABLES IN SCHEMA j10_private FROM PUBLIC;
REVOKE ALL ON FUNCTION j10_private.reject_ledger_mutation(), j10_private.require_ledger_writer(text), j10_private.register_web_order(text,uuid), j10_private.record_simulated_payment(text,uuid,uuid,bigint), j10_private.read_commercial_order(text,uuid) FROM PUBLIC;
GRANT USAGE ON SCHEMA j10_private TO j10_writer;
GRANT EXECUTE ON FUNCTION j10_private.register_web_order(text,uuid), j10_private.record_simulated_payment(text,uuid,uuid,bigint) TO j10_writer;
GRANT EXECUTE ON FUNCTION j10_private.read_commercial_order(text,uuid) TO j10_probe;
RESET ROLE;
