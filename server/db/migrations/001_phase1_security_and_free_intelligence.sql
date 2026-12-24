-- ResearchFlow AI — Phase 1 Additive Security & Free Autonomous Intelligence Migration
-- Safe to apply multiple times (IF NOT EXISTS / DROP POLICY IF EXISTS).
-- Do NOT run automatically against production without operator approval.

BEGIN;

-- 1. Enable Row-Level Security on app_entities
ALTER TABLE IF EXISTS app_entities ENABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS app_entities FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_ws_isolation ON app_entities;
DROP POLICY IF EXISTS tenant_ws_isolation_app_entities ON app_entities;
CREATE POLICY tenant_ws_isolation_app_entities ON app_entities
  USING (
    current_setting('app.rls_mode', true) = 'system_sync'
    OR workspace_id = NULLIF(current_setting('app.current_workspace_id', true), '')
  )
  WITH CHECK (
    current_setting('app.rls_mode', true) = 'system_sync'
    OR workspace_id = NULLIF(current_setting('app.current_workspace_id', true), '')
  );

-- 2. Registry & Health State for Approved Free APIs & Future Allowlisted MCPs
CREATE TABLE IF NOT EXISTS free_provider_registry (
  provider_id TEXT PRIMARY KEY,
  display_name TEXT NOT NULL,
  category TEXT NOT NULL,
  protocol TEXT NOT NULL CHECK (protocol IN ('REST', 'SDMX', 'SPARQL', 'RSS_ATOM', 'MCP_STREAMABLE_HTTP', 'CSV_IMPORT')),
  priority TEXT NOT NULL CHECK (priority IN ('P0', 'P1', 'P2', 'P3', 'BLOCKED')),
  approval_status TEXT NOT NULL,
  commercial_license TEXT NOT NULL,
  attribution_required BOOLEAN NOT NULL DEFAULT TRUE,
  credit_card_required BOOLEAN NOT NULL DEFAULT FALSE,
  base_url TEXT NOT NULL,
  mcp_tool_schema_sha256 TEXT,
  enabled BOOLEAN NOT NULL DEFAULT FALSE,
  last_health_status TEXT DEFAULT 'UNCHECKED',
  last_checked_at TIMESTAMPTZ,
  last_error TEXT,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

-- 3. Distributed Free-Tier Quota & Pacing Ledger (serverless-safe atomic reservation)
CREATE TABLE IF NOT EXISTS free_provider_quotas (
  provider_id TEXT NOT NULL,
  scope_key TEXT NOT NULL DEFAULT 'GLOBAL',
  window_type TEXT NOT NULL CHECK (window_type IN ('PER_SECOND', 'PER_MINUTE', 'PER_HOUR', 'DAILY', 'MONTHLY', 'WEEKLY')),
  window_start TIMESTAMPTZ NOT NULL,
  requests_used INTEGER NOT NULL DEFAULT 0,
  quota_limit INTEGER NOT NULL,
  units_used INTEGER NOT NULL DEFAULT 0,
  units_limit INTEGER,
  backoff_until TIMESTAMPTZ,
  last_request_at TIMESTAMPTZ,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  PRIMARY KEY (provider_id, scope_key, window_type)
);
ALTER TABLE IF EXISTS free_provider_quotas DROP CONSTRAINT IF EXISTS free_provider_quotas_provider_id_fkey;
CREATE INDEX IF NOT EXISTS idx_free_quotas_backoff ON free_provider_quotas(provider_id, backoff_until);

-- 4. Workspace & Provider Usage Accounting Log (Audit & Telemetry)
CREATE TABLE IF NOT EXISTS free_provider_usage_log (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  user_id TEXT,
  research_job_id TEXT,
  provider_id TEXT NOT NULL,
  cached BOOLEAN NOT NULL DEFAULT FALSE,
  success BOOLEAN NOT NULL DEFAULT TRUE,
  quota_units INTEGER NOT NULL DEFAULT 1,
  estimated_cost_usd DOUBLE PRECISION NOT NULL DEFAULT 0,
  latency_ms INTEGER DEFAULT 0,
  error_code TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_free_usage_ws ON free_provider_usage_log(workspace_id, created_at DESC);

-- 5. Shared Public / Workspace Scoped Response Cache (with strict tenant isolation & TTL)
CREATE TABLE IF NOT EXISTS provider_response_cache (
  cache_key TEXT PRIMARY KEY,
  provider_id TEXT NOT NULL,
  workspace_scope TEXT NOT NULL DEFAULT 'PUBLIC',
  request_url TEXT NOT NULL,
  etag TEXT,
  last_modified_header TEXT,
  license_tag TEXT NOT NULL,
  attribution_text TEXT,
  payload_json JSONB NOT NULL,
  payload_bytes INTEGER NOT NULL,
  negative BOOLEAN NOT NULL DEFAULT FALSE,
  fetched_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ NOT NULL
);
ALTER TABLE IF EXISTS provider_response_cache ADD COLUMN IF NOT EXISTS negative BOOLEAN NOT NULL DEFAULT FALSE;
CREATE INDEX IF NOT EXISTS idx_provider_cache_expires ON provider_response_cache(expires_at);
CREATE INDEX IF NOT EXISTS idx_provider_cache_scope ON provider_response_cache(workspace_scope, provider_id);

-- 6. Monitoring Snapshots & User Documents Index
CREATE TABLE IF NOT EXISTS monitoring_snapshots (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  target_entity_id TEXT NOT NULL,
  provider_id TEXT NOT NULL,
  source_url TEXT NOT NULL,
  content_sha256 TEXT NOT NULL,
  normalized_summary TEXT NOT NULL,
  diff_status TEXT NOT NULL CHECK (diff_status IN ('BASELINE', 'UNCHANGED', 'CHANGED', 'UNAVAILABLE')),
  diff_payload JSONB,
  fetched_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_mon_snap_ws_entity ON monitoring_snapshots(workspace_id, target_entity_id, fetched_at DESC);

CREATE TABLE IF NOT EXISTS user_documents_index (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  file_name TEXT NOT NULL,
  mime_type TEXT NOT NULL,
  byte_size INTEGER NOT NULL,
  content_sha256 TEXT NOT NULL,
  parser_engine TEXT NOT NULL,
  chunk_count INTEGER NOT NULL DEFAULT 0,
  extracted_summary TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  expires_at TIMESTAMPTZ
);
CREATE INDEX IF NOT EXISTS idx_user_docs_ws ON user_documents_index(workspace_id, created_at DESC);

-- Enforce strict tenant RLS across new workspace-scoped tables
ALTER TABLE free_provider_usage_log ENABLE ROW LEVEL SECURITY;
ALTER TABLE free_provider_usage_log FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_ws_isolation ON free_provider_usage_log;
DROP POLICY IF EXISTS tenant_ws_isolation_free_usage ON free_provider_usage_log;
CREATE POLICY tenant_ws_isolation_free_usage ON free_provider_usage_log
  USING (current_setting('app.rls_mode', true) = 'system_sync' OR workspace_id = NULLIF(current_setting('app.current_workspace_id', true), ''))
  WITH CHECK (current_setting('app.rls_mode', true) = 'system_sync' OR workspace_id = NULLIF(current_setting('app.current_workspace_id', true), ''));

ALTER TABLE provider_response_cache ENABLE ROW LEVEL SECURITY;
ALTER TABLE provider_response_cache FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_ws_isolation ON provider_response_cache;
DROP POLICY IF EXISTS tenant_ws_isolation_provider_cache ON provider_response_cache;
CREATE POLICY tenant_ws_isolation_provider_cache ON provider_response_cache
  USING (current_setting('app.rls_mode', true) = 'system_sync' OR workspace_scope = 'PUBLIC' OR workspace_scope = NULLIF(current_setting('app.current_workspace_id', true), ''))
  WITH CHECK (current_setting('app.rls_mode', true) = 'system_sync' OR workspace_scope = NULLIF(current_setting('app.current_workspace_id', true), ''));

ALTER TABLE monitoring_snapshots ENABLE ROW LEVEL SECURITY;
ALTER TABLE monitoring_snapshots FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_ws_isolation ON monitoring_snapshots;
DROP POLICY IF EXISTS tenant_ws_isolation_mon_snap ON monitoring_snapshots;
CREATE POLICY tenant_ws_isolation_mon_snap ON monitoring_snapshots
  USING (current_setting('app.rls_mode', true) = 'system_sync' OR workspace_id = NULLIF(current_setting('app.current_workspace_id', true), ''))
  WITH CHECK (current_setting('app.rls_mode', true) = 'system_sync' OR workspace_id = NULLIF(current_setting('app.current_workspace_id', true), ''));

ALTER TABLE user_documents_index ENABLE ROW LEVEL SECURITY;
ALTER TABLE user_documents_index FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_ws_isolation ON user_documents_index;
DROP POLICY IF EXISTS tenant_ws_isolation_user_docs ON user_documents_index;
CREATE POLICY tenant_ws_isolation_user_docs ON user_documents_index
  USING (current_setting('app.rls_mode', true) = 'system_sync' OR workspace_id = NULLIF(current_setting('app.current_workspace_id', true), ''))
  WITH CHECK (current_setting('app.rls_mode', true) = 'system_sync' OR workspace_id = NULLIF(current_setting('app.current_workspace_id', true), ''));

COMMIT;
