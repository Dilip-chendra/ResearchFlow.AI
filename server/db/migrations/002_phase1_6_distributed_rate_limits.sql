-- ResearchFlow AI — Phase 1.6 Forward Migration (Version 002)
-- Introduces versioned schema_migrations ledger and cross-instance PostgreSQL distributed_rate_limits.
-- Safe for BOTH fresh installations (after 001) and existing installations where 001 was already applied.

BEGIN;

CREATE TABLE IF NOT EXISTS schema_migrations (
  version TEXT PRIMARY KEY,
  description TEXT NOT NULL,
  applied_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);

CREATE TABLE IF NOT EXISTS distributed_rate_limits (
  bucket_key TEXT PRIMARY KEY,
  request_count INTEGER NOT NULL DEFAULT 1,
  reset_at TIMESTAMPTZ NOT NULL,
  updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
);
CREATE INDEX IF NOT EXISTS idx_dist_rl_reset ON distributed_rate_limits(reset_at);

INSERT INTO schema_migrations (version, description)
VALUES
  ('001', 'Phase 1 Security RLS, Free Provider Registry, Quotas, Cache, Monitoring & Docs'),
  ('002', 'Phase 1.6 Cross-Instance Distributed Rate Limits Ledger')
ON CONFLICT (version) DO NOTHING;

COMMIT;
