-- ResearchFlow AI — Phase 2D Forward Migration (Version 004)
-- Introduces global multi-second provider pacing (min_interval_ms), strict RLS monitoring_targets,
-- and strict RLS competitor_pricing_history for append-only workspace timelines.

BEGIN;

ALTER TABLE IF EXISTS free_provider_quotas
  ADD COLUMN IF NOT EXISTS min_interval_ms INTEGER NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS competitor_pricing_history (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  competitor_entity_id TEXT NOT NULL,
  source_url TEXT NOT NULL,
  currency_code TEXT NOT NULL DEFAULT 'USD',
  normalized_tiers_jsonb JSONB NOT NULL,
  content_sha256 TEXT NOT NULL,
  captured_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_comp_pricing_hist_ws_entity
  ON competitor_pricing_history(workspace_id, competitor_entity_id, captured_at DESC);

CREATE TABLE IF NOT EXISTS monitoring_targets (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  target_type TEXT NOT NULL CHECK (target_type IN ('PRICING_PAGE', 'CHANGELOG_RSS', 'DOCS_PAGE', 'NEWS_QUERY', 'FILING_FEED')),
  target_url TEXT NOT NULL,
  cadence_minutes INTEGER NOT NULL DEFAULT 720,
  next_run_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  etag TEXT,
  last_modified TEXT,
  last_content_sha256 TEXT,
  last_status TEXT NOT NULL DEFAULT 'PENDING',
  failure_streak INTEGER NOT NULL DEFAULT 0,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_mon_targets_ws_next_run
  ON monitoring_targets(workspace_id, next_run_at ASC);

ALTER TABLE competitor_pricing_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE competitor_pricing_history FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_ws_isolation_comp_pricing_hist ON competitor_pricing_history;
CREATE POLICY tenant_ws_isolation_comp_pricing_hist ON competitor_pricing_history
  USING (current_setting('app.rls_mode', true) = 'system_sync' OR workspace_id = NULLIF(current_setting('app.current_workspace_id', true), ''))
  WITH CHECK (current_setting('app.rls_mode', true) = 'system_sync' OR workspace_id = NULLIF(current_setting('app.current_workspace_id', true), ''));

ALTER TABLE monitoring_targets ENABLE ROW LEVEL SECURITY;
ALTER TABLE monitoring_targets FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_ws_isolation_monitoring_targets ON monitoring_targets;
CREATE POLICY tenant_ws_isolation_monitoring_targets ON monitoring_targets
  USING (current_setting('app.rls_mode', true) = 'system_sync' OR workspace_id = NULLIF(current_setting('app.current_workspace_id', true), ''))
  WITH CHECK (current_setting('app.rls_mode', true) = 'system_sync' OR workspace_id = NULLIF(current_setting('app.current_workspace_id', true), ''));

INSERT INTO schema_migrations (version, description)
VALUES ('004', 'Phase 2D Global Pacing min_interval_ms + RLS monitoring_targets & competitor_pricing_history')
ON CONFLICT (version) DO NOTHING;

COMMIT;
