-- CANDIDATE ONLY. Never apply to hosted Auth before separate security gate.
-- Requires the qualified DEV-AUTH foundation. No credentials, no login,
-- no grants on auth.*, no SECURITY DEFINER, and no activation statement.
BEGIN;
SET LOCAL lock_timeout = '3s';
SET LOCAL statement_timeout = '30s';
CREATE TABLE panokit_industrial_private.auth_guard_policy (
 singleton boolean PRIMARY KEY DEFAULT true CHECK(singleton),
 enabled boolean NOT NULL DEFAULT false,
 qualified_until timestamptz,
 allow_aal1 boolean NOT NULL DEFAULT false,
 allow_v2 boolean NOT NULL DEFAULT false,
 lock_slot boolean NOT NULL DEFAULT false CHECK(NOT lock_slot),
 CHECK(NOT enabled OR qualified_until IS NOT NULL)
);
CREATE TABLE panokit_industrial_private.auth_guard_users (
 user_id uuid PRIMARY KEY,
 banned_until timestamptz,
 eligible boolean NOT NULL,
 lock_slot boolean NOT NULL DEFAULT false CHECK(NOT lock_slot)
);
CREATE TABLE panokit_industrial_private.auth_guard_sessions (
 session_id uuid PRIMARY KEY,
 user_id uuid NOT NULL,
 aal text,
 not_after timestamptz,
 native_v2 boolean NOT NULL,
 native_mode_known boolean NOT NULL,
 first_party boolean NOT NULL,
 active_v1_count bigint NOT NULL DEFAULT 0 CHECK(active_v1_count>=0),
 lock_slot boolean NOT NULL DEFAULT false CHECK(NOT lock_slot)
);
INSERT INTO panokit_industrial_private.auth_guard_policy(singleton) VALUES(true);
-- All trigger functions execute with the native writer's own privileges. No secrets
-- or raw refresh tokens are copied. Qualified table names and fixed search path.
CREATE FUNCTION panokit_industrial_private.sync_auth_guard_user() RETURNS trigger
 LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $fn$
BEGIN
 IF TG_OP='DELETE' THEN
  DELETE FROM panokit_industrial_private.auth_guard_users WHERE user_id=OLD.id;
  RETURN OLD;
 END IF;
 IF TG_OP='UPDATE' THEN
  IF NEW.id IS DISTINCT FROM OLD.id THEN RAISE EXCEPTION 'auth guard: immutable user id'; END IF;
 END IF;
 INSERT INTO panokit_industrial_private.auth_guard_users(user_id,banned_until,eligible)
 VALUES(NEW.id,NEW.banned_until,NEW.deleted_at IS NULL AND NEW.is_anonymous IS FALSE AND (NEW.email_confirmed_at IS NOT NULL OR NEW.phone_confirmed_at IS NOT NULL))
 ON CONFLICT(user_id) DO UPDATE SET banned_until=EXCLUDED.banned_until,eligible=EXCLUDED.eligible;
 RETURN NEW;
END $fn$;
CREATE FUNCTION panokit_industrial_private.sync_auth_guard_session() RETURNS trigger
 LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $fn$
BEGIN
 IF TG_OP='DELETE' THEN
  DELETE FROM panokit_industrial_private.auth_guard_sessions WHERE session_id=OLD.id;
  RETURN OLD;
 END IF;
 IF TG_OP='UPDATE' THEN
  IF NEW.id IS DISTINCT FROM OLD.id OR NEW.user_id IS DISTINCT FROM OLD.user_id THEN RAISE EXCEPTION 'auth guard: immutable session identity'; END IF;
 END IF;
 INSERT INTO panokit_industrial_private.auth_guard_sessions(session_id,user_id,aal,not_after,native_v2,native_mode_known,first_party)
 VALUES(NEW.id,NEW.user_id,NEW.aal::text,NEW.not_after,NEW.refresh_token_counter IS NOT NULL AND NEW.refresh_token_hmac_key IS NOT NULL,
 (NEW.refresh_token_counter IS NULL)=(NEW.refresh_token_hmac_key IS NULL),NEW.oauth_client_id IS NULL)
 ON CONFLICT(session_id) DO UPDATE SET aal=EXCLUDED.aal,not_after=EXCLUDED.not_after,native_v2=EXCLUDED.native_v2,native_mode_known=EXCLUDED.native_mode_known,first_party=EXCLUDED.first_party;
 RETURN NEW;
END $fn$;
CREATE FUNCTION panokit_industrial_private.sync_auth_guard_refresh() RETURNS trigger
 LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $fn$
DECLARE prior uuid; next_id uuid;
BEGIN
 IF TG_OP IN ('UPDATE','DELETE') THEN
  IF OLD.revoked IS FALSE THEN prior:=OLD.session_id; END IF;
 END IF;
 IF TG_OP IN ('UPDATE','INSERT') THEN
  IF NEW.revoked IS FALSE THEN next_id:=NEW.session_id; END IF;
 END IF;
 IF prior IS DISTINCT FROM next_id THEN
  IF prior IS NOT NULL THEN
   UPDATE panokit_industrial_private.auth_guard_sessions SET active_v1_count=active_v1_count-1 WHERE session_id=prior;
  END IF;
  IF next_id IS NOT NULL THEN
   UPDATE panokit_industrial_private.auth_guard_sessions SET active_v1_count=active_v1_count+1 WHERE session_id=next_id;
  END IF;
 END IF;
 IF TG_OP='DELETE' THEN RETURN OLD; END IF;
 RETURN NEW;
END $fn$;
CREATE FUNCTION panokit_industrial_private.invalidate_auth_guard() RETURNS trigger
 LANGUAGE plpgsql SECURITY INVOKER SET search_path=pg_catalog AS $fn$
BEGIN
 UPDATE panokit_industrial_private.auth_guard_policy SET enabled=false,qualified_until=NULL WHERE singleton;
 RETURN NULL;
END $fn$;
-- CREATE TRIGGER acquires ShareRowExclusiveLock, held through commit. Install all
-- three before taking the baseline. No data is copied before the locks are held.
CREATE TRIGGER panokit_guard_user AFTER INSERT OR UPDATE OR DELETE ON auth.users FOR EACH ROW EXECUTE FUNCTION panokit_industrial_private.sync_auth_guard_user();
CREATE TRIGGER panokit_guard_session AFTER INSERT OR UPDATE OR DELETE ON auth.sessions FOR EACH ROW EXECUTE FUNCTION panokit_industrial_private.sync_auth_guard_session();
CREATE TRIGGER panokit_guard_refresh AFTER INSERT OR UPDATE OR DELETE ON auth.refresh_tokens FOR EACH ROW EXECUTE FUNCTION panokit_industrial_private.sync_auth_guard_refresh();
CREATE TRIGGER panokit_guard_user_truncate AFTER TRUNCATE ON auth.users FOR EACH STATEMENT EXECUTE FUNCTION panokit_industrial_private.invalidate_auth_guard();
CREATE TRIGGER panokit_guard_session_truncate AFTER TRUNCATE ON auth.sessions FOR EACH STATEMENT EXECUTE FUNCTION panokit_industrial_private.invalidate_auth_guard();
CREATE TRIGGER panokit_guard_refresh_truncate AFTER TRUNCATE ON auth.refresh_tokens FOR EACH STATEMENT EXECUTE FUNCTION panokit_industrial_private.invalidate_auth_guard();
INSERT INTO panokit_industrial_private.auth_guard_users(user_id,banned_until,eligible)
 SELECT id,banned_until,deleted_at IS NULL AND is_anonymous IS FALSE AND (email_confirmed_at IS NOT NULL OR phone_confirmed_at IS NOT NULL) FROM auth.users;
INSERT INTO panokit_industrial_private.auth_guard_sessions(session_id,user_id,aal,not_after,native_v2,native_mode_known,first_party,active_v1_count)
 SELECT s.id,s.user_id,s.aal::text,s.not_after,s.refresh_token_counter IS NOT NULL AND s.refresh_token_hmac_key IS NOT NULL,
 (s.refresh_token_counter IS NULL)=(s.refresh_token_hmac_key IS NULL),s.oauth_client_id IS NULL,coalesce(r.n,0)
 FROM auth.sessions s LEFT JOIN (SELECT session_id,count(*) n FROM auth.refresh_tokens WHERE revoked IS FALSE GROUP BY session_id) r ON r.session_id=s.id;
-- The runtime can only read and lock guard rows, not write them. The Auth writer
-- can maintain these specific guard tables and cannot read industrial data via these grants.
GRANT USAGE ON SCHEMA panokit_industrial_private TO supabase_auth_admin;
REVOKE ALL ON FUNCTION panokit_industrial_private.sync_auth_guard_user(),panokit_industrial_private.sync_auth_guard_session(),panokit_industrial_private.sync_auth_guard_refresh(),panokit_industrial_private.invalidate_auth_guard() FROM PUBLIC,anon,authenticated,service_role,panokit_industrial_runtime_dev;
GRANT EXECUTE ON FUNCTION panokit_industrial_private.sync_auth_guard_user(),panokit_industrial_private.sync_auth_guard_session(),panokit_industrial_private.sync_auth_guard_refresh(),panokit_industrial_private.invalidate_auth_guard() TO supabase_auth_admin;
REVOKE ALL ON panokit_industrial_private.auth_guard_policy,panokit_industrial_private.auth_guard_users,panokit_industrial_private.auth_guard_sessions FROM PUBLIC,anon,authenticated,service_role,panokit_industrial_runtime_dev,supabase_auth_admin;
GRANT SELECT ON panokit_industrial_private.auth_guard_policy,panokit_industrial_private.auth_guard_users,panokit_industrial_private.auth_guard_sessions TO panokit_industrial_runtime_dev;
GRANT UPDATE(lock_slot) ON panokit_industrial_private.auth_guard_policy,panokit_industrial_private.auth_guard_users,panokit_industrial_private.auth_guard_sessions TO panokit_industrial_runtime_dev;
GRANT SELECT,INSERT,UPDATE,DELETE ON panokit_industrial_private.auth_guard_users,panokit_industrial_private.auth_guard_sessions TO supabase_auth_admin;
GRANT SELECT(singleton),UPDATE(enabled,qualified_until) ON panokit_industrial_private.auth_guard_policy TO supabase_auth_admin;
DO $rls$
DECLARE t text;
BEGIN
 FOREACH t IN ARRAY ARRAY['auth_guard_policy','auth_guard_users','auth_guard_sessions'] LOOP
  EXECUTE format('ALTER TABLE panokit_industrial_private.%I ENABLE ROW LEVEL SECURITY',t);
  EXECUTE format('ALTER TABLE panokit_industrial_private.%I FORCE ROW LEVEL SECURITY',t);
  EXECUTE format('CREATE POLICY guard_read ON panokit_industrial_private.%I FOR SELECT TO panokit_industrial_runtime_dev USING(true)',t);
  EXECUTE format('CREATE POLICY guard_lock ON panokit_industrial_private.%I FOR UPDATE TO panokit_industrial_runtime_dev USING(true) WITH CHECK(false)',t);
  EXECUTE format('CREATE POLICY guard_never_write ON panokit_industrial_private.%I AS RESTRICTIVE FOR UPDATE TO panokit_industrial_runtime_dev USING(true) WITH CHECK(false)',t);
 END LOOP;
END $rls$;
CREATE POLICY native_user_sync ON panokit_industrial_private.auth_guard_users FOR ALL TO supabase_auth_admin USING(true) WITH CHECK(true);
CREATE POLICY native_session_sync ON panokit_industrial_private.auth_guard_sessions FOR ALL TO supabase_auth_admin USING(true) WITH CHECK(true);
CREATE POLICY native_policy_read ON panokit_industrial_private.auth_guard_policy FOR SELECT TO supabase_auth_admin USING(true);
CREATE POLICY native_policy_disable ON panokit_industrial_private.auth_guard_policy FOR UPDATE TO supabase_auth_admin USING(true) WITH CHECK(NOT enabled AND qualified_until IS NULL);
-- Deliberate NO-GO: no activation code. RLS enforced; verify native writer and
-- migration executor permissions, bootstrap, trigger health, lock ordering,
-- both refresh algorithms and native configuration before any deployment.
COMMIT;
