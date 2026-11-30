-- J10-D1E composition only: actual J07 receipt on the disposable J03/J06/J07 database.
-- No public migration, no automatic conversion into a real sale.
BEGIN;
DO $$ BEGIN
 IF current_database()<>'panokit_j03_industrial_lab' OR current_setting('server_version_num')::int<>170012 OR host(inet_server_addr()) IS DISTINCT FROM '127.0.0.1' THEN RAISE EXCEPTION 'LAB denied' USING ERRCODE='42501'; END IF;
END $$;
GRANT USAGE ON SCHEMA j06_private TO j10_owner;
GRANT SELECT ON j06_private.guest_admissions,j06_private.leases,j06_private.guest_visual_consents,j06_private.guest_visual_archive,j06_private.quotes TO j10_owner;
GRANT REFERENCES(receipt_id) ON j06_private.guest_admissions TO j10_owner;
SET ROLE j10_owner;
ALTER TABLE j10_private.web_intake ADD CONSTRAINT j07_receipt_source FOREIGN KEY(receipt) REFERENCES j06_private.guest_admissions(receipt_id);
CREATE TABLE j10_private.j07_provenance(
 receipt uuid PRIMARY KEY REFERENCES j10_private.web_intake(receipt),
 fingerprint text NOT NULL CHECK(fingerprint ~ '^[a-f0-9]{64}$'),
 visual_version text NOT NULL CHECK(visual_version='lab-config-v1'),
 visual_digest text NOT NULL CHECK(visual_digest ~ '^[a-f0-9]{64}$'),
 consent_at timestamptz NOT NULL
);
CREATE TRIGGER j07_provenance_immutable BEFORE UPDATE OR DELETE OR TRUNCATE ON j10_private.j07_provenance FOR EACH STATEMENT EXECUTE FUNCTION j10_private.reject_ledger_mutation();
CREATE FUNCTION j10_private.register_j07_order(p_hash text,p_receipt uuid,p_session text) RETURNS uuid
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,j10_private AS $$
DECLARE src record; amount bigint; oid uuid;
BEGIN
 IF current_database()<>'panokit_j03_industrial_lab' OR p_receipt IS NULL OR p_session IS NULL OR p_session !~ '^[a-f0-9]{64}$' THEN RAISE EXCEPTION 'denied' USING ERRCODE='42501'; END IF;
 PERFORM j10_private.require_ledger_writer(p_hash);
 PERFORM pg_advisory_xact_lock(hashtextextended(p_receipt::text,711));
 PERFORM j10_private.require_ledger_writer(p_hash);
 SELECT g.fingerprint,v.visual_version,v.visual_digest,v.recorded_at AS consent_at,q.document INTO src
 FROM j06_private.guest_admissions g
 JOIN j06_private.leases l ON l.token_hash=g.token_hash AND l.fingerprint=g.fingerprint
 JOIN j06_private.quotes q ON q.fingerprint=g.fingerprint
 JOIN j06_private.guest_visual_consents v ON v.receipt_id=g.receipt_id AND v.fingerprint=g.fingerprint
 JOIN j06_private.guest_visual_archive a ON a.receipt_id=v.receipt_id AND a.visual_digest=v.visual_digest
 WHERE g.receipt_id=p_receipt AND l.guest_session_hash=p_session AND l.expires_at>clock_timestamp()
 AND l.issued_at<=g.recorded_at AND g.recorded_at<=v.recorded_at AND v.recorded_at<l.expires_at
 AND v.visual_version='lab-config-v1' AND v.statement_version='lab-visual-v1'
 AND encode(sha256(a.svg_bytes),'hex')=v.visual_digest
 AND q.document->>'scope'='LAB' AND q.document->'orderable'='false'::jsonb
 AND q.document->>'fingerprint'=g.fingerprint AND q.document->>'currency'='MAD';
 IF NOT FOUND THEN RAISE EXCEPTION 'unverified receipt' USING ERRCODE='22023'; END IF;
 IF jsonb_typeof(src.document#>'{amounts,totalMinor}') IS DISTINCT FROM 'number'
 OR coalesce(src.document#>>'{amounts,totalMinor}','') !~ '^[1-9][0-9]{0,12}$' THEN RAISE EXCEPTION 'invalid amount' USING ERRCODE='22023'; END IF;
 amount:=(src.document#>>'{amounts,totalMinor}')::bigint;
 IF amount>1000000000000 THEN RAISE EXCEPTION 'invalid amount' USING ERRCODE='22023'; END IF;
 INSERT INTO j10_private.web_intake(receipt,accepted_minor,currency,visual_hash)
 VALUES(p_receipt,amount,'MAD',src.visual_digest) ON CONFLICT(receipt) DO NOTHING;
 INSERT INTO j10_private.j07_provenance(receipt,fingerprint,visual_version,visual_digest,consent_at)
 VALUES(p_receipt,src.fingerprint,src.visual_version,src.visual_digest,src.consent_at) ON CONFLICT(receipt) DO NOTHING;
 IF NOT EXISTS(SELECT 1 FROM j10_private.web_intake i JOIN j10_private.j07_provenance p USING(receipt)
 WHERE i.receipt=p_receipt AND i.accepted_minor=amount AND i.currency='MAD' AND i.visual_hash=src.visual_digest
 AND p.fingerprint=src.fingerprint AND p.visual_version=src.visual_version AND p.visual_digest=src.visual_digest AND p.consent_at=src.consent_at)
 THEN RAISE EXCEPTION 'receipt conflict' USING ERRCODE='22023'; END IF;
 oid:=j10_private.register_web_order(p_hash,p_receipt);
 RETURN oid;
END $$;
REVOKE ALL ON j10_private.j07_provenance FROM PUBLIC;
REVOKE ALL ON FUNCTION j10_private.register_j07_order(text,uuid,text) FROM PUBLIC;
-- Synthetic direct registration is NOT exposed in the composed database.
REVOKE EXECUTE ON FUNCTION j10_private.register_web_order(text,uuid) FROM j10_writer;
GRANT EXECUTE ON FUNCTION j10_private.register_j07_order(text,uuid,text) TO j10_writer;
RESET ROLE;
COMMIT;
