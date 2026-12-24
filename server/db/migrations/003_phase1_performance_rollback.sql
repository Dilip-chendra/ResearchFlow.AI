-- ResearchFlow AI — Non-Destructive Rollback for Migration 003

BEGIN;

DROP INDEX IF EXISTS idx_free_usage_prov_created;
DROP INDEX IF EXISTS idx_tasks_ws_status_created;
DROP INDEX IF EXISTS idx_evidence_ws_job;
DROP INDEX IF EXISTS idx_research_jobs_ws_created;
DROP INDEX IF EXISTS idx_app_entities_ws_active_updated;

DELETE FROM schema_migrations WHERE version = '003';

COMMIT;
