-- DEV-AUTH / foundation candidate only; DO NOT APPLY.
-- Not a numbered Supabase migration; native session and evidence gates unresolved.
-- Source: main 6f528d593d37623cff80f6ba329d51d70cf834e6.
-- Application only after actual qualification and target check in approved DEV.
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';
DO $preflight$
BEGIN
  IF to_regnamespace('panokit_industrial_private') IS NOT NULL OR
     EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE rolname = 'panokit_industrial_runtime_dev') THEN
    RAISE EXCEPTION 'DEV-AUTH: unexpected existing schema or role';
  END IF;
END
$preflight$;
-- R2: assertions only; not a migration authorization.
DO $r2_context$
BEGIN
  IF current_setting('server_version_num')::integer / 10000 <> 17 THEN
    RAISE EXCEPTION 'MIG-01 R2: PostgreSQL major version must be 17';
  END IF;
  IF (SELECT count(*) FROM pg_catalog.pg_roles
      WHERE rolname IN ('anon','authenticated','service_role')) <> 3 THEN
    RAISE EXCEPTION 'MIG-01 R2: required API roles absent';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_default_acl
      WHERE defaclrole = current_user::regrole AND defaclnamespace = 0) THEN
    RAISE EXCEPTION 'MIG-01 R2: executor has global default ACL; review required';
  END IF;
  IF current_setting('createrole_self_grant') <> '' THEN
    RAISE EXCEPTION 'MIG-01 R2: unexpected role self-grant setting';
  END IF;
END
$r2_context$;

-- R3: transient recovery baseline; no secret values or Auth payloads exported.
-- Requires the existing DEV shapes; missing relations fail closed.
CREATE TEMP VIEW panokit_r3_snapshot AS
WITH protected AS (
 SELECT jsonb_build_array('schema',nspname,nspowner,nspacl::text) AS item
 FROM pg_namespace WHERE nspname IN ('panokit_private','auth','storage')
 UNION ALL SELECT jsonb_build_array('relation',n.nspname,c.relname,c.relkind,c.relowner,c.relacl::text,c.relrowsecurity,c.relforcerowsecurity)
 FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ('panokit_private','auth','storage')
 UNION ALL SELECT jsonb_build_array('column',n.nspname,c.relname,a.attnum,a.attname,format_type(a.atttypid,a.atttypmod),a.attnotnull,a.attacl::text,pg_get_expr(d.adbin,d.adrelid))
 FROM pg_attribute a JOIN pg_class c ON c.oid=a.attrelid JOIN pg_namespace n ON n.oid=c.relnamespace
 LEFT JOIN pg_attrdef d ON d.adrelid=c.oid AND d.adnum=a.attnum
 WHERE n.nspname IN ('panokit_private','auth','storage') AND a.attnum>0 AND NOT a.attisdropped
 UNION ALL SELECT jsonb_build_array('constraint',n.nspname,c.relname,k.conname,pg_get_constraintdef(k.oid))
 FROM pg_constraint k JOIN pg_class c ON c.oid=k.conrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ('panokit_private','auth','storage')
 UNION ALL SELECT jsonb_build_array('index',schemaname,tablename,indexname,indexdef)
 FROM pg_indexes WHERE schemaname IN ('panokit_private','auth','storage')
 UNION ALL SELECT jsonb_build_array('policy',n.nspname,c.relname,p.polname,p.polcmd,p.polpermissive,p.polroles::text,pg_get_expr(p.polqual,p.polrelid),pg_get_expr(p.polwithcheck,p.polrelid))
 FROM pg_policy p JOIN pg_class c ON c.oid=p.polrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ('panokit_private','auth','storage')
 UNION ALL SELECT jsonb_build_array('function',n.nspname,p.proname,pg_get_function_identity_arguments(p.oid),p.proowner,p.proacl::text,p.prosecdef,p.proconfig::text,CASE WHEN n.nspname='panokit_private' AND p.prokind='f' THEN pg_get_functiondef(p.oid) END)
 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname IN ('panokit_private','auth','storage')
 UNION ALL SELECT jsonb_build_array('trigger',n.nspname,c.relname,t.tgname,t.tgenabled,pg_get_triggerdef(t.oid))
 FROM pg_trigger t JOIN pg_class c ON c.oid=t.tgrelid JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname IN ('panokit_private','auth','storage')
 UNION ALL SELECT jsonb_build_array('event_trigger',evtname,evtevent,evtenabled,evttags,evtfoid) FROM pg_event_trigger
 UNION ALL SELECT jsonb_build_array('role',rolname,rolcanlogin,rolsuper,rolbypassrls,rolcreaterole,rolcreatedb,rolreplication,rolinherit,rolconnlimit)
 FROM pg_roles WHERE rolname IN ('panokit_preflight','pk_fiche_r1_reader','anon','authenticated','service_role')
 UNION ALL SELECT jsonb_build_array('membership',roleid,member,grantor,admin_option,inherit_option,set_option)
 FROM pg_auth_members WHERE roleid IN (SELECT oid FROM pg_roles WHERE rolname IN ('panokit_preflight','pk_fiche_r1_reader','anon','authenticated','service_role')) OR member IN (SELECT oid FROM pg_roles WHERE rolname IN ('panokit_preflight','pk_fiche_r1_reader','anon','authenticated','service_role'))
 UNION ALL SELECT jsonb_build_array('dossier',to_jsonb(d)) FROM panokit_private.fiche_document_dossiers d
 UNION ALL SELECT jsonb_build_array('assignment',to_jsonb(a)) FROM panokit_private.fiche_document_assignments a
 UNION ALL SELECT jsonb_build_array('auth_user',id) FROM auth.users
 UNION ALL SELECT jsonb_build_array('auth_identity',id) FROM auth.identities
 UNION ALL SELECT jsonb_build_array('auth_session',id) FROM auth.sessions
 UNION ALL SELECT jsonb_build_array('bucket',id) FROM storage.buckets
 UNION ALL SELECT jsonb_build_array('object',id) FROM storage.objects
 UNION ALL SELECT jsonb_build_array('refresh_count',count(*)) FROM auth.refresh_tokens
 UNION ALL SELECT jsonb_build_array('mfa_count',count(*)) FROM auth.mfa_factors
)
SELECT encode(sha256(convert_to(jsonb_agg(item ORDER BY item::text)::text,'UTF8')),'hex') AS digest FROM protected;
CREATE TEMP TABLE panokit_r3_before ON COMMIT DROP AS SELECT digest FROM pg_temp.panokit_r3_snapshot;

CREATE SCHEMA panokit_industrial_private;
REVOKE ALL ON SCHEMA panokit_industrial_private FROM PUBLIC;
CREATE TABLE panokit_industrial_private.industrial_dossiers (
 format_id text PRIMARY KEY CHECK(format_id ~ '^[a-z0-9][a-z0-9-]{0,63}$'),
 sequence integer NOT NULL DEFAULT 0 CHECK(sequence BETWEEN 0 AND 4096),
 revision integer NOT NULL DEFAULT 0 CHECK(revision BETWEEN 0 AND 1024 AND revision<=sequence),
 state text CHECK(state IN ('draft','submitted','approved','rejected','withdrawn')),
 CHECK((sequence=0 AND revision=0 AND state IS NULL) OR (sequence>0 AND revision>0 AND state IS NOT NULL))
);
CREATE TABLE panokit_industrial_private.industrial_assignments (
 format_id text NOT NULL REFERENCES panokit_industrial_private.industrial_dossiers(format_id),
 actor_id uuid NOT NULL,
 responsibility text NOT NULL CHECK(responsibility IN ('contributor','controller','approver','revoker')),
 capabilities text[] NOT NULL DEFAULT '{}'
 CHECK(array_position(capabilities,NULL) IS NULL AND capabilities <@ ARRAY['replace_technical','replace_commercial','replace_evidence','submit','review','approve','reject','withdraw','read_summary','read_technical','read_commercial','read_evidence','read_history']::text[]),
 version integer NOT NULL DEFAULT 1 CHECK(version>0),
 revoked_at timestamptz,
 PRIMARY KEY(format_id,actor_id)
);
CREATE TABLE panokit_industrial_private.industrial_revisions (
 format_id text NOT NULL REFERENCES panokit_industrial_private.industrial_dossiers(format_id),
 revision integer NOT NULL CHECK(revision BETWEEN 1 AND 1024),
 draft jsonb NOT NULL CHECK(jsonb_typeof(draft)='object'),
 draft_digest text NOT NULL CHECK(draft_digest ~ '^[a-f0-9]{64}$'),
 author uuid NOT NULL,
 contributors uuid[] NOT NULL CHECK(cardinality(contributors)>0 AND array_position(contributors,NULL) IS NULL AND author=ANY(contributors)),
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(format_id,revision)
);
CREATE TABLE panokit_industrial_private.industrial_events (
 format_id text NOT NULL, sequence integer NOT NULL CHECK(sequence BETWEEN 1 AND 4096),
 revision integer NOT NULL CHECK(revision BETWEEN 1 AND 1024 AND revision<=sequence),
 state text NOT NULL CHECK(state IN ('draft','submitted','approved','rejected','withdrawn')),
 actor_id uuid NOT NULL, legacy_digest text CHECK(legacy_digest ~ '^[a-f0-9]{64}$'),
 digest text CHECK(digest ~ '^[a-f0-9]{64}$'), proof_ref text, reason text,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(format_id,sequence),
 FOREIGN KEY(format_id,revision) REFERENCES panokit_industrial_private.industrial_revisions(format_id,revision),
 CHECK((state='draft' AND legacy_digest IS NULL AND digest IS NULL) OR (state<>'draft' AND legacy_digest IS NOT NULL AND digest IS NOT NULL)),
 CHECK((state='approved')=(proof_ref IS NOT NULL)),
 CHECK((state IN ('rejected','withdrawn'))=(reason IS NOT NULL))
);
CREATE TABLE panokit_industrial_private.industrial_reviews (
 format_id text NOT NULL, review_id bigint GENERATED ALWAYS AS IDENTITY,
 revision integer NOT NULL, controller uuid NOT NULL,
 event_sequence integer NOT NULL CHECK(event_sequence BETWEEN 1 AND 4096),
 legacy_digest text NOT NULL CHECK(legacy_digest ~ '^[a-f0-9]{64}$'),
 digest text NOT NULL CHECK(digest ~ '^[a-f0-9]{64}$'),
 decision text NOT NULL CHECK(decision IN ('positive','correction')),
 reason text, created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(format_id,review_id),
 UNIQUE(format_id,event_sequence),
 FOREIGN KEY(format_id,event_sequence) REFERENCES panokit_industrial_private.industrial_events(format_id,sequence),
 FOREIGN KEY(format_id,revision) REFERENCES panokit_industrial_private.industrial_revisions(format_id,revision),
 CHECK((decision='correction' AND reason IS NOT NULL AND length(reason)>0) OR (decision='positive' AND reason IS NULL))
);
CREATE TABLE panokit_industrial_private.industrial_receipts (
 actor_id uuid NOT NULL, format_id text NOT NULL,
 command_id text NOT NULL CHECK(command_id ~ '^[a-zA-Z0-9_-]{16,64}$'),
 fingerprint text NOT NULL CHECK(fingerprint ~ '^[a-f0-9]{64}$'),
 event_sequence integer NOT NULL, PRIMARY KEY(actor_id,format_id,command_id),
 UNIQUE(format_id,event_sequence),
 FOREIGN KEY(format_id,event_sequence) REFERENCES panokit_industrial_private.industrial_events(format_id,sequence)
);
ALTER TABLE panokit_industrial_private.industrial_dossiers ENABLE ROW LEVEL SECURITY;
ALTER TABLE panokit_industrial_private.industrial_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE panokit_industrial_private.industrial_revisions ENABLE ROW LEVEL SECURITY;
ALTER TABLE panokit_industrial_private.industrial_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE panokit_industrial_private.industrial_reviews ENABLE ROW LEVEL SECURITY;
ALTER TABLE panokit_industrial_private.industrial_receipts ENABLE ROW LEVEL SECURITY;
ALTER TABLE panokit_industrial_private.industrial_dossiers FORCE ROW LEVEL SECURITY;
ALTER TABLE panokit_industrial_private.industrial_assignments FORCE ROW LEVEL SECURITY;
ALTER TABLE panokit_industrial_private.industrial_revisions FORCE ROW LEVEL SECURITY;
ALTER TABLE panokit_industrial_private.industrial_events FORCE ROW LEVEL SECURITY;
ALTER TABLE panokit_industrial_private.industrial_reviews FORCE ROW LEVEL SECURITY;
ALTER TABLE panokit_industrial_private.industrial_receipts FORCE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA panokit_industrial_private FROM PUBLIC;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA panokit_industrial_private FROM PUBLIC;

-- Dedicated capability role, deliberately inert. No LOGIN, membership or credentials.
CREATE ROLE panokit_industrial_runtime_dev NOLOGIN NOINHERIT NOSUPERUSER NOCREATEDB NOCREATEROLE NOREPLICATION NOBYPASSRLS;
REVOKE ALL ON SCHEMA panokit_industrial_private FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL TABLES IN SCHEMA panokit_industrial_private FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON ALL SEQUENCES IN SCHEMA panokit_industrial_private FROM PUBLIC, anon, authenticated, service_role;
GRANT USAGE ON SCHEMA panokit_industrial_private TO panokit_industrial_runtime_dev;

GRANT SELECT (format_id, sequence, revision, state) ON panokit_industrial_private.industrial_dossiers TO panokit_industrial_runtime_dev;
CREATE POLICY runtime_select ON panokit_industrial_private.industrial_dossiers FOR SELECT TO panokit_industrial_runtime_dev USING (true);
GRANT SELECT (format_id, actor_id, responsibility, capabilities, revoked_at, version) ON panokit_industrial_private.industrial_assignments TO panokit_industrial_runtime_dev;
CREATE POLICY runtime_select ON panokit_industrial_private.industrial_assignments FOR SELECT TO panokit_industrial_runtime_dev USING (true);
GRANT SELECT (format_id, revision, draft, draft_digest, contributors) ON panokit_industrial_private.industrial_revisions TO panokit_industrial_runtime_dev;
CREATE POLICY runtime_select ON panokit_industrial_private.industrial_revisions FOR SELECT TO panokit_industrial_runtime_dev USING (true);
GRANT INSERT (format_id, revision, draft, draft_digest, author, contributors) ON panokit_industrial_private.industrial_revisions TO panokit_industrial_runtime_dev;
CREATE POLICY runtime_append ON panokit_industrial_private.industrial_revisions FOR INSERT TO panokit_industrial_runtime_dev WITH CHECK (true);
GRANT SELECT (format_id, sequence, revision, state, actor_id, legacy_digest, digest) ON panokit_industrial_private.industrial_events TO panokit_industrial_runtime_dev;
CREATE POLICY runtime_select ON panokit_industrial_private.industrial_events FOR SELECT TO panokit_industrial_runtime_dev USING (true);
GRANT INSERT (format_id, sequence, revision, state, actor_id, legacy_digest, digest, proof_ref, reason) ON panokit_industrial_private.industrial_events TO panokit_industrial_runtime_dev;
CREATE POLICY runtime_append ON panokit_industrial_private.industrial_events FOR INSERT TO panokit_industrial_runtime_dev WITH CHECK (true);
GRANT SELECT (format_id, review_id, revision, controller, event_sequence, legacy_digest, digest, decision, reason) ON panokit_industrial_private.industrial_reviews TO panokit_industrial_runtime_dev;
CREATE POLICY runtime_select ON panokit_industrial_private.industrial_reviews FOR SELECT TO panokit_industrial_runtime_dev USING (true);
GRANT INSERT (format_id, revision, controller, event_sequence, legacy_digest, digest, decision, reason) ON panokit_industrial_private.industrial_reviews TO panokit_industrial_runtime_dev;
CREATE POLICY runtime_append ON panokit_industrial_private.industrial_reviews FOR INSERT TO panokit_industrial_runtime_dev WITH CHECK (true);
GRANT SELECT (actor_id, format_id, command_id, fingerprint, event_sequence) ON panokit_industrial_private.industrial_receipts TO panokit_industrial_runtime_dev;
CREATE POLICY runtime_select ON panokit_industrial_private.industrial_receipts FOR SELECT TO panokit_industrial_runtime_dev USING (true);
GRANT INSERT (actor_id, format_id, command_id, fingerprint, event_sequence) ON panokit_industrial_private.industrial_receipts TO panokit_industrial_runtime_dev;
CREATE POLICY runtime_append ON panokit_industrial_private.industrial_receipts FOR INSERT TO panokit_industrial_runtime_dev WITH CHECK (true);
-- Backend pointer updates only. Business CAS and authorization remain in the existing port.
GRANT UPDATE (sequence, revision, state) ON panokit_industrial_private.industrial_dossiers TO panokit_industrial_runtime_dev;
CREATE POLICY runtime_pointer ON panokit_industrial_private.industrial_dossiers FOR UPDATE TO panokit_industrial_runtime_dev USING (true) WITH CHECK (true);
-- PostgreSQL 17 requires UPDATE on >= 1 column for FOR SHARE. The existing port
-- locks assignments; allow lock visibility but forbid actual writes even if a
-- future permissive UPDATE policy is added. No membership is installed here.
GRANT UPDATE (version) ON panokit_industrial_private.industrial_assignments TO panokit_industrial_runtime_dev;
CREATE POLICY runtime_lock_assignment ON panokit_industrial_private.industrial_assignments FOR UPDATE TO panokit_industrial_runtime_dev USING (true) WITH CHECK (false);
CREATE POLICY runtime_never_change_assignment ON panokit_industrial_private.industrial_assignments AS RESTRICTIVE FOR UPDATE TO panokit_industrial_runtime_dev USING (true) WITH CHECK (false);
-- Independent immutable proof source is not installed. Keep decisions that
-- depend on approved evidence explicitly unavailable at the database boundary.
CREATE POLICY runtime_no_unverified_approval ON panokit_industrial_private.industrial_events AS RESTRICTIVE FOR INSERT TO panokit_industrial_runtime_dev WITH CHECK (state NOT IN ('approved','withdrawn'));
CREATE POLICY runtime_no_unverified_pointer ON panokit_industrial_private.industrial_dossiers AS RESTRICTIVE FOR UPDATE TO panokit_industrial_runtime_dev USING (true) WITH CHECK (state NOT IN ('approved','withdrawn'));
-- No auth/storage grants, provisioning, seed, route, user, proof issuer or login.
-- No explicit sequence grant: generated identity must be qualified with the real runtime role.
-- R2: fail closed before COMMIT; no extra grants or business DDL.
DO $r2_assert$
DECLARE
  ns oid := 'panokit_industrial_private'::regnamespace;
  rr oid := 'panokit_industrial_runtime_dev'::regrole;
  actor oid := current_user::regrole;
  t text;
  r text;
BEGIN
  IF (SELECT count(*) FROM pg_catalog.pg_class WHERE relnamespace=ns AND relkind='r') <> 6
     OR (SELECT count(*) FROM pg_catalog.pg_class WHERE relnamespace=ns AND relkind='r' AND relrowsecurity AND relforcerowsecurity) <> 6
     OR EXISTS (SELECT 1 FROM pg_catalog.pg_class WHERE relnamespace=ns AND relkind NOT IN ('r','i','S')) THEN
    RAISE EXCEPTION 'MIG-01 R2: unexpected relations or RLS';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_roles WHERE oid=rr AND
       (rolcanlogin OR rolinherit OR rolsuper OR rolcreatedb OR rolcreaterole OR rolreplication OR rolbypassrls)) THEN
    RAISE EXCEPTION 'MIG-01 R2: runtime role not inert';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_auth_members WHERE
       member=rr OR (roleid=rr AND NOT (member=actor AND admin_option AND NOT inherit_option AND NOT set_option))) THEN
    RAISE EXCEPTION 'MIG-01 R2: unexpected runtime membership';
  END IF;
  IF NOT has_schema_privilege(rr,ns,'USAGE') OR has_schema_privilege(rr,ns,'CREATE') OR
     EXISTS (SELECT 1 FROM pg_catalog.pg_namespace n CROSS JOIN LATERAL aclexplode(n.nspacl) a
       WHERE n.oid=ns AND a.grantee<>n.nspowner AND NOT (a.grantee=rr AND a.privilege_type='USAGE' AND NOT a.is_grantable)) THEN
    RAISE EXCEPTION 'MIG-01 R2: unexpected schema ACL';
  END IF;
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_class c CROSS JOIN LATERAL aclexplode(c.relacl) a
      WHERE c.relnamespace=ns AND a.grantee<>c.relowner) THEN
    RAISE EXCEPTION 'MIG-01 R2: unexpected relation-level grant';
  END IF;
  IF EXISTS (
    WITH expected(tbl,col,priv) AS (VALUES
      ('industrial_assignments', 'actor_id', 'SELECT'),
      ('industrial_assignments', 'capabilities', 'SELECT'),
      ('industrial_assignments', 'format_id', 'SELECT'),
      ('industrial_assignments', 'responsibility', 'SELECT'),
      ('industrial_assignments', 'revoked_at', 'SELECT'),
      ('industrial_assignments', 'version', 'SELECT'),
      ('industrial_assignments', 'version', 'UPDATE'),
      ('industrial_dossiers', 'format_id', 'SELECT'),
      ('industrial_dossiers', 'revision', 'SELECT'),
      ('industrial_dossiers', 'revision', 'UPDATE'),
      ('industrial_dossiers', 'sequence', 'SELECT'),
      ('industrial_dossiers', 'sequence', 'UPDATE'),
      ('industrial_dossiers', 'state', 'SELECT'),
      ('industrial_dossiers', 'state', 'UPDATE'),
      ('industrial_events', 'actor_id', 'INSERT'),
      ('industrial_events', 'actor_id', 'SELECT'),
      ('industrial_events', 'digest', 'INSERT'),
      ('industrial_events', 'digest', 'SELECT'),
      ('industrial_events', 'format_id', 'INSERT'),
      ('industrial_events', 'format_id', 'SELECT'),
      ('industrial_events', 'legacy_digest', 'INSERT'),
      ('industrial_events', 'legacy_digest', 'SELECT'),
      ('industrial_events', 'proof_ref', 'INSERT'),
      ('industrial_events', 'reason', 'INSERT'),
      ('industrial_events', 'revision', 'INSERT'),
      ('industrial_events', 'revision', 'SELECT'),
      ('industrial_events', 'sequence', 'INSERT'),
      ('industrial_events', 'sequence', 'SELECT'),
      ('industrial_events', 'state', 'INSERT'),
      ('industrial_events', 'state', 'SELECT'),
      ('industrial_receipts', 'actor_id', 'INSERT'),
      ('industrial_receipts', 'actor_id', 'SELECT'),
      ('industrial_receipts', 'command_id', 'INSERT'),
      ('industrial_receipts', 'command_id', 'SELECT'),
      ('industrial_receipts', 'event_sequence', 'INSERT'),
      ('industrial_receipts', 'event_sequence', 'SELECT'),
      ('industrial_receipts', 'fingerprint', 'INSERT'),
      ('industrial_receipts', 'fingerprint', 'SELECT'),
      ('industrial_receipts', 'format_id', 'INSERT'),
      ('industrial_receipts', 'format_id', 'SELECT'),
      ('industrial_reviews', 'controller', 'INSERT'),
      ('industrial_reviews', 'controller', 'SELECT'),
      ('industrial_reviews', 'decision', 'INSERT'),
      ('industrial_reviews', 'decision', 'SELECT'),
      ('industrial_reviews', 'digest', 'INSERT'),
      ('industrial_reviews', 'digest', 'SELECT'),
      ('industrial_reviews', 'event_sequence', 'INSERT'),
      ('industrial_reviews', 'event_sequence', 'SELECT'),
      ('industrial_reviews', 'format_id', 'INSERT'),
      ('industrial_reviews', 'format_id', 'SELECT'),
      ('industrial_reviews', 'legacy_digest', 'INSERT'),
      ('industrial_reviews', 'legacy_digest', 'SELECT'),
      ('industrial_reviews', 'reason', 'INSERT'),
      ('industrial_reviews', 'reason', 'SELECT'),
      ('industrial_reviews', 'review_id', 'SELECT'),
      ('industrial_reviews', 'revision', 'INSERT'),
      ('industrial_reviews', 'revision', 'SELECT'),
      ('industrial_revisions', 'author', 'INSERT'),
      ('industrial_revisions', 'contributors', 'INSERT'),
      ('industrial_revisions', 'contributors', 'SELECT'),
      ('industrial_revisions', 'draft', 'INSERT'),
      ('industrial_revisions', 'draft', 'SELECT'),
      ('industrial_revisions', 'draft_digest', 'INSERT'),
      ('industrial_revisions', 'draft_digest', 'SELECT'),
      ('industrial_revisions', 'format_id', 'INSERT'),
      ('industrial_revisions', 'format_id', 'SELECT'),
      ('industrial_revisions', 'revision', 'INSERT'),
      ('industrial_revisions', 'revision', 'SELECT')
    ), actual AS (
      SELECT c.relname::text, at.attname::text, a.privilege_type
      FROM pg_catalog.pg_class c JOIN pg_catalog.pg_attribute at ON at.attrelid=c.oid
      CROSS JOIN LATERAL aclexplode(at.attacl) a
      WHERE c.relnamespace=ns AND at.attnum>0 AND NOT at.attisdropped
        AND a.grantee=rr AND NOT a.is_grantable
    ), mismatch AS (
      (SELECT * FROM expected EXCEPT SELECT * FROM actual)
      UNION ALL (SELECT * FROM actual EXCEPT SELECT * FROM expected)
    ) SELECT 1 FROM mismatch
  ) OR EXISTS (SELECT 1 FROM pg_catalog.pg_class c JOIN pg_catalog.pg_attribute at ON at.attrelid=c.oid
      CROSS JOIN LATERAL aclexplode(at.attacl) a WHERE c.relnamespace=ns AND (a.grantee<>rr OR a.is_grantable)) THEN
    RAISE EXCEPTION 'MIG-01 R2: column ACL mismatch';
  END IF;
  IF (SELECT count(*) FROM pg_catalog.pg_policy p JOIN pg_catalog.pg_class c ON c.oid=p.polrelid WHERE c.relnamespace=ns) <> 15 OR EXISTS (
      WITH expected(tbl,policy,cmd,permissive) AS (VALUES
      ('industrial_assignments', 'runtime_lock_assignment', 'w', true),
      ('industrial_assignments', 'runtime_never_change_assignment', 'w', false),
      ('industrial_assignments', 'runtime_select', 'r', true),
      ('industrial_dossiers', 'runtime_no_unverified_pointer', 'w', false),
      ('industrial_dossiers', 'runtime_pointer', 'w', true),
      ('industrial_dossiers', 'runtime_select', 'r', true),
      ('industrial_events', 'runtime_append', 'a', true),
      ('industrial_events', 'runtime_no_unverified_approval', 'a', false),
      ('industrial_events', 'runtime_select', 'r', true),
      ('industrial_receipts', 'runtime_append', 'a', true),
      ('industrial_receipts', 'runtime_select', 'r', true),
      ('industrial_reviews', 'runtime_append', 'a', true),
      ('industrial_reviews', 'runtime_select', 'r', true),
      ('industrial_revisions', 'runtime_append', 'a', true),
      ('industrial_revisions', 'runtime_select', 'r', true)
      ), actual AS (
        SELECT c.relname::text,p.polname::text,p.polcmd::text,p.polpermissive
        FROM pg_catalog.pg_policy p JOIN pg_catalog.pg_class c ON c.oid=p.polrelid
        WHERE c.relnamespace=ns AND p.polroles=ARRAY[rr]
      ), mismatch AS (
        (SELECT * FROM expected EXCEPT SELECT * FROM actual)
        UNION ALL (SELECT * FROM actual EXCEPT SELECT * FROM expected)
      ) SELECT 1 FROM mismatch
  ) THEN RAISE EXCEPTION 'MIG-01 R2: policy inventory mismatch'; END IF;
  FOR r IN SELECT rolname FROM pg_catalog.pg_roles WHERE rolname IN ('anon','authenticated','service_role','panokit_preflight') LOOP
    IF has_schema_privilege(r,ns,'USAGE,CREATE') OR pg_has_role(r,rr,'MEMBER') THEN
      RAISE EXCEPTION 'MIG-01 R2: unexpected API/preflight schema access or membership';
    END IF;
    FOR t IN SELECT c.oid::text FROM pg_catalog.pg_class c WHERE c.relnamespace=ns AND c.relkind='r' LOOP
      IF has_any_column_privilege(r,t::oid,'SELECT,INSERT,UPDATE,REFERENCES') OR
         has_table_privilege(r,t::oid,'DELETE,TRUNCATE,TRIGGER') THEN
        RAISE EXCEPTION 'MIG-01 R2: unexpected API/preflight relation access';
      END IF;
    END LOOP;
  END LOOP;
  FOR t IN SELECT nspname FROM pg_catalog.pg_namespace WHERE nspname IN ('auth','storage') LOOP
    IF has_schema_privilege(rr,t,'USAGE,CREATE') THEN
      RAISE EXCEPTION 'MIG-01 R2: runtime has Auth/Storage schema access';
    END IF;
  END LOOP;
  IF EXISTS (SELECT 1 FROM pg_catalog.pg_proc WHERE pronamespace=ns) OR EXISTS (
      SELECT 1 FROM pg_catalog.pg_trigger t JOIN pg_catalog.pg_class c ON c.oid=t.tgrelid WHERE c.relnamespace=ns AND NOT t.tgisinternal) THEN
    RAISE EXCEPTION 'MIG-01 R2: unexpected function or trigger';
  END IF;
END
$r2_assert$;

-- R3: compare protected baseline before COMMIT (TEST_ONLY injection anchor).
DO $r3_assert$
DECLARE prior_digest text; current_digest text; t text; n bigint;
BEGIN
 SELECT digest INTO STRICT prior_digest FROM pg_temp.panokit_r3_before;
 SELECT digest INTO STRICT current_digest FROM pg_temp.panokit_r3_snapshot;
 IF prior_digest IS NULL OR current_digest IS DISTINCT FROM prior_digest THEN
   RAISE EXCEPTION 'MIG-01 R3: protected baseline changed';
 END IF;
 FOREACH t IN ARRAY ARRAY['industrial_dossiers','industrial_assignments','industrial_revisions','industrial_events','industrial_reviews','industrial_receipts'] LOOP
   EXECUTE format('SELECT count(*) FROM panokit_industrial_private.%I',t) INTO n;
   IF n<>0 THEN RAISE EXCEPTION 'MIG-01 R3: unexpected seed'; END IF;
 END LOOP;
END
$r3_assert$;
DROP VIEW pg_temp.panokit_r3_snapshot;

COMMIT;
