-- TEST_ONLY: existing disposable PG17 CI harness only, after candidate DDL.
-- Never run on DEV or production. Assumes harness admin fixture principal can bypass RLS.
BEGIN;
INSERT INTO panokit_industrial_private.industrial_dossiers(format_id) VALUES ('test-only-dev-auth');
INSERT INTO panokit_industrial_private.industrial_assignments(format_id,actor_id,responsibility,capabilities)
VALUES ('test-only-dev-auth','11111111-1111-4111-8111-111111111111','contributor',ARRAY['replace_technical']);
DO $check$
DECLARE t text; r text; tbl text;
BEGIN
  IF (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='panokit_industrial_private' AND c.relkind='r' AND c.relrowsecurity AND c.relforcerowsecurity) <> 6 THEN RAISE EXCEPTION 'RLS mismatch'; END IF;
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname='panokit_industrial_runtime_dev' AND (rolcanlogin OR rolbypassrls OR rolsuper OR rolcreaterole OR rolcreatedb OR rolreplication OR rolinherit)) THEN RAISE EXCEPTION 'runtime role unsafe'; END IF;
  FOREACH r IN ARRAY ARRAY['anon','authenticated','service_role'] LOOP
    IF has_schema_privilege(r,'panokit_industrial_private','USAGE') OR pg_has_role(r,'panokit_industrial_runtime_dev','MEMBER') THEN RAISE EXCEPTION 'API role has schema access or membership: %',r; END IF;
    FOREACH t IN ARRAY ARRAY['dossiers','assignments','revisions','events','reviews','receipts'] LOOP
      tbl := 'panokit_industrial_private.industrial_'||t;
      IF has_any_column_privilege(r,tbl,'SELECT,INSERT,UPDATE,REFERENCES') OR has_table_privilege(r,tbl,'DELETE,TRUNCATE,TRIGGER') THEN RAISE EXCEPTION 'API role table grant: % %',r,t; END IF;
    END LOOP;
  END LOOP;
  FOREACH t IN ARRAY ARRAY['revisions','events','reviews','receipts'] LOOP
    tbl := 'panokit_industrial_private.industrial_'||t;
    IF has_any_column_privilege('panokit_industrial_runtime_dev',tbl,'UPDATE') OR has_table_privilege('panokit_industrial_runtime_dev',tbl,'DELETE,TRUNCATE,TRIGGER') THEN RAISE EXCEPTION 'history mutable: %',t; END IF;
  END LOOP;
  IF has_any_column_privilege('panokit_industrial_runtime_dev','auth.users','SELECT,UPDATE,INSERT') OR has_any_column_privilege('panokit_industrial_runtime_dev','auth.sessions','SELECT,UPDATE,INSERT') THEN RAISE EXCEPTION 'unexpected Auth column grants'; END IF;
END $check$;
SET LOCAL ROLE panokit_industrial_runtime_dev;
DO $check$
DECLARE n int;
BEGIN
  SELECT 1 INTO STRICT n FROM panokit_industrial_private.industrial_assignments WHERE format_id='test-only-dev-auth' FOR SHARE;
  SELECT 1 INTO STRICT n FROM panokit_industrial_private.industrial_dossiers WHERE format_id='test-only-dev-auth' FOR UPDATE;
  BEGIN
    UPDATE panokit_industrial_private.industrial_assignments SET version=2 WHERE format_id='test-only-dev-auth';
    RAISE EXCEPTION 'assignment UPDATE unexpectedly succeeded';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    UPDATE panokit_industrial_private.industrial_assignments SET revoked_at=clock_timestamp() WHERE format_id='test-only-dev-auth';
    RAISE EXCEPTION 'assignment revoke unexpectedly succeeded';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  INSERT INTO panokit_industrial_private.industrial_revisions(format_id,revision,draft,draft_digest,author,contributors)
  VALUES ('test-only-dev-auth',1,'{}',repeat('a',64),'11111111-1111-4111-8111-111111111111',ARRAY['11111111-1111-4111-8111-111111111111']::uuid[]) RETURNING revision INTO STRICT n;
  INSERT INTO panokit_industrial_private.industrial_events(format_id,sequence,revision,state,actor_id)
  VALUES ('test-only-dev-auth',1,1,'draft','11111111-1111-4111-8111-111111111111') RETURNING sequence INTO STRICT n;
  UPDATE panokit_industrial_private.industrial_dossiers SET sequence=1,revision=1,state='draft' WHERE format_id='test-only-dev-auth' AND sequence=0 RETURNING sequence INTO STRICT n;
  INSERT INTO panokit_industrial_private.industrial_receipts(actor_id,format_id,command_id,fingerprint,event_sequence)
  VALUES ('11111111-1111-4111-8111-111111111111','test-only-dev-auth','TEST_ONLY_COMMAND_01',repeat('b',64),1) RETURNING event_sequence INTO STRICT n;
  BEGIN
    UPDATE panokit_industrial_private.industrial_dossiers SET state='approved' WHERE format_id='test-only-dev-auth';
    RAISE EXCEPTION 'approval pointer unexpectedly succeeded';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
  BEGIN
    INSERT INTO panokit_industrial_private.industrial_events(format_id,sequence,revision,state,actor_id,legacy_digest,digest,proof_ref)
    VALUES ('test-only-dev-auth',2,1,'approved','11111111-1111-4111-8111-111111111111',repeat('a',64),repeat('b',64),'TEST_ONLY_PROOF');
    RAISE EXCEPTION 'approval event unexpectedly succeeded';
  EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $check$;
RESET ROLE;
ROLLBACK;
-- Extend existing CI with real independent connections for lock and revocation ordering.
