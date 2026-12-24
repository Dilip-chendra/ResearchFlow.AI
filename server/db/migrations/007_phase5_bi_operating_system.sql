-- ResearchFlow AI — Phase 5 Forward Migration (Version 007)
-- 1. Replaces full temporal_observations content hash index with active-only partial unique index
--    so recurring state transitions (Pricing A -> Pricing B -> Pricing A) are preserved cleanly.
-- 2. Adds tenant-isolated bi_feed_events (unified intelligence feed with read status & dedup)
--    and bi_watchlists (unified company, competitor, market, indicator & opportunity watchlists).

BEGIN;

DROP INDEX IF EXISTS idx_temp_obs_ws_entity_hash;
CREATE UNIQUE INDEX IF NOT EXISTS idx_temp_obs_ws_entity_active_hash
  ON temporal_observations(workspace_id, canonical_entity_id, observation_type, content_sha256)
  WHERE superseded_by_id IS NULL;

CREATE TABLE IF NOT EXISTS bi_feed_events (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  category TEXT NOT NULL,
  entity_label TEXT NOT NULL,
  title TEXT NOT NULL,
  summary TEXT NOT NULL,
  source_urls_json JSONB NOT NULL DEFAULT '[]'::jsonb,
  significance TEXT NOT NULL DEFAULT 'MEDIUM',
  confidence TEXT NOT NULL DEFAULT 'MEDIUM',
  relevance_score DOUBLE PRECISION NOT NULL DEFAULT 50,
  recommended_action TEXT,
  content_sha256 TEXT NOT NULL,
  effective_date TIMESTAMPTZ,
  observed_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  read_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_bi_feed_ws_dedup
  ON bi_feed_events(workspace_id, content_sha256);
CREATE INDEX IF NOT EXISTS idx_bi_feed_ws_time
  ON bi_feed_events(workspace_id, observed_at DESC);

CREATE TABLE IF NOT EXISTS bi_watchlists (
  id TEXT PRIMARY KEY,
  workspace_id TEXT NOT NULL,
  target_type TEXT NOT NULL,
  target_key TEXT NOT NULL,
  label TEXT NOT NULL,
  target_url TEXT,
  cadence_minutes INTEGER NOT NULL DEFAULT 1440,
  alert_enabled BOOLEAN NOT NULL DEFAULT TRUE,
  last_checked_at TIMESTAMPTZ,
  last_success_at TIMESTAMPTZ,
  status TEXT NOT NULL DEFAULT 'ACTIVE',
  provider_limitation TEXT,
  created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE UNIQUE INDEX IF NOT EXISTS idx_bi_watch_ws_type_key
  ON bi_watchlists(workspace_id, target_type, target_key);

ALTER TABLE bi_feed_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE bi_feed_events FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_ws_isolation_bi_feed_events ON bi_feed_events;
CREATE POLICY tenant_ws_isolation_bi_feed_events ON bi_feed_events
  USING (current_setting('app.rls_mode', true) = 'system_sync' OR workspace_id = NULLIF(current_setting('app.current_workspace_id', true), ''))
  WITH CHECK (current_setting('app.rls_mode', true) = 'system_sync' OR workspace_id = NULLIF(current_setting('app.current_workspace_id', true), ''));

ALTER TABLE bi_watchlists ENABLE ROW LEVEL SECURITY;
ALTER TABLE bi_watchlists FORCE ROW LEVEL SECURITY;
DROP POLICY IF EXISTS tenant_ws_isolation_bi_watchlists ON bi_watchlists;
CREATE POLICY tenant_ws_isolation_bi_watchlists ON bi_watchlists
  USING (current_setting('app.rls_mode', true) = 'system_sync' OR workspace_id = NULLIF(current_setting('app.current_workspace_id', true), ''))
  WITH CHECK (current_setting('app.rls_mode', true) = 'system_sync' OR workspace_id = NULLIF(current_setting('app.current_workspace_id', true), ''));

INSERT INTO schema_migrations (version, description)
VALUES ('007', 'Phase 5 Active-State Temporal Recurrence Index, Unified Intelligence Feed & Watchlists RLS')
ON CONFLICT (version) DO NOTHING;

DO $$
BEGIN
  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'rf_app_user') THEN
    GRANT SELECT, INSERT, UPDATE, DELETE ON bi_feed_events, bi_watchlists TO rf_app_user;
  END IF;
END $$;

COMMIT;
