-- ResearchFlow AI — Phase 3 Forward Migration (Version 005)
-- Introduces tenant-isolated autonomous_runs (planner DAG, checkpoints, cancellation, idempotency, multi-instance lease)
-- and workspace_memory_entries (evidence reuse ledger with retention & AI usage policy enforcement).

BEGIN;

CREATE TABLE IF NOT EXISTS autonomous_runs (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  objective TEXT NOT NULL,
  mode TEXT NOT NULL CHECK (mode IN ('QUICK', 'STANDARD', 'DEEP')),
  status TEXT NOT NULL CHECK (status IN ('QUEUED', 'PLANNING', 'RUNNING', 'COMPLETED', 'PARTIAL', 'CANCELLED', 'FAILED')),
  idempotency_key TEXT,
  lease_owner TEXT,
  lease_expires_at TIMESTAMPTZ,
  cancelled BOOLEAN NOT NULL DEFAULT FALSE,
  plan_json JSONB NOT NULL,
  checkpoint_json JSONB NOT NULL,
  report_json JSONB,
  external_requests_used INTEGER NOT NULL DEFAULT 0,
  model_calls_used INTEGER NOT NULL DEFAULT 0,
  retrieval_cost_usd DOUBLE PRECISION NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  completed_at TIMESTAMPTZ
);
CREATE UNIQUE INDEX IF NOT EXISTS idx_auto_runs_ws_idempotency
  ON autonomous_runs(workspace_id, idempotency_key)
  WHERE idempotency_key IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_auto_runs_ws_created
  ON autonomous_runs(workspace_id, created_at DESC);

CREATE TABLE IF NOT EXISTS workspace_memory_entries (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  memory_kind TEXT NOT NULL,
  topic_key TEXT NOT NULL,
  source_provider_id TEXT NOT NULL,
  license_tag TEXT NOT NULL,
  retention_policy TEXT NOT NULL CHECK (retention_policy IN ('PERSISTENT_WORKSPACE', 'EPHEMERAL_NO_CACHE')),
  ai_usage_policy TEXT NOT NULL CHECK (ai_usage_policy IN ('ALLOWED_SYNTHESIS', 'PROHIBITED_DETERMINISTIC_ONLY')),
  summary_json JSONB NOT NULL,
  expires_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_ws_memory_ws_kind_topic
  ON workspace_memory_entries(workspace_id, memory_kind, topic_key);

ALTER TABLE autonomous_runs ENABLE ROW LEVEL SECURITY;
ALTER TABLE autonomous_runs FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_ws_isolation_autonomous_runs ON autonomous_runs;
CREATE POLICY tenant_ws_isolation_autonomous_runs ON autonomous_runs
  USING (current_setting('app.rls_mode', true) = 'system_sync' OR workspace_id = NULLIF(current_setting('app.current_workspace_id', true), ''))
  WITH CHECK (current_setting('app.rls_mode', true) = 'system_sync' OR workspace_id = NULLIF(current_setting('app.current_workspace_id', true), ''));

ALTER TABLE workspace_memory_entries ENABLE ROW LEVEL SECURITY;
ALTER TABLE workspace_memory_entries FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_ws_isolation_ws_memory ON workspace_memory_entries;
CREATE POLICY tenant_ws_isolation_ws_memory ON workspace_memory_entries
  USING (current_setting('app.rls_mode', true) = 'system_sync' OR workspace_id = NULLIF(current_setting('app.current_workspace_id', true), ''))
  WITH CHECK (current_setting('app.rls_mode', true) = 'system_sync' OR workspace_id = NULLIF(current_setting('app.current_workspace_id', true), ''));

INSERT INTO schema_migrations (version, description)
VALUES ('005', 'Phase 3 Autonomous Intelligence Runs, Checkpoints, Idempotency & Workspace Memory RLS')
ON CONFLICT (version) DO NOTHING;

COMMIT;
