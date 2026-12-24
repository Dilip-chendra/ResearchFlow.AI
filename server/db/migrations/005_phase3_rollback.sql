-- ResearchFlow AI — Phase 3 Rollback Script (Version 005 -> 004)

BEGIN;

DROP POLICY IF EXISTS tenant_ws_isolation_ws_memory ON workspace_memory_entries;
DROP POLICY IF EXISTS tenant_ws_isolation_autonomous_runs ON autonomous_runs;

DROP INDEX IF EXISTS idx_ws_memory_ws_kind_topic;
DROP INDEX IF EXISTS idx_auto_runs_ws_created;
DROP INDEX IF EXISTS idx_auto_runs_ws_idempotency;

DROP TABLE IF EXISTS workspace_memory_entries;
DROP TABLE IF EXISTS autonomous_runs;

DELETE FROM schema_migrations WHERE version = '005';

COMMIT;
