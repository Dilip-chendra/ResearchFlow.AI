import 'dotenv/config';
import { neon } from '@neondatabase/serverless';

async function main() {
  const dbUrl = process.env.DATABASE_URL || process.env.POSTGRES_URL;
  if (!dbUrl) {
    console.error('DATABASE_URL is not defined in environment');
    process.exit(1);
  }

  const sql = neon(dbUrl);
  console.log('Connecting to Neon Serverless PostgreSQL...');

  await sql`
    CREATE TABLE IF NOT EXISTS app_research_jobs (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL,
      status TEXT NOT NULL,
      query TEXT,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW(),
      data JSONB NOT NULL
    )
  `;
  await sql`CREATE INDEX IF NOT EXISTS idx_research_jobs_ws ON app_research_jobs(workspace_id)`;

  await sql`
    CREATE TABLE IF NOT EXISTS app_sources (
      id TEXT PRIMARY KEY,
      job_id TEXT NOT NULL,
      workspace_id TEXT NOT NULL,
      url TEXT NOT NULL,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      data JSONB NOT NULL
    )
  `;
  await sql`CREATE INDEX IF NOT EXISTS idx_sources_ws ON app_sources(workspace_id)`;
  await sql`CREATE INDEX IF NOT EXISTS idx_sources_job ON app_sources(job_id)`;

  await sql`
    CREATE TABLE IF NOT EXISTS app_evidence (
      id TEXT PRIMARY KEY,
      job_id TEXT NOT NULL,
      workspace_id TEXT NOT NULL,
      source_id TEXT,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      data JSONB NOT NULL
    )
  `;
  await sql`CREATE INDEX IF NOT EXISTS idx_evidence_ws ON app_evidence(workspace_id)`;
  await sql`CREATE INDEX IF NOT EXISTS idx_evidence_job ON app_evidence(job_id)`;

  await sql`
    CREATE TABLE IF NOT EXISTS app_campaign_briefs (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL,
      job_id TEXT,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      data JSONB NOT NULL
    )
  `;
  await sql`CREATE INDEX IF NOT EXISTS idx_campaign_briefs_ws ON app_campaign_briefs(workspace_id)`;

  await sql`
    CREATE TABLE IF NOT EXISTS app_campaign_assets (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL,
      brief_id TEXT,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      data JSONB NOT NULL
    )
  `;
  await sql`CREATE INDEX IF NOT EXISTS idx_campaign_assets_ws ON app_campaign_assets(workspace_id)`;

  await sql`
    CREATE TABLE IF NOT EXISTS app_execution_tasks (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL,
      status TEXT NOT NULL,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      data JSONB NOT NULL
    )
  `;
  await sql`CREATE INDEX IF NOT EXISTS idx_execution_tasks_ws ON app_execution_tasks(workspace_id)`;

  await sql`
    CREATE TABLE IF NOT EXISTS app_user_subscriptions (
      user_id TEXT PRIMARY KEY,
      plan TEXT NOT NULL,
      status TEXT NOT NULL,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      updated_at TIMESTAMPTZ DEFAULT NOW(),
      data JSONB NOT NULL
    )
  `;

  await sql`
    CREATE TABLE IF NOT EXISTS app_byok_keys (
      id TEXT PRIMARY KEY,
      workspace_id TEXT NOT NULL,
      provider TEXT NOT NULL,
      created_at TIMESTAMPTZ DEFAULT NOW(),
      data JSONB NOT NULL
    )
  `;
  await sql`CREATE INDEX IF NOT EXISTS idx_byok_keys_ws ON app_byok_keys(workspace_id)`;

  await sql`
    CREATE TABLE IF NOT EXISTS app_workspace_ai_configs (
      workspace_id TEXT PRIMARY KEY,
      updated_at TIMESTAMPTZ DEFAULT NOW(),
      data JSONB NOT NULL
    )
  `;

  console.log('SUCCESS: All domain tables and indexes created in Neon Serverless PostgreSQL!');

  // Test insert and select on app_research_jobs
  const testJobId = `job_test_${Date.now()}`;
  const testPayload = { id: testJobId, workspaceId: 'ws_test', status: 'completed', test: true };
  
  await sql`
    INSERT INTO app_research_jobs (id, workspace_id, status, query, created_at, updated_at, data)
    VALUES (${testJobId}, 'ws_test', 'completed', 'test query', NOW(), NOW(), ${JSON.stringify(testPayload)})
    ON CONFLICT (id) DO UPDATE SET data = EXCLUDED.data
  `;
  console.log('Inserted test job into app_research_jobs');

  const rows = await sql`SELECT * FROM app_research_jobs WHERE id = ${testJobId}`;
  console.log('Selected test job from Neon:', rows[0].id, rows[0].data);

  // Clean up test job
  await sql`DELETE FROM app_research_jobs WHERE id = ${testJobId}`;
  console.log('Cleaned up test job. Verification 100% complete!');
}

main().catch(err => {
  console.error('Neon test error:', err);
  process.exit(1);
});
