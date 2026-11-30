-- Disposable PG17 only; no hosted migration. Executed only by the J10 CI harness.
CREATE SCHEMA auth;
CREATE SCHEMA panokit_private;
CREATE SCHEMA j10_private AUTHORIZATION j10_owner;
REVOKE ALL ON SCHEMA auth,panokit_private,j10_private FROM PUBLIC;
CREATE TABLE auth.users(id uuid PRIMARY KEY,deleted_at timestamptz,banned_until timestamptz);
CREATE TABLE auth.mfa_factors(id uuid PRIMARY KEY,user_id uuid NOT NULL REFERENCES auth.users(id),factor_type text NOT NULL,status text NOT NULL);
CREATE TABLE auth.sessions(id uuid PRIMARY KEY,user_id uuid NOT NULL REFERENCES auth.users(id),not_after timestamptz,aal text NOT NULL,factor_id uuid REFERENCES auth.mfa_factors(id));
CREATE TABLE panokit_private.pricing_admin_acl(user_id uuid PRIMARY KEY REFERENCES auth.users(id),can_view boolean NOT NULL,can_edit boolean NOT NULL,revoked_at timestamptz,CHECK(NOT can_edit OR can_view));
ALTER TABLE panokit_private.pricing_admin_acl ENABLE ROW LEVEL SECURITY;
ALTER TABLE panokit_private.pricing_admin_acl FORCE ROW LEVEL SECURITY;
CREATE POLICY j04_read ON panokit_private.pricing_admin_acl FOR SELECT TO j04_probe USING(true);
GRANT USAGE ON SCHEMA auth,panokit_private TO j04_probe;
GRANT SELECT(id,deleted_at,banned_until) ON auth.users TO j04_probe;
GRANT SELECT(id,user_id,not_after,aal,factor_id) ON auth.sessions TO j04_probe;
GRANT SELECT(id,user_id,factor_type,status) ON auth.mfa_factors TO j04_probe;
GRANT SELECT(user_id,can_view,can_edit,revoked_at) ON panokit_private.pricing_admin_acl TO j04_probe;
SET ROLE j10_owner;
CREATE TABLE j10_private.memberships(actor uuid PRIMARY KEY,kind text NOT NULL CHECK(kind IN ('admin','auditor','sales','factory')),active boolean NOT NULL,can_view boolean NOT NULL,can_export boolean NOT NULL,CHECK(NOT can_export OR can_view));
CREATE TABLE j10_private.sessions(token_hash text PRIMARY KEY CHECK(token_hash ~ '^[a-f0-9]{64}$'),actor uuid NOT NULL REFERENCES j10_private.memberships(actor),expires_at timestamptz NOT NULL,revoked boolean NOT NULL,totp_verified boolean NOT NULL);
CREATE FUNCTION j10_private.authorize_probe(p_hash text,p_scope text) RETURNS boolean
LANGUAGE plpgsql SECURITY DEFINER SET search_path=pg_catalog,j10_private AS $$
DECLARE s j10_private.sessions%ROWTYPE; a j10_private.memberships%ROWTYPE;
BEGIN
 IF session_user <> 'j10_probe' OR current_database() NOT IN ('panokit_j10_security_lab','panokit_j03_industrial_lab') OR
    current_setting('server_version_num')::int <> 170012 OR
    host(inet_server_addr()) IS DISTINCT FROM '127.0.0.1' OR
    p_hash IS NULL OR p_hash !~ '^[a-f0-9]{64}$' OR
    p_scope IS NULL OR p_scope NOT IN ('commercial:view','commercial:export') THEN RETURN false; END IF;
 SELECT * INTO s FROM j10_private.sessions WHERE token_hash=p_hash FOR SHARE;
 IF NOT FOUND OR s.revoked OR s.expires_at<=clock_timestamp() THEN RETURN false; END IF;
 SELECT * INTO a FROM j10_private.memberships WHERE actor=s.actor FOR SHARE;
 IF NOT FOUND OR NOT a.active OR NOT a.can_view OR a.kind NOT IN ('admin','auditor') OR
    s.expires_at<=clock_timestamp() THEN RETURN false; END IF;
 RETURN p_scope='commercial:view' OR (a.can_export AND s.totp_verified);
END $$;
REVOKE ALL ON ALL TABLES IN SCHEMA j10_private FROM PUBLIC;
REVOKE ALL ON FUNCTION j10_private.authorize_probe(text,text) FROM PUBLIC;
GRANT USAGE ON SCHEMA j10_private TO j10_probe;
GRANT EXECUTE ON FUNCTION j10_private.authorize_probe(text,text) TO j10_probe;
RESET ROLE;
