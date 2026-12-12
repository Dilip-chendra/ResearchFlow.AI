-- ResearchFlow AI — Phase 4 Forward Migration (Version 006)
-- Introduces tenant-isolated temporal_observations (unified longitudinal memory with content_sha256 dedup & superseding pointers),
-- evidence_source_reliability (live reliability ledger), workspace_fact_corrections (human-in-the-loop overrides/aliases/weights),
-- and industry_intelligence_frameworks (reusable industry blueprint state).

BEGIN;

CREATE TABLE IF NOT EXISTS temporal_observations (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  entity_node_id TEXT NOT NULL,
  entity_type TEXT NOT NULL,
  canonical_entity_id TEXT NOT NULL,
  observation_type TEXT NOT NULL,
  normalized_value_json JSONB NOT NULL,
  summary_text TEXT NOT NULL,
  content_sha256 TEXT NOT NULL,
  source_provider_id TEXT NOT NULL,
  source_url TEXT,
  observed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  effective_date TIMESTAMPTZ,
  geographic_scope TEXT,
  currency TEXT,
  units TEXT,
  confidence_basis TEXT NOT NULL,
  extraction_method TEXT NOT NULL,
  epistemic_label TEXT NOT NULL CHECK (epistemic_label IN ('OBSERVED_FACT', 'ANALYTICAL_INFERENCE', 'HYPOTHESIS', 'FORECAST')),
  superseded_by_id TEXT,
  license_tag TEXT NOT NULL,
  retention_policy TEXT NOT NULL CHECK (retention_policy IN ('PERSISTENT_WORKSPACE', 'EPHEMERAL_NO_CACHE')),
  ai_usage_policy TEXT NOT NULL CHECK (ai_usage_policy IN ('ALLOWED_SYNTHESIS', 'PROHIBITED_DETERMINISTIC_ONLY')),
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_temp_obs_ws_entity_hash
  ON temporal_observations(workspace_id, canonical_entity_id, observation_type, content_sha256);
CREATE INDEX IF NOT EXISTS idx_temp_obs_ws_time
  ON temporal_observations(workspace_id, observed_at DESC);
CREATE INDEX IF NOT EXISTS idx_temp_obs_ws_entity_time
  ON temporal_observations(workspace_id, canonical_entity_id, observed_at DESC);

CREATE TABLE IF NOT EXISTS evidence_source_reliability (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  domain_or_provider TEXT NOT NULL,
  source_type TEXT NOT NULL,
  reachability_score DOUBLE PRECISION NOT NULL DEFAULT 100,
  freshness_score DOUBLE PRECISION NOT NULL DEFAULT 80,
  contradiction_count INTEGER NOT NULL DEFAULT 0,
  correction_count INTEGER NOT NULL DEFAULT 0,
  verified_claims_count INTEGER NOT NULL DEFAULT 0,
  syndicated_clone_count INTEGER NOT NULL DEFAULT 0,
  composite_reliability_score DOUBLE PRECISION NOT NULL DEFAULT 75,
  license_tag TEXT NOT NULL DEFAULT 'Public / Verify Attribution',
  last_checked_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_ev_rel_ws_domain
  ON evidence_source_reliability(workspace_id, domain_or_provider);

CREATE TABLE IF NOT EXISTS workspace_fact_corrections (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  target_type TEXT NOT NULL CHECK (target_type IN ('ENTITY_MERGE', 'ENTITY_SPLIT', 'ALIAS_ADD', 'FACT_OVERRIDE', 'OPPORTUNITY_WEIGHTS', 'WORKSPACE_CONTEXT')),
  target_key TEXT NOT NULL,
  payload_json JSONB NOT NULL,
  created_by_user_id TEXT,
  notes TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_ws_corr_ws_type_key
  ON workspace_fact_corrections(workspace_id, target_type, target_key);

CREATE TABLE IF NOT EXISTS industry_intelligence_frameworks (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  industry_slug TEXT NOT NULL,
  config_json JSONB NOT NULL,
  active BOOLEAN NOT NULL DEFAULT TRUE,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_ind_fw_ws_slug
  ON industry_intelligence_frameworks(workspace_id, industry_slug);

ALTER TABLE temporal_observations ENABLE ROW LEVEL SECURITY;
ALTER TABLE temporal_observations FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_ws_isolation_temporal_observations ON temporal_observations;
CREATE POLICY tenant_ws_isolation_temporal_observations ON temporal_observations
  USING (current_setting('app.rls_mode', true) = 'system_sync' OR workspace_id = NULLIF(current_setting('app.current_workspace_id', true), ''))
  WITH CHECK (current_setting('app.rls_mode', true) = 'system_sync' OR workspace_id = NULLIF(current_setting('app.current_workspace_id', true), ''));

ALTER TABLE evidence_source_reliability ENABLE ROW LEVEL SECURITY;
ALTER TABLE evidence_source_reliability FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_ws_isolation_evidence_source_reliability ON evidence_source_reliability;
CREATE POLICY tenant_ws_isolation_evidence_source_reliability ON evidence_source_reliability
  USING (current_setting('app.rls_mode', true) = 'system_sync' OR workspace_id = NULLIF(current_setting('app.current_workspace_id', true), ''))
  WITH CHECK (current_setting('app.rls_mode', true) = 'system_sync' OR workspace_id = NULLIF(current_setting('app.current_workspace_id', true), ''));

ALTER TABLE workspace_fact_corrections ENABLE ROW LEVEL SECURITY;
ALTER TABLE workspace_fact_corrections FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_ws_isolation_workspace_fact_corrections ON workspace_fact_corrections;
CREATE POLICY tenant_ws_isolation_workspace_fact_corrections ON workspace_fact_corrections
  USING (current_setting('app.rls_mode', true) = 'system_sync' OR workspace_id = NULLIF(current_setting('app.current_workspace_id', true), ''))
  WITH CHECK (current_setting('app.rls_mode', true) = 'system_sync' OR workspace_id = NULLIF(current_setting('app.current_workspace_id', true), ''));

ALTER TABLE industry_intelligence_frameworks ENABLE ROW LEVEL SECURITY;
ALTER TABLE industry_intelligence_frameworks FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_ws_isolation_industry_frameworks ON industry_intelligence_frameworks;
CREATE POLICY tenant_ws_isolation_industry_frameworks ON industry_intelligence_frameworks
  USING (current_setting('app.rls_mode', true) = 'system_sync' OR workspace_id = NULLIF(current_setting('app.current_workspace_id', true), ''))
  WITH CHECK (current_setting('app.rls_mode', true) = 'system_sync' OR workspace_id = NULLIF(current_setting('app.current_workspace_id', true), ''));

INSERT INTO schema_migrations (version, description)
VALUES ('006', 'Phase 4 Compounding Temporal Observations, Reliability Ledger, Fact Corrections & Industry Frameworks RLS')
ON CONFLICT (version) DO NOTHING;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'rf_app_user') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON
      temporal_observations,
      evidence_source_reliability,
      workspace_fact_corrections,
      industry_intelligence_frameworks
    TO rf_app_user;
  END IF;
END $$;

COMMIT;
