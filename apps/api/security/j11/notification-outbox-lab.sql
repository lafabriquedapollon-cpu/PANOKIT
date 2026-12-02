-- J11 D1B: installation by disposable PG17 harness ONLY, after actual J06/J08/J10 LAB schemas.
BEGIN;
DO $$ BEGIN
 IF current_database()<>'panokit_j03_industrial_lab' OR current_setting('server_version_num')::int<>170012
 OR host(inet_server_addr()) IS DISTINCT FROM '127.0.0.1' THEN RAISE EXCEPTION 'LAB only' USING ERRCODE='42501'; END IF;
END $$;
CREATE ROLE j11_owner NOLOGIN NOSUPERUSER NOCREATEROLE NOCREATEDB NOREPLICATION NOBYPASSRLS;
CREATE SCHEMA j11_private AUTHORIZATION j11_owner;
REVOKE ALL ON SCHEMA j11_private FROM PUBLIC;
GRANT USAGE ON SCHEMA j08_private,j10_private TO j11_owner;
GRANT SELECT(case_id,receipt_id,workshop) ON j08_private.cases TO j11_owner;
GRANT SELECT(case_id,version,token_hash) ON j08_private.links TO j11_owner;
GRANT SELECT(id,receipt) ON j10_private.commercial_orders TO j11_owner;
GRANT USAGE ON SCHEMA j06_private TO j11_owner;
GRANT REFERENCES(receipt_id) ON j06_private.guest_admissions TO j11_owner;
-- Source-owned guard: no UPDATE privilege on source rows is granted to J11.
SET ROLE j08_owner;
CREATE FUNCTION j08_private.j11_current(p_case uuid,p_version bigint,p_kind text,p_source text,p_receipt uuid,p_workshop name)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,j08_private AS $$
DECLARE c j08_private.cases%ROWTYPE;
BEGIN
 SELECT * INTO c FROM j08_private.cases WHERE case_id=p_case FOR SHARE;
 IF NOT FOUND OR c.receipt_id<>p_receipt OR (p_workshop IS NOT NULL AND c.workshop<>p_workshop) THEN RETURN false; END IF;
 CASE p_kind
 WHEN 'workshop.case.opened.v1' THEN RETURN true;
 WHEN 'bat.superseded.v1' THEN RETURN c.head>p_version;
 WHEN 'bat.correction.required.v1' THEN RETURN c.head=p_version AND c.technical='correction';
 WHEN 'bat.infeasible.v1' THEN RETURN c.head=p_version AND c.technical='infeasible';
 WHEN 'bat.action.required.v1' THEN
  RETURN c.head=p_version AND c.technical='feasible' AND c.technical_version=p_version
   AND j08_private.pending(p_case,p_version)
   AND EXISTS(SELECT 1 FROM j08_private.link_events e JOIN j08_private.links l USING(token_hash)
    WHERE e.event_id::text=p_source AND e.event='issued' AND l.case_id=p_case AND l.version=p_version
    AND l.revoked_at IS NULL AND l.expires_at>clock_timestamp() AND l.issued_at<=clock_timestamp());
 WHEN 'bat.approved.v1','bat.refused.v1' THEN
  RETURN c.head=p_version AND NOT EXISTS(SELECT 1 FROM j08_private.bat_expirations WHERE case_id=p_case AND version=p_version)
   AND EXISTS(SELECT 1 FROM j08_private.bat_decisions WHERE case_id=p_case AND version=p_version
    AND decision=CASE WHEN p_kind='bat.approved.v1' THEN 'approved' ELSE 'refused' END);
 WHEN 'bat.expired.v1' THEN RETURN c.head=p_version AND EXISTS(SELECT 1 FROM j08_private.bat_expirations WHERE case_id=p_case AND version=p_version);
 ELSE RETURN false;
 END CASE;
END $$;
REVOKE ALL ON FUNCTION j08_private.j11_current(uuid,bigint,text,text,uuid,name) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION j08_private.j11_current(uuid,bigint,text,text,uuid,name) TO j11_owner;
RESET ROLE;
SET ROLE j10_owner;
CREATE FUNCTION j10_private.j11_admin_active(p_actor uuid) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,j10_private AS $$
DECLARE a j10_private.memberships%ROWTYPE;
BEGIN
 SELECT * INTO a FROM j10_private.memberships WHERE actor=p_actor FOR SHARE;
 RETURN FOUND AND a.active AND a.can_view AND a.kind='admin';
END $$;
REVOKE ALL ON FUNCTION j10_private.j11_admin_active(uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION j10_private.j11_admin_active(uuid) TO j11_owner;
RESET ROLE;
SET ROLE j11_owner;
ALTER DEFAULT PRIVILEGES REVOKE EXECUTE ON FUNCTIONS FROM PUBLIC;
CREATE TABLE j11_private.consent_fixtures(
 receipt_id uuid NOT NULL REFERENCES j06_private.guest_admissions(receipt_id),
 recipient_ref uuid NOT NULL, role_kind text NOT NULL CHECK(role_kind IN ('client','workshop','admin')),
 principal name NOT NULL CHECK(principal IN ('j11_reader_a','j11_reader_b','j11_reader_admin','j11_reader_workshop')),
 workshop name, locale text NOT NULL CHECK(locale IN ('fr','ar')),
 active boolean NOT NULL, whatsapp_opt_in boolean NOT NULL, sms_admissible boolean NOT NULL,
 PRIMARY KEY(receipt_id,recipient_ref), CHECK((role_kind='workshop')=(workshop IS NOT NULL)),
 CHECK(workshop IS NULL OR workshop IN ('j08_workshop_a','j08_workshop_b')),
 CHECK((role_kind='admin')=(principal='j11_reader_admin')),
 CHECK((role_kind='workshop')=(principal='j11_reader_workshop'))
);
CREATE UNIQUE INDEX one_client_workshop ON j11_private.consent_fixtures(receipt_id,role_kind) WHERE role_kind IN ('client','workshop');
CREATE TABLE j11_private.events(
 event_id text PRIMARY KEY CHECK(event_id ~ '^[a-f0-9]{64}$'),
 source_namespace text NOT NULL, source_id text NOT NULL, event_type text NOT NULL,
 aggregate_id uuid NOT NULL, aggregate_version bigint NOT NULL CHECK(aggregate_version BETWEEN 0 AND 9007199254740991),
 receipt_id uuid NOT NULL REFERENCES j06_private.guest_admissions(receipt_id),
 occurred_at timestamptz NOT NULL, envelope jsonb NOT NULL CHECK(octet_length(envelope::text)<=4096),
 UNIQUE(source_namespace,source_id)
);
CREATE TABLE j11_private.intents(
 intent_id text PRIMARY KEY CHECK(intent_id ~ '^[a-f0-9]{64}$'),
 event_id text NOT NULL REFERENCES j11_private.events(event_id),
 recipient_ref uuid NOT NULL, role_kind text NOT NULL CHECK(role_kind IN ('client','workshop','admin')),
 locale text NOT NULL CHECK(locale IN ('fr','ar')), expires_at timestamptz NOT NULL,
 policy_version integer NOT NULL DEFAULT 1 CHECK(policy_version=1),template_version integer NOT NULL DEFAULT 1 CHECK(template_version=1),
 state text NOT NULL CHECK(state IN ('PENDING','SUPPRESSED','CANCELLED_STALE','SIMULATED_ACCEPTED')),
 UNIQUE(event_id,recipient_ref)
);
CREATE TABLE j11_private.deliveries(
 intent_id text NOT NULL REFERENCES j11_private.intents(intent_id),
 channel text NOT NULL CHECK(channel IN ('INTERNAL','WHATSAPP_FAKE','SMS_FAKE')),
 state text NOT NULL CHECK(state IN ('PENDING','SUPPRESSED','CANCELLED_STALE','SIMULATED_ACCEPTED')),
 PRIMARY KEY(intent_id,channel),UNIQUE(intent_id)
);
CREATE TABLE j11_private.attempts(
 intent_id text PRIMARY KEY REFERENCES j11_private.intents(intent_id),
 channel text NOT NULL, accepted_at timestamptz NOT NULL,
 FOREIGN KEY(intent_id,channel) REFERENCES j11_private.deliveries(intent_id,channel)
);
CREATE TABLE j11_private.fake_receipts(
 intent_id text PRIMARY KEY REFERENCES j11_private.attempts(intent_id),
 receipt_id uuid NOT NULL UNIQUE DEFAULT gen_random_uuid(), accepted_at timestamptz NOT NULL,
 scope text NOT NULL DEFAULT 'LAB' CHECK(scope='LAB')
);
CREATE TABLE j11_private.audit(
 audit_id bigint GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
 event_id text NOT NULL REFERENCES j11_private.events(event_id),
 intent_id text REFERENCES j11_private.intents(intent_id),
 reason text NOT NULL CHECK(reason IN ('CAPTURED','CONFLICT','SUPPRESSED','CANCELLED_STALE','SIMULATED_ACCEPTED')),
 recorded_at timestamptz NOT NULL DEFAULT clock_timestamp()
);
CREATE FUNCTION j11_private.immutable() RETURNS trigger LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN RAISE EXCEPTION 'immutable LAB evidence' USING ERRCODE='42501'; END $$;
CREATE TRIGGER events_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON j11_private.events FOR EACH STATEMENT EXECUTE FUNCTION j11_private.immutable();
CREATE TRIGGER audit_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON j11_private.audit FOR EACH STATEMENT EXECUTE FUNCTION j11_private.immutable();
CREATE TRIGGER attempts_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON j11_private.attempts FOR EACH STATEMENT EXECUTE FUNCTION j11_private.immutable();
CREATE TRIGGER receipts_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON j11_private.fake_receipts FOR EACH STATEMENT EXECUTE FUNCTION j11_private.immutable();

CREATE FUNCTION j11_private.hash_tuple(p json) RETURNS text LANGUAGE sql IMMUTABLE SET search_path=pg_catalog AS $$
 SELECT encode(sha256(convert_to(regexp_replace(p::text,'[[:space:]]','','g'),'UTF8')),'hex')
$$;
-- All parameters below originate exclusively from the five source-table triggers.
-- No runtime role can execute capture or supply an arbitrary source event.
CREATE FUNCTION j11_private.capture(ns text,sid text,kind text,agg uuid,ver bigint,receipt uuid,t timestamptz,link_expiry timestamptz DEFAULT NULL)
RETURNS text LANGUAGE plpgsql SET search_path=pg_catalog,j11_private AS $$
DECLARE eid text; env jsonb; prev j11_private.events%ROWTYPE; code text; roles text[]; agtype text;
 r j11_private.consent_fixtures%ROWTYPE; iid text; ch text; deadline timestamptz; st text;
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
 FOR r IN SELECT * FROM j11_private.consent_fixtures WHERE receipt_id=receipt AND role_kind=ANY(roles) AND active ORDER BY recipient_ref FOR SHARE LOOP
  -- Source assignment, not a client-supplied role. Admin binding is checked again at acceptance.
  IF r.role_kind='workshop' AND NOT EXISTS(SELECT 1 FROM j08_private.cases WHERE case_id=agg AND workshop=r.workshop) THEN CONTINUE; END IF;
  iid:=j11_private.hash_tuple(json_build_array('PANOKIT','J11','LAB','intent',eid,kind,r.recipient_ref::text));
  ch:=CASE WHEN r.role_kind<>'client' THEN 'INTERNAL' WHEN r.whatsapp_opt_in THEN 'WHATSAPP_FAKE' WHEN r.sms_admissible THEN 'SMS_FAKE' ELSE NULL END;
  st:=CASE WHEN ch IS NULL THEN 'SUPPRESSED' ELSE 'PENDING' END;
  INSERT INTO j11_private.intents(intent_id,event_id,recipient_ref,role_kind,locale,expires_at,state)
   VALUES(iid,eid,r.recipient_ref,r.role_kind,r.locale,deadline,st);
  IF ch IS NOT NULL THEN INSERT INTO j11_private.deliveries VALUES(iid,ch,st);
  ELSE INSERT INTO j11_private.audit(event_id,intent_id,reason) VALUES(eid,iid,'SUPPRESSED'); END IF;
 END LOOP;
 RETURN 'captured';
END $$;
CREATE FUNCTION j11_private.source_trigger() RETURNS trigger LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,j11_private AS $$
DECLARE ns text:=TG_TABLE_SCHEMA||'.'||TG_TABLE_NAME; sid text; kind text; agg uuid; ver bigint; receipt uuid; t timestamptz; ex timestamptz; result text;
BEGIN
 IF current_database()<>'panokit_j03_industrial_lab' OR current_setting('server_version_num')::int<>170012
 OR host(inet_server_addr()) IS DISTINCT FROM '127.0.0.1' THEN RAISE EXCEPTION 'LAB only' USING ERRCODE='42501'; END IF;
 CASE ns
 WHEN 'j08_private.events' THEN
  kind:=CASE NEW.event WHEN 'opened' THEN 'workshop.case.opened.v1' WHEN 'correction' THEN 'bat.correction.required.v1'
  WHEN 'infeasible' THEN 'bat.infeasible.v1' WHEN 'superseded' THEN 'bat.superseded.v1' END;
  IF kind IS NULL THEN RETURN NEW; END IF;
  sid:=NEW.event_id::text;agg:=NEW.case_id;ver:=NEW.version;t:=NEW.recorded_at;ns:='j08.events';
 WHEN 'j08_private.link_events' THEN
  IF NEW.event<>'issued' THEN RETURN NEW; END IF;
  kind:='bat.action.required.v1';sid:=NEW.event_id::text;t:=NEW.recorded_at;ns:='j08.link_events';
  SELECT case_id,version,expires_at INTO STRICT agg,ver,ex FROM j08_private.links WHERE token_hash=NEW.token_hash;
 WHEN 'j08_private.bat_decisions' THEN
  kind:=CASE NEW.decision WHEN 'approved' THEN 'bat.approved.v1' WHEN 'refused' THEN 'bat.refused.v1' END;
  agg:=NEW.case_id;ver:=NEW.version;sid:=agg::text||':'||ver::text;t:=NEW.recorded_at;ns:='j08.bat_decisions';
 WHEN 'j08_private.bat_expirations' THEN
  kind:='bat.expired.v1';agg:=NEW.case_id;ver:=NEW.version;sid:=agg::text||':'||ver::text;t:=NEW.recorded_at;ns:='j08.bat_expirations';
 WHEN 'j10_private.commercial_audit' THEN
  kind:=CASE NEW.event WHEN 'ORDER_REGISTERED' THEN 'order.registered.v1' WHEN 'SIMULATED_PAYMENT_RECORDED' THEN 'payment.simulated.v1' END;
  agg:=NEW.order_id;ver:=0;sid:=NEW.seq::text;t:=NEW.occurred_at;ns:='j10.commercial_audit';
 ELSE RAISE EXCEPTION 'unmapped trigger' USING ERRCODE='42501'; END CASE;
 IF ns='j10.commercial_audit' THEN SELECT o.receipt INTO STRICT receipt FROM j10_private.commercial_orders o WHERE o.id=agg;
 ELSE SELECT c.receipt_id INTO STRICT receipt FROM j08_private.cases c WHERE c.case_id=agg; END IF;
 result:=j11_private.capture(ns,sid,kind,agg,ver,receipt,t,ex);
 IF result='conflict' THEN RAISE EXCEPTION 'source conflict; reconcile separately' USING ERRCODE='22023'; END IF;
 RETURN NEW;
END $$;
-- Reconciliation is separate from a rolled-back source transaction. It cannot create an event.
-- An authorized LAB operator may submit the observed conflicting envelope; only a reason is logged.
CREATE FUNCTION j11_private.reconcile(p_event text,p_observed jsonb) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,j11_private AS $$
DECLARE e j11_private.events%ROWTYPE;
BEGIN
 IF session_user<>'j11_reconciler' OR p_observed IS NULL OR octet_length(p_observed::text)>4096 THEN RAISE EXCEPTION 'denied' USING ERRCODE='42501'; END IF;
 SELECT * INTO e FROM j11_private.events WHERE event_id=p_event FOR UPDATE;
 IF NOT FOUND THEN RETURN 'unknown'; END IF;
 IF e.envelope=p_observed THEN RETURN 'duplicate'; END IF;
 -- Reject unrelated/malformed submissions. The reconciler is a privileged LAB-only
 -- operator, not an authoritative source. It may quarantine, never dispatch.
 IF jsonb_typeof(p_observed)<>'object' OR p_observed->>'sourceNamespace' IS DISTINCT FROM e.source_namespace
 OR p_observed->>'sourceId' IS DISTINCT FROM e.source_id
 OR p_observed->>'environment' IS DISTINCT FROM 'LAB' OR p_observed->'schemaVersion' IS DISTINCT FROM '1'::jsonb
 OR p_observed->>'eventType' IS NULL
 OR p_observed->>'eventId' IS DISTINCT FROM j11_private.hash_tuple(json_build_array('PANOKIT','J11','LAB',1,e.source_namespace,e.source_id,p_observed->>'eventType'))
 THEN RETURN 'invalid'; END IF;
 IF NOT EXISTS(SELECT 1 FROM j11_private.audit WHERE event_id=e.event_id AND reason='CONFLICT') THEN
  INSERT INTO j11_private.audit(event_id,reason) VALUES(e.event_id,'CONFLICT');
 END IF;
 RETURN 'conflict';
END $$;
-- D1B atomic fake-accept primitive, NOT a worker/lease or real transport.
CREATE FUNCTION j11_private.accept_fixture(p_intent text) RETURNS text
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,j11_private AS $$
DECLARE i j11_private.intents%ROWTYPE; e j11_private.events%ROWTYPE; r j11_private.consent_fixtures%ROWTYPE;
 d j11_private.deliveries%ROWTYPE; ok boolean:=true; expected_workshop name; st text; t timestamptz;
BEGIN
 IF session_user<>'j11_dispatcher' OR current_database()<>'panokit_j03_industrial_lab'
 OR current_setting('transaction_isolation')<>'read committed' OR current_setting('server_version_num')::int<>170012
 OR host(inet_server_addr()) IS DISTINCT FROM '127.0.0.1' THEN RAISE EXCEPTION 'denied' USING ERRCODE='42501'; END IF;
 SELECT * INTO i FROM j11_private.intents WHERE intent_id=p_intent;
 IF NOT FOUND THEN RETURN 'unknown'; END IF;
 SELECT * INTO STRICT e FROM j11_private.events WHERE event_id=i.event_id;
 -- Lock source before fixture and intent. All J08 mutations lock case first.
 IF i.role_kind='workshop' THEN
  SELECT workshop INTO expected_workshop FROM j11_private.consent_fixtures WHERE receipt_id=e.receipt_id AND recipient_ref=i.recipient_ref;
 END IF;
 IF e.source_namespace LIKE 'j08.%' THEN
  ok:=j08_private.j11_current(e.aggregate_id,e.aggregate_version,e.event_type,e.source_id,e.receipt_id,expected_workshop);
 END IF;
 IF i.role_kind='admin' THEN ok:=j10_private.j11_admin_active(i.recipient_ref) AND ok; END IF;
 PERFORM 1 FROM j11_private.events WHERE event_id=e.event_id FOR UPDATE;
 SELECT * INTO r FROM j11_private.consent_fixtures WHERE receipt_id=e.receipt_id AND recipient_ref=i.recipient_ref FOR SHARE;
 IF NOT FOUND OR NOT r.active OR r.role_kind<>i.role_kind OR (i.role_kind='workshop' AND (expected_workshop IS NULL OR r.workshop IS DISTINCT FROM expected_workshop)) THEN ok:=false; END IF;
 SELECT * INTO STRICT i FROM j11_private.intents WHERE intent_id=p_intent FOR UPDATE;
 IF i.state<>'PENDING' THEN RETURN i.state; END IF;
 SELECT * INTO STRICT d FROM j11_private.deliveries WHERE intent_id=p_intent FOR UPDATE;
 t:=clock_timestamp();
 IF NOT coalesce(ok,false) OR i.expires_at<=t OR EXISTS(SELECT 1 FROM j11_private.audit WHERE event_id=e.event_id AND reason='CONFLICT') THEN st:='CANCELLED_STALE';
 ELSIF (d.channel='WHATSAPP_FAKE' AND NOT r.whatsapp_opt_in) OR (d.channel='SMS_FAKE' AND NOT r.sms_admissible) THEN st:='SUPPRESSED';
 ELSE st:='SIMULATED_ACCEPTED';
  INSERT INTO j11_private.attempts VALUES(p_intent,d.channel,t);
  INSERT INTO j11_private.fake_receipts(intent_id,accepted_at) VALUES(p_intent,t);
 END IF;
 UPDATE j11_private.intents SET state=st WHERE intent_id=p_intent;
 UPDATE j11_private.deliveries SET state=st WHERE intent_id=p_intent;
 INSERT INTO j11_private.audit(event_id,intent_id,reason) VALUES(e.event_id,p_intent,st);
 RETURN st;
END $$;
CREATE FUNCTION j11_private.read_mine() RETURNS TABLE(intent_id text,event_type text,state text)
LANGUAGE sql SECURITY DEFINER SET search_path=pg_catalog,j11_private AS $$
 SELECT i.intent_id,e.event_type,CASE WHEN r.role_kind='admin' THEN i.state ELSE NULL::text END FROM j11_private.intents i JOIN j11_private.events e USING(event_id)
 JOIN j11_private.consent_fixtures r ON r.receipt_id=e.receipt_id AND r.recipient_ref=i.recipient_ref
 WHERE r.principal=session_user AND r.active AND r.role_kind=i.role_kind
 AND (r.role_kind<>'admin' OR j10_private.j11_admin_active(r.recipient_ref))
 AND (r.role_kind<>'workshop' OR EXISTS(SELECT 1 FROM j08_private.cases c WHERE c.case_id=e.aggregate_id AND c.workshop=r.workshop))
 ORDER BY i.intent_id LIMIT 100
$$;
CREATE FUNCTION j11_private.revoke_fixture(p_receipt uuid,p_recipient uuid,p_active boolean,p_wa boolean,p_sms boolean)
RETURNS boolean LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,j11_private AS $$
BEGIN
 IF session_user<>'j11_fixture_manager' OR p_active IS NULL OR p_wa IS NULL OR p_sms IS NULL THEN RAISE EXCEPTION 'denied' USING ERRCODE='42501'; END IF;
 UPDATE j11_private.consent_fixtures SET active=p_active,whatsapp_opt_in=p_wa,sms_admissible=p_sms WHERE receipt_id=p_receipt AND recipient_ref=p_recipient;
 RETURN FOUND;
END $$;
RESET ROLE;
-- Trigger installation is controlled by the LAB bootstrap, not by runtime roles.
GRANT SELECT(expires_at) ON j08_private.links TO j11_owner;
CREATE TRIGGER j11_capture AFTER INSERT ON j08_private.events FOR EACH ROW EXECUTE FUNCTION j11_private.source_trigger();
CREATE TRIGGER j11_capture AFTER INSERT ON j08_private.link_events FOR EACH ROW EXECUTE FUNCTION j11_private.source_trigger();
CREATE TRIGGER j11_capture AFTER INSERT ON j08_private.bat_decisions FOR EACH ROW EXECUTE FUNCTION j11_private.source_trigger();
CREATE TRIGGER j11_capture AFTER INSERT ON j08_private.bat_expirations FOR EACH ROW EXECUTE FUNCTION j11_private.source_trigger();
CREATE TRIGGER j11_capture AFTER INSERT ON j10_private.commercial_audit FOR EACH ROW EXECUTE FUNCTION j11_private.source_trigger();
REVOKE ALL ON ALL TABLES IN SCHEMA j11_private FROM PUBLIC;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA j11_private FROM PUBLIC;
REVOKE ALL ON ALL FUNCTIONS IN SCHEMA j11_private FROM PUBLIC;
GRANT USAGE ON SCHEMA j11_private TO j11_dispatcher,j11_reconciler,j11_fixture_manager,j11_reader_a,j11_reader_b,j11_reader_admin,j11_reader_workshop;
GRANT EXECUTE ON FUNCTION j11_private.accept_fixture(text) TO j11_dispatcher;
GRANT EXECUTE ON FUNCTION j11_private.reconcile(text,jsonb) TO j11_reconciler;
GRANT EXECUTE ON FUNCTION j11_private.revoke_fixture(uuid,uuid,boolean,boolean,boolean) TO j11_fixture_manager;
GRANT EXECUTE ON FUNCTION j11_private.read_mine() TO j11_reader_a,j11_reader_b,j11_reader_admin,j11_reader_workshop;
COMMIT;
