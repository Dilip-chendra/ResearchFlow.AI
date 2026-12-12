-- ResearchFlow AI — Forward Migration 003: Performance & Query Indexing
-- Safe additive index migration (zero RLS weakening, preserves FORCE ROW LEVEL SECURITY).

BEGIN;

CREATE INDEX IF NOT EXISTS idx_app_entities_ws_active_updated
  ON app_entities(workspace_id, updated_at DESC)
  WHERE deleted = FALSE;

DO $$
BEGIN
  IF to_regclass('public.app_research_jobs') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_research_jobs_ws_created
      ON app_research_jobs(workspace_id, created_at DESC);
  END IF;
  IF to_regclass('public.app_evidence') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_evidence_ws_job
      ON app_evidence(workspace_id, job_id);
  END IF;
  IF to_regclass('public.app_execution_tasks') IS NOT NULL THEN
    CREATE INDEX IF NOT EXISTS idx_tasks_ws_status_created
      ON app_execution_tasks(workspace_id, status, created_at DESC);
  END IF;
END $$;

CREATE INDEX IF NOT EXISTS idx_free_usage_prov_created
  ON free_provider_usage_log(provider_id, created_at DESC);

INSERT INTO schema_migrations (version, description)
VALUES ('003', 'Phase 1.6/Perf Composite Query & Workspace Latency Indexes')
ON CONFLICT (version) DO NOTHING;

COMMIT;
