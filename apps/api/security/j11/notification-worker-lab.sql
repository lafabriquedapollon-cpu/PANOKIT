-- D1C worker, additive only in disposable PG17 composition after D1B qualification.
BEGIN;
DO $$ BEGIN
 IF current_database()<>'panokit_j03_industrial_lab' OR current_setting('server_version_num')::int<>170012
 OR host(inet_server_addr()) IS DISTINCT FROM '127.0.0.1' THEN RAISE EXCEPTION 'LAB only' USING ERRCODE='42501'; END IF;
END $$;
SET ROLE j11_owner;
REVOKE EXECUTE ON FUNCTION j11_private.accept_fixture(text) FROM j11_dispatcher;
-- No direct D1B acceptance entry survives the worker installation.
DROP FUNCTION j11_private.accept_fixture(text);
ALTER TABLE j11_private.intents DROP CONSTRAINT intents_state_check;
ALTER TABLE j11_private.intents ADD CONSTRAINT intents_state_check CHECK(state IN ('PENDING','CLAIMED','RETRY_WAIT','SUPPRESSED','CANCELLED_STALE','SIMULATED_ACCEPTED','FAILED_FINAL','DELIVERY_UNKNOWN'));
ALTER TABLE j11_private.intents ADD COLUMN fence bigint NOT NULL DEFAULT 0 CHECK(fence BETWEEN 0 AND 20),
 ADD COLUMN claim_count int NOT NULL DEFAULT 0 CHECK(claim_count BETWEEN 0 AND 20),
 ADD COLUMN attempt_count int NOT NULL DEFAULT 0 CHECK(attempt_count BETWEEN 0 AND 5),
 ADD COLUMN lease_token uuid, ADD COLUMN lease_until timestamptz,
 ADD COLUMN ready_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 ADD COLUMN active_channel text CHECK(active_channel IN ('INTERNAL','WHATSAPP_FAKE','SMS_FAKE')),
 ADD CONSTRAINT lease_shape CHECK((state='CLAIMED')=(lease_until IS NOT NULL) AND (state<>'CLAIMED' OR lease_token IS NOT NULL)),
 ADD CONSTRAINT fence_claim_equal CHECK(fence=claim_count);
ALTER TABLE j11_private.deliveries DROP CONSTRAINT deliveries_state_check;
ALTER TABLE j11_private.deliveries ADD CONSTRAINT deliveries_state_check CHECK(state IN ('PENDING','CLAIMED','RETRY_WAIT','SUPPRESSED','CANCELLED_STALE','SIMULATED_ACCEPTED','FAILED_FINAL','DELIVERY_UNKNOWN'));
ALTER TABLE j11_private.deliveries DROP CONSTRAINT deliveries_intent_id_key;
ALTER TABLE j11_private.fake_receipts DROP CONSTRAINT fake_receipts_intent_id_fkey;
ALTER TABLE j11_private.attempts DROP CONSTRAINT attempts_pkey;
ALTER TABLE j11_private.attempts RENAME COLUMN accepted_at TO started_at;
ALTER TABLE j11_private.attempts ADD COLUMN attempt_no int NOT NULL DEFAULT 1 CHECK(attempt_no BETWEEN 1 AND 5),
 ADD COLUMN outcome text NOT NULL DEFAULT 'ACCEPTED' CHECK(outcome IN ('ACCEPTED','DEFINITE_TRANSIENT','DEFINITE_PERMANENT','UNKNOWN')),
 ADD PRIMARY KEY(intent_id,attempt_no);
ALTER TABLE j11_private.fake_receipts ADD COLUMN attempt_no int NOT NULL DEFAULT 1;
ALTER TABLE j11_private.fake_receipts ADD FOREIGN KEY(intent_id,attempt_no) REFERENCES j11_private.attempts(intent_id,attempt_no);
ALTER TABLE j11_private.audit DROP CONSTRAINT audit_reason_check;
ALTER TABLE j11_private.audit ADD CONSTRAINT audit_reason_check CHECK(reason IN ('CAPTURED','CONFLICT','SUPPRESSED','CANCELLED_STALE','SIMULATED_ACCEPTED','CLAIMED','RETRY_WAIT','FAILED_FINAL','DELIVERY_UNKNOWN','FALLBACK','QUEUE_LIMIT'));
UPDATE j11_private.intents i SET active_channel=d.channel,attempt_count=CASE WHEN i.state='SIMULATED_ACCEPTED' THEN 1 ELSE 0 END
 FROM j11_private.deliveries d WHERE d.intent_id=i.intent_id;
CREATE INDEX worker_ready ON j11_private.intents(ready_at,intent_id) WHERE state IN ('PENDING','RETRY_WAIT','CLAIMED');
CREATE UNIQUE INDEX worker_one_active_channel ON j11_private.deliveries(intent_id) WHERE state IN ('PENDING','RETRY_WAIT','CLAIMED');
CREATE TABLE j11_private.queue_gate(singleton boolean PRIMARY KEY CHECK(singleton),revision bigint NOT NULL DEFAULT 0);
INSERT INTO j11_private.queue_gate VALUES(true,0);
-- Faults are installed by the disposable test owner only, never by the worker.
CREATE TABLE j11_private.worker_faults(intent_id text REFERENCES j11_private.intents(intent_id),attempt_no int CHECK(attempt_no BETWEEN 1 AND 5),
 outcome text NOT NULL CHECK(outcome IN ('DEFINITE_TRANSIENT','DEFINITE_PERMANENT','UNKNOWN')),PRIMARY KEY(intent_id,attempt_no));
CREATE OR REPLACE FUNCTION j11_private.capture(ns text,sid text,kind text,agg uuid,ver bigint,receipt uuid,t timestamptz,link_expiry timestamptz DEFAULT NULL)
RETURNS text LANGUAGE plpgsql SET search_path=pg_catalog,j11_private AS $$
DECLARE eid text; env jsonb; prev j11_private.events%ROWTYPE; code text; roles text[]; agtype text;
 r j11_private.consent_fixtures%ROWTYPE; iid text; ch text; deadline timestamptz; st text; limited boolean;
BEGIN
 CASE kind
 WHEN 'order.registered.v1' THEN code:='ORDER_REGISTERED';roles:=ARRAY['client','admin'];agtype:='order';
 WHEN 'payment.simulated.v1' THEN code:='SIMULATED_PAYMENT_RECORDED';roles:=ARRAY['admin'];agtype:='order';
 WHEN 'workshop.case.opened.v1' THEN code:='opened';roles:=ARRAY['workshop'];agtype:='case';
 WHEN 'bat.correction.required.v1' THEN code:='correction';roles:=ARRAY['workshop','admin'];agtype:='case';
 WHEN 'bat.infeasible.v1' THEN code:='infeasible';roles:=ARRAY['workshop','admin'];agtype:='case';
 WHEN 'bat.action.required.v1' THEN code:='issued';roles:=ARRAY['client'];agtype:='case';
 WHEN 'bat.approved.v1' THEN code:='approved';roles:=ARRAY['client','workshop'];agtype:='case';
 WHEN 'bat.refused.v1' THEN code:='refused';roles:=ARRAY['client','workshop','admin'];agtype:='case';
 WHEN 'bat.expired.v1' THEN code:='expired';roles:=ARRAY['client','admin'];agtype:='case';
 WHEN 'bat.superseded.v1' THEN code:='superseded';roles:=ARRAY['workshop','admin'];agtype:='case';
 ELSE RAISE EXCEPTION 'unmapped source' USING ERRCODE='22023'; END CASE;
 eid:=j11_private.hash_tuple(json_build_array('PANOKIT','J11','LAB',1,ns,sid,kind));
 env:=jsonb_build_object('schemaVersion',1,'environment','LAB','eventId',eid,'eventType',kind,
  'sourceNamespace',ns,'sourceId',sid,'aggregateType',agtype,'aggregateId',agg,'aggregateVersion',ver,
  'correlationId',receipt,'occurredAt',to_char(t AT TIME ZONE 'UTC','YYYY-MM-DD"T"HH24:MI:SS.MS"Z"'),
  'payload',jsonb_build_object('code',code));
 -- Unique source row across ALL types, not just eventId. INSERT waits on an uncommitted rival.
 INSERT INTO j11_private.events VALUES(eid,ns,sid,kind,agg,ver,receipt,t,env) ON CONFLICT DO NOTHING;
 IF NOT FOUND THEN
  SELECT * INTO STRICT prev FROM j11_private.events WHERE source_namespace=ns AND source_id=sid FOR UPDATE;
  IF prev.envelope=env THEN RETURN 'duplicate'; END IF;
  INSERT INTO j11_private.audit(event_id,reason) VALUES(prev.event_id,'CONFLICT');
  RETURN 'conflict';
 END IF;
 deadline:=least(t+interval '24 hours',coalesce(link_expiry,t+interval '24 hours'));
 INSERT INTO j11_private.audit(event_id,reason) VALUES(eid,'CAPTURED');
 -- Serialize admissions with a row update (SERIALIZABLE writers fail safely on stale snapshots).
 UPDATE j11_private.queue_gate SET revision=revision+1 WHERE singleton;
 FOR r IN SELECT * FROM j11_private.consent_fixtures WHERE receipt_id=receipt AND role_kind=ANY(roles) AND active ORDER BY recipient_ref FOR SHARE LOOP
  -- Source assignment, not a client-supplied role. Admin binding is checked again at acceptance.
  IF r.role_kind='workshop' AND NOT EXISTS(SELECT 1 FROM j08_private.cases WHERE case_id=agg AND workshop=r.workshop) THEN CONTINUE; END IF;
  iid:=j11_private.hash_tuple(json_build_array('PANOKIT','J11','LAB','intent',eid,kind,r.recipient_ref::text));
  ch:=CASE WHEN r.role_kind<>'client' THEN 'INTERNAL' WHEN r.whatsapp_opt_in THEN 'WHATSAPP_FAKE' WHEN r.sms_admissible THEN 'SMS_FAKE' ELSE NULL END;
  limited:=ch IS NOT NULL AND ((SELECT count(*) FROM j11_private.intents WHERE state IN ('PENDING','CLAIMED','RETRY_WAIT'))>=64
   OR (SELECT count(*) FROM j11_private.intents i JOIN j11_private.events e ON e.event_id=i.event_id WHERE e.receipt_id=receipt AND i.state IN ('PENDING','CLAIMED','RETRY_WAIT'))>=40);
  IF limited THEN ch:=NULL; END IF;
  st:=CASE WHEN ch IS NULL THEN 'SUPPRESSED' ELSE 'PENDING' END;
  INSERT INTO j11_private.intents(intent_id,event_id,recipient_ref,role_kind,locale,expires_at,state,active_channel)
   VALUES(iid,eid,r.recipient_ref,r.role_kind,r.locale,deadline,st,ch);
  IF ch IS NOT NULL THEN INSERT INTO j11_private.deliveries VALUES(iid,ch,st);
  ELSE INSERT INTO j11_private.audit(event_id,intent_id,reason) VALUES(eid,iid,CASE WHEN limited THEN 'QUEUE_LIMIT' ELSE 'SUPPRESSED' END); END IF;
 END LOOP;
 RETURN 'captured';
END $$;

CREATE FUNCTION j11_private.worker_guard() RETURNS void LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF session_user<>'j11_worker' OR current_database()<>'panokit_j03_industrial_lab'
 OR current_setting('server_version_num')::int<>170012 OR host(inet_server_addr()) IS DISTINCT FROM '127.0.0.1'
 OR current_setting('transaction_isolation')<>'read committed' THEN RAISE EXCEPTION 'denied' USING ERRCODE='42501'; END IF;
END $$;
-- Claim is deliberately short and locks only the intent/delivery. No source or transport access.
CREATE FUNCTION j11_private.claim_next() RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,j11_private AS $$
DECLARE i j11_private.intents%ROWTYPE; t timestamptz; terminal text; tok uuid;
BEGIN
 PERFORM j11_private.worker_guard();
 t:=clock_timestamp();
 SELECT * INTO i FROM j11_private.intents
 WHERE (state IN ('PENDING','RETRY_WAIT') AND (ready_at<=t OR expires_at<=t))
 OR (state='CLAIMED' AND (lease_until<=t OR expires_at<=t))
 ORDER BY ready_at,intent_id LIMIT 1 FOR UPDATE SKIP LOCKED;
 IF NOT FOUND THEN RETURN jsonb_build_object('status','idle'); END IF;
 t:=clock_timestamp();
 IF i.expires_at<=t OR i.claim_count>=20 OR i.attempt_count>=5 THEN
  terminal:=CASE WHEN i.expires_at<=t THEN 'CANCELLED_STALE' ELSE 'FAILED_FINAL' END;
  UPDATE j11_private.intents SET state=terminal,lease_until=NULL WHERE intent_id=i.intent_id;
  UPDATE j11_private.deliveries SET state=terminal WHERE intent_id=i.intent_id AND channel=i.active_channel;
  INSERT INTO j11_private.audit(event_id,intent_id,reason) VALUES(i.event_id,i.intent_id,terminal);
  RETURN jsonb_build_object('status','swept','state',terminal);
 END IF;
 tok:=gen_random_uuid();
 UPDATE j11_private.intents SET state='CLAIMED',fence=fence+1,claim_count=claim_count+1,lease_token=tok,
 lease_until=least(t+interval '60 seconds',expires_at) WHERE intent_id=i.intent_id RETURNING * INTO i;
 UPDATE j11_private.deliveries SET state='CLAIMED' WHERE intent_id=i.intent_id AND channel=i.active_channel;
 INSERT INTO j11_private.audit(event_id,intent_id,reason) VALUES(i.event_id,i.intent_id,'CLAIMED');
 RETURN jsonb_build_object('status','claimed','intentId',i.intent_id,'fence',i.fence,'token',tok);
END $$;
-- Database-only sink: all state, attempt evidence and fake receipt commit together.
-- Source locks precede consent and intent, as in D1B. A stale fence cannot write even on error.
CREATE FUNCTION j11_private.finish_claim(p_intent text,p_fence bigint,p_token uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,j11_private AS $$
DECLARE i j11_private.intents%ROWTYPE; e j11_private.events%ROWTYPE; r j11_private.consent_fixtures%ROWTYPE;
 d j11_private.deliveries%ROWTYPE; ok boolean:=true; expected_workshop name; st text; outcome text; n int; t timestamptz; wait_seconds int; next_at timestamptz; next_channel text;
BEGIN
 PERFORM j11_private.worker_guard();
 IF p_token IS NULL OR p_fence IS NULL OR p_fence NOT BETWEEN 1 AND 20 OR p_intent IS NULL OR p_intent !~ '^[a-f0-9]{64}$' THEN RETURN 'denied'; END IF;
 SELECT * INTO i FROM j11_private.intents WHERE intent_id=p_intent;
 IF NOT FOUND OR i.fence<>p_fence OR i.lease_token IS DISTINCT FROM p_token OR i.state<>'CLAIMED' THEN RETURN 'denied'; END IF;
 SELECT * INTO STRICT e FROM j11_private.events WHERE event_id=i.event_id;
 IF i.role_kind='workshop' THEN
  SELECT workshop INTO expected_workshop FROM j11_private.consent_fixtures WHERE receipt_id=e.receipt_id AND recipient_ref=i.recipient_ref;
 END IF;
 IF e.source_namespace LIKE 'j08.%' THEN ok:=j08_private.j11_current(e.aggregate_id,e.aggregate_version,e.event_type,e.source_id,e.receipt_id,expected_workshop); END IF;
 IF i.role_kind='admin' THEN ok:=j10_private.j11_admin_active(i.recipient_ref) AND ok; END IF;
 PERFORM 1 FROM j11_private.events WHERE event_id=e.event_id FOR UPDATE;
 SELECT * INTO r FROM j11_private.consent_fixtures WHERE receipt_id=e.receipt_id AND recipient_ref=i.recipient_ref FOR SHARE;
 IF NOT FOUND OR NOT r.active OR r.role_kind<>i.role_kind OR (i.role_kind='workshop' AND (expected_workshop IS NULL OR r.workshop IS DISTINCT FROM expected_workshop)) THEN ok:=false; END IF;
 SELECT * INTO STRICT i FROM j11_private.intents WHERE intent_id=p_intent FOR UPDATE;
 t:=clock_timestamp();
 IF i.state<>'CLAIMED' OR i.fence<>p_fence OR i.lease_token IS DISTINCT FROM p_token OR i.lease_until<=t THEN RETURN 'denied'; END IF;
 SELECT * INTO STRICT d FROM j11_private.deliveries WHERE intent_id=p_intent AND channel=i.active_channel FOR UPDATE;
 t:=clock_timestamp();
 IF i.lease_until<=t THEN RETURN 'denied'; END IF;
 IF NOT coalesce(ok,false) OR i.expires_at<=t OR EXISTS(SELECT 1 FROM j11_private.audit WHERE event_id=e.event_id AND reason='CONFLICT') THEN st:='CANCELLED_STALE';
 ELSIF (d.channel='WHATSAPP_FAKE' AND NOT r.whatsapp_opt_in) OR (d.channel='SMS_FAKE' AND NOT r.sms_admissible) THEN st:='SUPPRESSED';
 ELSIF i.attempt_count>=5 THEN st:='FAILED_FINAL';
 ELSE
  n:=i.attempt_count+1;
  SELECT f.outcome INTO outcome FROM j11_private.worker_faults f WHERE f.intent_id=p_intent AND f.attempt_no=n;
  outcome:=coalesce(outcome,'ACCEPTED');
  INSERT INTO j11_private.attempts(intent_id,channel,started_at,attempt_no,outcome) VALUES(p_intent,d.channel,t,n,outcome);
  UPDATE j11_private.intents SET attempt_count=n WHERE intent_id=p_intent;
  IF outcome='ACCEPTED' THEN
   INSERT INTO j11_private.fake_receipts(intent_id,accepted_at,attempt_no) VALUES(p_intent,t,n);st:='SIMULATED_ACCEPTED';
  ELSIF outcome='UNKNOWN' THEN st:='DELIVERY_UNKNOWN';
  ELSIF n>=5 THEN st:='FAILED_FINAL';
  ELSE
   -- Retry 30s, 2m, 10m, 30m, plus deterministic bounded 0..5s jitter; no caller clock.
   wait_seconds:=(ARRAY[30,120,600,1800])[n]+(get_byte(sha256(convert_to(p_intent||':'||n::text,'UTF8')),0)%6);
   next_at:=t+make_interval(secs=>wait_seconds);
   IF next_at>=i.expires_at THEN st:='CANCELLED_STALE';
   ELSIF outcome='DEFINITE_TRANSIENT' THEN st:='RETRY_WAIT';
   ELSIF outcome='DEFINITE_PERMANENT' AND d.channel='WHATSAPP_FAKE' AND r.sms_admissible THEN
    st:='RETRY_WAIT';next_channel:='SMS_FAKE';
   ELSE st:='FAILED_FINAL'; END IF;
  END IF;
 END IF;
 IF next_channel IS NOT NULL THEN
  UPDATE j11_private.deliveries SET state='FAILED_FINAL' WHERE intent_id=p_intent AND channel=d.channel;
  INSERT INTO j11_private.deliveries VALUES(p_intent,next_channel,'RETRY_WAIT');
  INSERT INTO j11_private.audit(event_id,intent_id,reason) VALUES(e.event_id,p_intent,'FALLBACK');
 ELSE
  UPDATE j11_private.deliveries SET state=st WHERE intent_id=p_intent AND channel=d.channel;
 END IF;
 UPDATE j11_private.intents SET state=st,lease_until=NULL,ready_at=coalesce(next_at,ready_at),active_channel=coalesce(next_channel,active_channel) WHERE intent_id=p_intent;
 INSERT INTO j11_private.audit(event_id,intent_id,reason) VALUES(e.event_id,p_intent,st);
 RETURN st;
END $$;
-- Read-only reconciliation: committed receipt is proof; unknown without receipt never retries.
CREATE FUNCTION j11_private.reconcile_claim(p_intent text,p_fence bigint,p_token uuid) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,j11_private AS $$
DECLARE i j11_private.intents%ROWTYPE;
BEGIN
 PERFORM j11_private.worker_guard();
 SELECT * INTO i FROM j11_private.intents WHERE intent_id=p_intent FOR SHARE;
 IF NOT FOUND OR p_fence IS NULL OR p_token IS NULL OR i.fence<>p_fence OR i.lease_token IS DISTINCT FROM p_token THEN RETURN 'denied'; END IF;
 IF EXISTS(SELECT 1 FROM j11_private.fake_receipts WHERE intent_id=p_intent) THEN
  IF i.state<>'SIMULATED_ACCEPTED' THEN RAISE EXCEPTION 'receipt state invariant' USING ERRCODE='23514'; END IF;
  RETURN 'SIMULATED_ACCEPTED';
 END IF;
 IF i.state='SIMULATED_ACCEPTED' THEN RAISE EXCEPTION 'missing receipt' USING ERRCODE='23514'; END IF;
 RETURN i.state;
END $$;
-- Internal attention is a projection, not a dispatchable event or a replay endpoint.
CREATE FUNCTION j11_private.read_attention() RETURNS TABLE(intent_id text,state text)
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,j11_private AS $$
 SELECT i.intent_id,i.state FROM j11_private.intents i JOIN j11_private.events e USING(event_id)
 JOIN j11_private.consent_fixtures r ON r.receipt_id=e.receipt_id AND r.role_kind='admin'
 WHERE r.principal=session_user AND r.active AND j10_private.j11_admin_active(r.recipient_ref)
 AND i.state IN ('FAILED_FINAL','DELIVERY_UNKNOWN') GROUP BY i.intent_id,i.state ORDER BY i.intent_id LIMIT 100
$$;
RESET ROLE;
REVOKE ALL ON ALL TABLES IN SCHEMA j11_private FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA j11_private FROM PUBLIC;
GRANT USAGE ON SCHEMA j11_private TO j11_worker;
GRANT EXECUTE ON FUNCTION j11_private.claim_next(),j11_private.finish_claim(text,bigint,uuid),j11_private.reconcile_claim(text,bigint,uuid) TO j11_worker;
GRANT EXECUTE ON FUNCTION j11_private.read_attention() TO j11_reader_admin;
COMMIT;
