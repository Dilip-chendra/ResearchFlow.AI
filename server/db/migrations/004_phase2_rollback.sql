-- ResearchFlow AI — Phase 2D Rollback Script (Version 004 -> 003)

BEGIN;

DROP POLICY IF EXISTS tenant_ws_isolation_monitoring_targets ON monitoring_targets;
DROP POLICY IF EXISTS tenant_ws_isolation_comp_pricing_hist ON competitor_pricing_history;

DROP INDEX IF EXISTS idx_mon_targets_ws_next_run;
DROP INDEX IF EXISTS idx_comp_pricing_hist_ws_entity;

DROP TABLE IF EXISTS monitoring_targets;
DROP TABLE IF EXISTS competitor_pricing_history;

ALTER TABLE IF EXISTS free_provider_quotas
  DROP COLUMN IF EXISTS min_interval_ms;

DELETE FROM schema_migrations WHERE version = '004';

COMMIT;
