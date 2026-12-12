-- SCHEMA-01 candidate, NOT a migration. Only the existing disposable CI harness may apply this file.
-- No runtime grants, exposed schema, role creation or service identity. Future access is a distinct approval.
BEGIN;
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
COMMIT;
