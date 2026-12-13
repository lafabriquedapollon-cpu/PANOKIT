-- MET-16 candidate only. No migration, grant, policy or actual quota configuration.
BEGIN;
CREATE TABLE panokit_quote_private.guest_issue_budget (
 singleton boolean PRIMARY KEY CHECK(singleton),
 window_start timestamptz NOT NULL,
 window_seconds integer NOT NULL CHECK(window_seconds > 0),
 max_issues integer NOT NULL CHECK(max_issues > 0),
 used integer NOT NULL CHECK(used >= 0 AND used <= max_issues)
);
ALTER TABLE panokit_quote_private.guest_issue_budget ENABLE ROW LEVEL SECURITY;
ALTER TABLE panokit_quote_private.guest_issue_budget FORCE ROW LEVEL SECURITY;
REVOKE ALL ON panokit_quote_private.guest_issue_budget FROM PUBLIC;
-- No row inserted: fail closed until explicit configuration and authorization.
COMMIT;
