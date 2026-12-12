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
COMMIT;
