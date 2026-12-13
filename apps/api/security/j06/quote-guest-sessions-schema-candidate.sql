-- MET-15 candidate only; after MET-13 schema. No live migration, role, policy or grant.
BEGIN;
CREATE TABLE panokit_quote_private.guest_sessions (
 session_hash text PRIMARY KEY CHECK(session_hash ~ '^[a-f0-9]{64}$'),
 issued_at timestamptz NOT NULL,
 expires_at timestamptz NOT NULL CHECK(expires_at > issued_at),
 revoked_at timestamptz CHECK(revoked_at >= issued_at)
);
ALTER TABLE panokit_quote_private.guest_sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE panokit_quote_private.guest_sessions FORCE ROW LEVEL SECURITY;
REVOKE ALL ON panokit_quote_private.guest_sessions FROM PUBLIC;
-- Only irreversible revocation is a permitted update; no resurrection or lifetime extension.
CREATE FUNCTION panokit_quote_private.guard_guest_session_update() RETURNS trigger
LANGUAGE plpgsql SET search_path=pg_catalog AS $$
BEGIN
 IF OLD.revoked_at IS NOT NULL OR NEW.revoked_at IS NULL OR
    NEW.session_hash IS DISTINCT FROM OLD.session_hash OR
    NEW.issued_at IS DISTINCT FROM OLD.issued_at OR
    NEW.expires_at IS DISTINCT FROM OLD.expires_at THEN
  RAISE EXCEPTION 'invalid guest session mutation' USING ERRCODE='55000';
 END IF;
 RETURN NEW;
END;
$$;
REVOKE ALL ON FUNCTION panokit_quote_private.guard_guest_session_update() FROM PUBLIC;
CREATE TRIGGER guest_session_update BEFORE UPDATE ON panokit_quote_private.guest_sessions
FOR EACH ROW EXECUTE FUNCTION panokit_quote_private.guard_guest_session_update();
-- Retention/deletion, role provisioning and runtime policy require separate approval.
COMMIT;
