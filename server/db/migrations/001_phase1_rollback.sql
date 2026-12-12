-- ResearchFlow AI — Phase 1 Non-Destructive Rollback Script
-- Reverses Phase 1 free intelligence tables & policies safely without destroying data-bearing history.
-- IMPORTANT: Set RF_SKIP_AUTO_DDL=true before rebooting app code unless code is also rolled back,
-- otherwise neonAdapter.ensureSchema() will re-initialize schema on boot.

BEGIN;

DROP POLICY IF EXISTS tenant_ws_isolation_user_docs ON user_documents_index;
DROP POLICY IF EXISTS tenant_ws_isolation ON user_documents_index;
DROP POLICY IF EXISTS tenant_ws_isolation_mon_snap ON monitoring_snapshots;
DROP POLICY IF EXISTS tenant_ws_isolation ON monitoring_snapshots;
DROP POLICY IF EXISTS tenant_ws_isolation_provider_cache ON provider_response_cache;
DROP POLICY IF EXISTS tenant_ws_isolation ON provider_response_cache;
DROP POLICY IF EXISTS tenant_ws_isolation_free_usage ON free_provider_usage_log;
DROP POLICY IF EXISTS tenant_ws_isolation ON free_provider_usage_log;
DROP POLICY IF EXISTS tenant_ws_isolation_app_entities ON app_entities;
DROP POLICY IF EXISTS tenant_ws_isolation ON app_entities;

-- Preserve audit/snapshot/document history non-destructively in archive backup tables
ALTER TABLE IF EXISTS user_documents_index DISABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS monitoring_snapshots DISABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS free_provider_usage_log DISABLE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS provider_response_cache DISABLE ROW LEVEL SECURITY;

DROP TABLE IF EXISTS user_documents_index_phase1_bak;
DROP TABLE IF EXISTS monitoring_snapshots_phase1_bak;
DROP TABLE IF EXISTS free_provider_usage_log_phase1_bak;

ALTER TABLE IF EXISTS user_documents_index RENAME TO user_documents_index_phase1_bak;
ALTER TABLE IF EXISTS monitoring_snapshots RENAME TO monitoring_snapshots_phase1_bak;
ALTER TABLE IF EXISTS free_provider_usage_log RENAME TO free_provider_usage_log_phase1_bak;

-- Ephemeral cache & quota/registry control tables can be cleanly removed
DROP TABLE IF EXISTS provider_response_cache;
DROP TABLE IF EXISTS free_provider_quotas;
DROP TABLE IF EXISTS free_provider_registry;

ALTER TABLE IF EXISTS app_entities NO FORCE ROW LEVEL SECURITY;
ALTER TABLE IF EXISTS app_entities DISABLE ROW LEVEL SECURITY;

COMMIT;
