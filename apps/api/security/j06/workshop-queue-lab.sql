-- J09-A1: strictly read-only LAB workshop projection. No LIVE roles.
BEGIN;
DO $$ BEGIN IF current_database()<>'panokit_j03_industrial_lab' THEN RAISE EXCEPTION 'LAB only' USING ERRCODE='42501'; END IF; END $$;
SET ROLE j08_owner;
CREATE FUNCTION j08_private.read_workshop_queue_lab()
RETURNS jsonb LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,j08_private AS $$
DECLARE workshop_role name; result jsonb; n integer;
BEGIN
 IF session_user='j09_reader_a' THEN workshop_role:='j08_workshop_a';
 ELSIF session_user='j09_reader_b' THEN workshop_role:='j08_workshop_b';
 ELSE RAISE EXCEPTION 'denied' USING ERRCODE='42501'; END IF;
 PERFORM j08_private.guard(session_user);
 -- One serializable snapshot, one assigned workshop, no user-supplied scope.
 -- Reject overflow rather than silently produce misleading dashboard counts.
 SELECT count(*) INTO n FROM (SELECT 1 FROM j08_private.cases WHERE workshop=workshop_role LIMIT 101) q;
 IF n>100 THEN RETURN NULL; END IF;
 SELECT COALESCE(jsonb_agg(jsonb_build_object(
  'caseId',c.case_id,'version',c.head,'technical',c.technical,
  'bat',CASE
   WHEN c.head=0 THEN 'draft'
   WHEN c.technical IN ('correction','infeasible') THEN 'replaced'
   WHEN EXISTS(SELECT 1 FROM j08_private.bat_expirations e WHERE e.case_id=c.case_id AND e.version=c.head) THEN 'expired'
   WHEN EXISTS(SELECT 1 FROM j08_private.bat_decisions d WHERE d.case_id=c.case_id AND d.version=c.head AND d.decision='approved') THEN 'approved'
   WHEN EXISTS(SELECT 1 FROM j08_private.bat_decisions d WHERE d.case_id=c.case_id AND d.version=c.head AND d.decision='refused') THEN 'refused'
   WHEN c.technical<>'feasible' THEN 'draft'
   WHEN EXISTS(SELECT 1 FROM j08_private.otp_series s WHERE s.case_id=c.case_id AND s.version=c.head AND s.attempts>=5) THEN 'locked'
   ELSE 'awaiting' END,
  'production','not-released','manufacturable',false) ORDER BY c.case_id),'[]'::jsonb)
 INTO result FROM j08_private.cases c WHERE c.workshop=workshop_role;
 RETURN jsonb_build_object('scope','LAB','manufacturable',false,'cases',result);
END $$;
RESET ROLE;
REVOKE ALL ON FUNCTION j08_private.read_workshop_queue_lab() FROM PUBLIC;
GRANT USAGE ON SCHEMA j08_private TO j09_reader_a,j09_reader_b;
GRANT EXECUTE ON FUNCTION j08_private.read_workshop_queue_lab() TO j09_reader_a,j09_reader_b;
COMMIT;
