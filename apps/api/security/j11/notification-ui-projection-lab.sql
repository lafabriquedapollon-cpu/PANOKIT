-- D1D: read-only projections of actual LAB sources, installed only in disposable PG17.
BEGIN;
DO $$ BEGIN
 IF current_database()<>'panokit_j03_industrial_lab' OR current_setting('server_version_num')::int<>170012
 OR host(inet_server_addr()) IS DISTINCT FROM '127.0.0.1' THEN RAISE EXCEPTION 'LAB only' USING ERRCODE='42501'; END IF;
END $$;
SET ROLE j08_owner;
CREATE FUNCTION j08_private.j11_client_view(p_receipt uuid,p_session text,p_version bigint) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,j08_private AS $$
DECLARE c j08_private.cases%ROWTYPE; v bigint; st text; opened timestamptz; issued timestamptz; changed timestamptz;
BEGIN
 IF NOT j08_private.matches_source_session(p_receipt,p_session) THEN RETURN NULL; END IF;
 SELECT * INTO c FROM j08_private.cases WHERE receipt_id=p_receipt FOR SHARE;
 IF NOT FOUND OR c.head<1 THEN RETURN NULL; END IF;
 v:=coalesce(p_version,c.head);
 SELECT issued_at INTO issued FROM j08_private.versions WHERE case_id=c.case_id AND version=v;
 IF NOT FOUND THEN RETURN NULL; END IF;
 IF v<c.head THEN
  st:='replaced';SELECT max(recorded_at) INTO changed FROM j08_private.events WHERE case_id=c.case_id AND version=v AND event='superseded';
 ELSE
  SELECT decision,recorded_at INTO st,changed FROM j08_private.bat_decisions WHERE case_id=c.case_id AND version=v AND session_hash=p_session;
  IF NOT FOUND THEN
   IF EXISTS(SELECT 1 FROM j08_private.bat_expirations WHERE case_id=c.case_id AND version=v) THEN
    st:='expired';SELECT recorded_at INTO changed FROM j08_private.bat_expirations WHERE case_id=c.case_id AND version=v;
   ELSIF c.technical='feasible' AND c.technical_version=v AND j08_private.pending(c.case_id,v)
    AND EXISTS(SELECT 1 FROM j08_private.links WHERE case_id=c.case_id AND version=v AND session_hash=p_session AND revoked_at IS NULL AND issued_at<=clock_timestamp() AND expires_at>clock_timestamp()) THEN
    st:='normal';SELECT issued_at INTO changed FROM j08_private.links WHERE case_id=c.case_id AND version=v AND session_hash=p_session AND revoked_at IS NULL;
   ELSIF EXISTS(SELECT 1 FROM j08_private.links WHERE case_id=c.case_id AND version=v AND session_hash=p_session AND revoked_at IS NULL AND expires_at<=clock_timestamp()) THEN
    st:='expired';SELECT expires_at INTO changed FROM j08_private.links WHERE case_id=c.case_id AND version=v AND session_hash=p_session AND revoked_at IS NULL;
   ELSE RETURN NULL; END IF;
  END IF;
 END IF;
 RETURN jsonb_build_object('state',st,'openedAt',c.opened_at,'issuedAt',issued,'changedAt',changed);
END $$;
CREATE FUNCTION j08_private.j11_workshop_view(p_receipt uuid,p_workshop name) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,j08_private AS $$
DECLARE c j08_private.cases%ROWTYPE; st text; d text;
BEGIN
 SELECT * INTO c FROM j08_private.cases WHERE receipt_id=p_receipt AND workshop=p_workshop FOR SHARE;
 IF NOT FOUND THEN RETURN NULL; END IF;
 SELECT decision INTO d FROM j08_private.bat_decisions WHERE case_id=c.case_id AND version=c.head;
 st:=CASE WHEN c.technical='correction' THEN 'correction' WHEN c.technical='infeasible' THEN 'infeasible' WHEN d IS NOT NULL THEN 'normal' ELSE 'review' END;
 RETURN jsonb_build_object('ref','DOS-'||upper(substr(encode(sha256(convert_to(c.case_id::text,'UTF8')),'hex'),1,12)),'state',st,'version',c.head,'decision',d,'manufacturable',false);
END $$;
REVOKE ALL ON FUNCTION j08_private.j11_client_view(uuid,text,bigint),j08_private.j11_workshop_view(uuid,name) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION j08_private.j11_client_view(uuid,text,bigint),j08_private.j11_workshop_view(uuid,name) TO j11_owner;
RESET ROLE;
SET ROLE j11_owner;
CREATE FUNCTION j11_private.ui_read(p_receipt uuid,p_session text,p_version bigint,p_actor uuid) RETURNS jsonb
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,j11_private AS $$
DECLARE payload jsonb; r j11_private.consent_fixtures%ROWTYPE; item jsonb; rows jsonb:='[]'::jsonb;
BEGIN
 IF current_database()<>'panokit_j03_industrial_lab' OR current_setting('server_version_num')::int<>170012
 OR host(inet_server_addr()) IS DISTINCT FROM '127.0.0.1' OR session_user NOT IN ('j11_reader_a','j11_reader_b','j11_reader_admin','j11_reader_workshop')
 THEN RAISE EXCEPTION 'denied' USING ERRCODE='42501'; END IF;
 IF session_user='j11_reader_admin' THEN
  IF p_receipt IS NOT NULL OR p_session IS NOT NULL OR p_version IS NOT NULL OR p_actor IS NULL OR NOT j10_private.j11_admin_active(p_actor) THEN RETURN NULL; END IF;
  IF NOT EXISTS(SELECT 1 FROM j11_private.consent_fixtures WHERE principal=session_user AND recipient_ref=p_actor AND role_kind='admin' AND active) THEN RETURN NULL; END IF;
  SELECT coalesce(jsonb_agg(to_jsonb(x) ORDER BY x."occurredAt" DESC,x.ref),'[]'::jsonb) INTO payload FROM (
   SELECT 'NTF-'||upper(substr(i.intent_id,1,12)) AS ref,e.event_type AS type,i.role_kind AS recipient,i.state,i.active_channel AS channel,
   e.aggregate_version AS version,e.occurred_at AS "occurredAt",
   (SELECT max(a.started_at) FROM j11_private.attempts a WHERE a.intent_id=i.intent_id) AS "lastAttempt",
   'COR-'||upper(substr(encode(sha256(convert_to(e.receipt_id::text,'UTF8')),'hex'),1,12)) AS correlation
   FROM j11_private.intents i JOIN j11_private.events e USING(event_id)
   WHERE EXISTS(SELECT 1 FROM j11_private.consent_fixtures f WHERE f.receipt_id=e.receipt_id AND f.recipient_ref=p_actor AND f.principal=session_user AND f.active AND f.role_kind='admin')
   ORDER BY e.occurred_at DESC,i.intent_id LIMIT 100
  ) x;
  RETURN jsonb_build_object('rows',payload,'bounded',100);
 ELSIF session_user IN ('j11_reader_a','j11_reader_b') THEN
  IF p_receipt IS NULL OR p_session IS NULL OR p_session !~ '^[a-f0-9]{64}$' OR p_actor IS NOT NULL OR (p_version IS NOT NULL AND p_version<1) THEN RETURN NULL; END IF;
  SELECT * INTO r FROM j11_private.consent_fixtures WHERE receipt_id=p_receipt AND principal=session_user AND role_kind='client' AND active;
  IF NOT FOUND THEN RETURN NULL; END IF;
  RETURN j08_private.j11_client_view(p_receipt,p_session,p_version);
 ELSE
  IF p_receipt IS NOT NULL OR p_session IS NOT NULL OR p_version IS NOT NULL OR p_actor IS NOT NULL THEN RETURN NULL; END IF;
  IF NOT EXISTS(SELECT 1 FROM j11_private.consent_fixtures WHERE principal=session_user AND role_kind='workshop' AND active) THEN RETURN NULL; END IF;
  -- One immutable fixture principal for workshop A, never a browser-supplied assignment.
  FOR r IN SELECT * FROM j11_private.consent_fixtures WHERE principal=session_user AND role_kind='workshop' AND active AND workshop='j08_workshop_a' ORDER BY receipt_id LIMIT 100 LOOP
   item:=j08_private.j11_workshop_view(r.receipt_id,r.workshop);
   IF item IS NOT NULL THEN rows:=rows||jsonb_build_array(item); END IF;
  END LOOP;
  RETURN jsonb_build_object('rows',rows,'bounded',100);
 END IF;
END $$;
RESET ROLE;
REVOKE ALL ON FUNCTION j11_private.ui_read(uuid,text,bigint,uuid) FROM PUBLIC;
GRANT EXECUTE ON FUNCTION j11_private.ui_read(uuid,text,bigint,uuid) TO j11_reader_admin,j11_reader_a,j11_reader_b,j11_reader_workshop;
COMMIT;
