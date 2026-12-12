-- ResearchFlow AI — Phase 5 Rollback Migration (Version 007)
BEGIN;

DROP POLICY IF EXISTS tenant_ws_isolation_bi_watchlists ON bi_watchlists;
DROP POLICY IF EXISTS tenant_ws_isolation_bi_feed_events ON bi_feed_events;

DROP TABLE IF EXISTS bi_watchlists;
DROP TABLE IF EXISTS bi_feed_events;

DROP INDEX IF EXISTS idx_temp_obs_ws_entity_active_hash;
CREATE UNIQUE INDEX IF NOT EXISTS idx_temp_obs_ws_entity_hash
  ON temporal_observations(workspace_id, canonical_entity_id, observation_type, content_sha256);

DELETE FROM schema_migrations WHERE version = '007';

COMMIT;
