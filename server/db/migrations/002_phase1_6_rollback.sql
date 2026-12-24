-- ResearchFlow AI — Phase 1.6 Non-Destructive Rollback (Reverses Version 002 only)
-- Set RF_SKIP_AUTO_DDL=true before rebooting if rolling back app code simultaneously.

BEGIN;

DROP INDEX IF EXISTS idx_dist_rl_reset;
DROP TABLE IF EXISTS distributed_rate_limits;

DELETE FROM schema_migrations WHERE version = '002';

COMMIT;
