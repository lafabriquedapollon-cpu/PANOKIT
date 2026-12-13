-- MET-13 candidate only. NOT a migration; no live application or role/grant creation.
-- Use only an authorized disposable PostgreSQL test context before human review.
BEGIN;
CREATE SCHEMA panokit_quote_private;
REVOKE ALL ON SCHEMA panokit_quote_private FROM PUBLIC;
CREATE TABLE panokit_quote_private.qualification_quotes (
 session_hash text NOT NULL CHECK(session_hash ~ '^[a-f0-9]{64}$'),
 fingerprint text NOT NULL CHECK(fingerprint ~ '^[a-f0-9]{64}$'),
 document jsonb NOT NULL,
 created_at timestamptz NOT NULL DEFAULT clock_timestamp(),
 PRIMARY KEY(session_hash,fingerprint),
 CHECK(jsonb_typeof(document) = 'object' AND octet_length(document::text) <= 262144),
 CHECK((document->'schemaVersion') IS NOT DISTINCT FROM '1'::jsonb),
 CHECK((document->'sessionHash') IS NOT DISTINCT FROM to_jsonb(session_hash)),
 CHECK(jsonb_typeof(document->'quote') IS NOT DISTINCT FROM 'object'),
 CHECK((document#>'{quote,fingerprint}') IS NOT DISTINCT FROM to_jsonb(fingerprint)),
 CHECK((document#>'{quote,scope}') IS NOT DISTINCT FROM '"qualification"'::jsonb),
 CHECK((document#>'{quote,orderable}') IS NOT DISTINCT FROM 'false'::jsonb),
 CHECK((document#>'{quote,currency}') IS NOT DISTINCT FROM '"MAD"'::jsonb)
);
ALTER TABLE panokit_quote_private.qualification_quotes ENABLE ROW LEVEL SECURITY;
ALTER TABLE panokit_quote_private.qualification_quotes FORCE ROW LEVEL SECURITY;
REVOKE ALL ON ALL TABLES IN SCHEMA panokit_quote_private FROM PUBLIC;
-- Defense in depth against accidental mutation, not protection against privileged DDL.
CREATE FUNCTION panokit_quote_private.reject_quote_mutation() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN RAISE EXCEPTION 'immutable qualification quote' USING ERRCODE='55000'; END;
$$;
REVOKE ALL ON FUNCTION panokit_quote_private.reject_quote_mutation() FROM PUBLIC;
CREATE TRIGGER qualification_quotes_no_mutation BEFORE UPDATE OR DELETE OR TRUNCATE
ON panokit_quote_private.qualification_quotes FOR EACH STATEMENT
EXECUTE FUNCTION panokit_quote_private.reject_quote_mutation();
-- No runtime policy or grant: deny by default until separate authorization and real tests.
COMMIT;
