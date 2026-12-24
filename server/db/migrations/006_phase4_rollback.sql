-- ResearchFlow AI — Phase 4 Rollback Migration (Version 006)
BEGIN;

DROP POLICY IF EXISTS tenant_ws_isolation_industry_frameworks ON industry_intelligence_frameworks;
DROP POLICY IF EXISTS tenant_ws_isolation_workspace_fact_corrections ON workspace_fact_corrections;
DROP POLICY IF EXISTS tenant_ws_isolation_evidence_source_reliability ON evidence_source_reliability;
DROP POLICY IF EXISTS tenant_ws_isolation_temporal_observations ON temporal_observations;

DROP TABLE IF EXISTS industry_intelligence_frameworks;
DROP TABLE IF EXISTS workspace_fact_corrections;
DROP TABLE IF EXISTS evidence_source_reliability;
DROP TABLE IF EXISTS temporal_observations;

DELETE FROM schema_migrations WHERE version = '006';

COMMIT;
