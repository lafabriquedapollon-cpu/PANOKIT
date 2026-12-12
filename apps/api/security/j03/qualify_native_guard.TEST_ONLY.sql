-- TEST_ONLY. Run after foundation and guard candidates in a fresh isolated PG17
-- database with synthetic Auth tables and supabase_auth_admin owning them.
-- Never run on Supabase DEV. This checks SQL mechanics, not hosted Auth behavior.
BEGIN;
DO $check$
BEGIN
 IF (SELECT count(*) FROM pg_class c JOIN pg_namespace n ON n.oid=c.relnamespace WHERE n.nspname='panokit_industrial_private' AND c.relname IN ('auth_guard_policy','auth_guard_users','auth_guard_sessions') AND c.relrowsecurity AND c.relforcerowsecurity)<>3 THEN RAISE EXCEPTION 'RLS'; END IF;
 IF EXISTS(SELECT 1 FROM panokit_industrial_private.auth_guard_policy WHERE enabled) THEN RAISE EXCEPTION 'guard unexpectedly enabled'; END IF;
 IF (SELECT count(*) FROM pg_trigger WHERE tgname IN ('panokit_guard_user','panokit_guard_session','panokit_guard_refresh','panokit_guard_user_truncate','panokit_guard_session_truncate','panokit_guard_refresh_truncate') AND tgenabled='O')<>6 THEN RAISE EXCEPTION 'trigger set'; END IF;
 IF EXISTS(SELECT 1 FROM pg_proc p JOIN pg_namespace n ON n.oid=p.pronamespace WHERE n.nspname='panokit_industrial_private' AND p.proname IN ('sync_auth_guard_user','sync_auth_guard_session','sync_auth_guard_refresh','invalidate_auth_guard') AND p.prosecdef) THEN RAISE EXCEPTION 'privileged trigger'; END IF;
 IF has_any_column_privilege('panokit_industrial_runtime_dev','auth.users','SELECT,UPDATE,INSERT') OR has_any_column_privilege('panokit_industrial_runtime_dev','auth.sessions','SELECT,UPDATE,INSERT') OR has_any_column_privilege('panokit_industrial_runtime_dev','auth.refresh_tokens','SELECT,UPDATE,INSERT') THEN RAISE EXCEPTION 'native grants'; END IF;
END $check$;
SET LOCAL ROLE supabase_auth_admin;
INSERT INTO auth.users(id,is_anonymous,email_confirmed_at) VALUES ('11111111-1111-4111-8111-111111111111',false,clock_timestamp());
INSERT INTO auth.sessions(id,user_id,aal) VALUES ('22222222-2222-4222-8222-222222222222','11111111-1111-4111-8111-111111111111','aal1');
INSERT INTO auth.refresh_tokens(id,session_id,revoked) VALUES(101,'22222222-2222-4222-8222-222222222222',false);
RESET ROLE;
SET LOCAL ROLE panokit_industrial_runtime_dev;
DO $check$
DECLARE n bigint;
BEGIN
 SELECT active_v1_count INTO STRICT n FROM panokit_industrial_private.auth_guard_sessions WHERE session_id='22222222-2222-4222-8222-222222222222' FOR SHARE;
 IF n<>1 THEN RAISE EXCEPTION 'initial refresh count'; END IF;
 BEGIN
  UPDATE panokit_industrial_private.auth_guard_sessions SET lock_slot=false;
  RAISE EXCEPTION 'runtime updated guard';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
 BEGIN
  UPDATE panokit_industrial_private.auth_guard_policy SET enabled=true;
  RAISE EXCEPTION 'runtime enabled policy';
 EXCEPTION WHEN insufficient_privilege THEN NULL; END;
END $check$;
RESET ROLE;
-- Native rotation (one old token revoked, new active one in same transaction).
SET LOCAL ROLE supabase_auth_admin;
UPDATE auth.refresh_tokens SET revoked=true WHERE id=101;
INSERT INTO auth.refresh_tokens(id,session_id,revoked) VALUES(102,'22222222-2222-4222-8222-222222222222',false);
RESET ROLE;
DO $check$ BEGIN
 IF (SELECT active_v1_count FROM panokit_industrial_private.auth_guard_sessions WHERE session_id='22222222-2222-4222-8222-222222222222') IS DISTINCT FROM 1::bigint THEN RAISE EXCEPTION 'rotation'; END IF;
END $check$;
-- Reuse family revocation without deleting session.
SET LOCAL ROLE supabase_auth_admin;
UPDATE auth.refresh_tokens SET revoked=true WHERE session_id='22222222-2222-4222-8222-222222222222';
UPDATE auth.users SET banned_until=clock_timestamp()+interval '1 hour' WHERE id='11111111-1111-4111-8111-111111111111';
RESET ROLE;
DO $check$ BEGIN
 IF (SELECT active_v1_count FROM panokit_industrial_private.auth_guard_sessions WHERE session_id='22222222-2222-4222-8222-222222222222') IS DISTINCT FROM 0::bigint THEN RAISE EXCEPTION 'reuse'; END IF;
 IF NOT EXISTS(SELECT 1 FROM panokit_industrial_private.auth_guard_users WHERE user_id='11111111-1111-4111-8111-111111111111' AND banned_until>clock_timestamp()) THEN RAISE EXCEPTION 'ban'; END IF;
END $check$;
SET LOCAL ROLE supabase_auth_admin;
DELETE FROM auth.users WHERE id='11111111-1111-4111-8111-111111111111';
RESET ROLE;
DO $check$ BEGIN
 IF EXISTS(SELECT 1 FROM panokit_industrial_private.auth_guard_users WHERE user_id='11111111-1111-4111-8111-111111111111') OR EXISTS(SELECT 1 FROM panokit_industrial_private.auth_guard_sessions WHERE session_id='22222222-2222-4222-8222-222222222222') THEN RAISE EXCEPTION 'cascade'; END IF;
END $check$;
ROLLBACK;
-- Still required in existing CI harness: independent nonadmin connections,
-- native writer vs FOR SHARE, rollback across both schemas, v2 transition,
-- drift/invalidation, bootstrap under concurrent auth writers, trigger ACL.
