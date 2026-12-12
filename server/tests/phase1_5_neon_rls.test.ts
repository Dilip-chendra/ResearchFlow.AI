import assert from 'assert';
import fs from 'fs';
import path from 'path';
import { neon } from '@neondatabase/serverless';
import { ensureNeonDnsFallbackConfigured } from '../db/neonDnsFallback';

ensureNeonDnsFallbackConfigured();

function splitSqlStatements(sqlText: string): string[] {
  const statements: string[] = [];
  let current = '';
  let inSingleQuote = false;
  let dollarTag: string | null = null;
  let i = 0;

  while (i < sqlText.length) {
    const ch = sqlText[i];
    const next = sqlText[i + 1];

    // Strip line comments outside quotes/dollar blocks
    if (!inSingleQuote && !dollarTag && ch === '-' && next === '-') {
      while (i < sqlText.length && sqlText[i] !== '\n') i++;
      continue;
    }

    // Toggle single-quoted SQL literals (respecting '' escapes)
    if (!dollarTag && ch === "'") {
      current += ch;
      if (inSingleQuote && next === "'") {
        current += next;
        i += 2;
        continue;
      }
      inSingleQuote = !inSingleQuote;
      i++;
      continue;
    }

    // Detect $$ or $tag$ dollar-quoted PL/pgSQL blocks
    if (!inSingleQuote && ch === '$') {
      const match = sqlText.slice(i).match(/^\$[a-zA-Z0-9_]*\$/);
      if (match) {
        const tag = match[0];
        if (!dollarTag) dollarTag = tag;
        else if (dollarTag === tag) dollarTag = null;
        current += tag;
        i += tag.length;
        continue;
      }
    }

    if (!inSingleQuote && !dollarTag && ch === ';') {
      const trimmed = current.trim();
      if (trimmed && !/^BEGIN$/i.test(trimmed) && !/^COMMIT$/i.test(trimmed)) {
        statements.push(trimmed);
      }
      current = '';
      i++;
      continue;
    }

    current += ch;
    i++;
  }

  const tail = current.trim();
  if (tail && !/^BEGIN$/i.test(tail) && !/^COMMIT$/i.test(tail)) {
    statements.push(tail);
  }
  return statements;
}

async function execMigrationSql(client: any, sqlText: string): Promise<void> {
  const stmts = splitSqlStatements(sqlText);
  if (stmts.length === 0) return;
  await client.transaction(stmts.map((s) => client.query(s)));
}

function redactTarget(rawUrl: string): string {
  const u = new URL(rawUrl);
  return `${u.hostname}${u.pathname}`;
}

function getEndpointFingerprint(rawUrl: string): string {
  const u = new URL(rawUrl);
  const hostParts = u.hostname.toLowerCase().split('.');
  // Normalize Neon '-pooler' suffix so direct and pooled URIs referencing the same branch collide cleanly
  hostParts[0] = hostParts[0].replace(/-pooler$/i, '');
  return `${hostParts.join('.')}${u.pathname}`;
}

/**
 * Isolated PostgreSQL / Neon RLS, Migration & Distributed Quota Integration Test.
 *
 * Environment Variables:
 * - RF_TEST_DATABASE_URL: Restricted application role connection string (MUST be non-superuser, NOBYPASSRLS)
 * - RF_TEST_MIGRATION_DATABASE_URL: Owner/migration connection string for isolated test DB ONLY
 *   (defaults to RF_TEST_DATABASE_URL only for single-role scratch containers)
 * - RF_CONFIRM_ISOLATED_TEST_DB=true: Explicit confirmation before executing DDL/rollback against test branch
 *
 * Safeguard: Unconditionally refuses to run if any test URL matches production DATABASE_URL or POSTGRES_URL.
 */
async function runRealDbRlsSuite() {
  const appUrl = (process.env.RF_TEST_DATABASE_URL || '').trim();
  const migrationUrl = (process.env.RF_TEST_MIGRATION_DATABASE_URL || appUrl).trim();

  if (!appUrl) {
    console.error(
      'BLOCKED: RF_TEST_DATABASE_URL is not set. Create an isolated Neon branch (with restricted rf_app_user NOBYPASSRLS) and set RF_TEST_DATABASE_URL + RF_TEST_MIGRATION_DATABASE_URL before executing this suite. Production DATABASE_URL in .env will NOT be touched.'
    );
    process.exit(2);
  }

  // Unconditional production endpoint safeguard (no override bypass permitted)
  const prodUrls = [process.env.DATABASE_URL, process.env.POSTGRES_URL]
    .map((v) => (v || '').trim())
    .filter(Boolean);
  const testFingerprints = [getEndpointFingerprint(appUrl), getEndpointFingerprint(migrationUrl)];
  for (const prodRaw of prodUrls) {
    const prodFp = getEndpointFingerprint(prodRaw);
    if (testFingerprints.includes(prodFp)) {
      console.error(
        `SAFETY ABORT: Test connection target (${redactTarget(appUrl)}) matches production DATABASE_URL/POSTGRES_URL! Refusing to connect.`
      );
      process.exit(2);
    }
  }

  if (process.env.RF_CONFIRM_ISOLATED_TEST_DB !== 'true') {
    console.error(
      `SAFETY ABORT: Target is ${redactTarget(appUrl)}, but RF_CONFIRM_ISOLATED_TEST_DB=true is required before running DDL migration/rollback verification.`
    );
    process.exit(2);
  }

  console.log(`Target isolated test endpoint: app=${redactTarget(appUrl)}, migration=${redactTarget(migrationUrl)}`);

  const migrationSqlClient = neon(migrationUrl);
  const appSql1 = neon(appUrl);
  const appSql2 = neon(appUrl);

  const migration1Path = path.join(process.cwd(), 'server', 'db', 'migrations', '001_phase1_security_and_free_intelligence.sql');
  const migration2Path = path.join(process.cwd(), 'server', 'db', 'migrations', '002_phase1_6_distributed_rate_limits.sql');
  const migration3Path = path.join(process.cwd(), 'server', 'db', 'migrations', '003_phase1_performance_indexes.sql');
  const rollback1Path = path.join(process.cwd(), 'server', 'db', 'migrations', '001_phase1_rollback.sql');
  const rollback2Path = path.join(process.cwd(), 'server', 'db', 'migrations', '002_phase1_6_rollback.sql');
  const rollback3Path = path.join(process.cwd(), 'server', 'db', 'migrations', '003_phase1_performance_rollback.sql');
  const migration1Sql = fs.readFileSync(migration1Path, 'utf-8');
  const migration2Sql = fs.readFileSync(migration2Path, 'utf-8');
  const migration3Sql = fs.readFileSync(migration3Path, 'utf-8');
  const rollback1Sql = fs.readFileSync(rollback1Path, 'utf-8');
  const rollback2Sql = fs.readFileSync(rollback2Path, 'utf-8');
  const rollback3Sql = fs.readFileSync(rollback3Path, 'utf-8');

  // Ensure base app_entities table exists in isolated test DB before Phase 1 migration
  await migrationSqlClient`
    CREATE TABLE IF NOT EXISTS app_entities (
      collection TEXT NOT NULL,
      id TEXT NOT NULL,
      workspace_id TEXT,
      updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      deleted BOOLEAN NOT NULL DEFAULT FALSE,
      data JSONB NOT NULL,
      PRIMARY KEY (collection, id)
    )
  `;

  console.log('1. Applying additive SQL migrations 001 + 002 + 003 against isolated test DB...');
  await execMigrationSql(migrationSqlClient, migration1Sql);
  await execMigrationSql(migrationSqlClient, migration2Sql);
  await execMigrationSql(migrationSqlClient, migration3Sql);
  console.log('2. Re-applying migrations 001 + 002 + 003 to verify repeatability/idempotency...');
  await execMigrationSql(migrationSqlClient, migration1Sql);
  await execMigrationSql(migrationSqlClient, migration2Sql);
  await execMigrationSql(migrationSqlClient, migration3Sql);

  const migVersions = (await migrationSqlClient`SELECT version FROM schema_migrations ORDER BY version ASC`) as any[];
  assert.ok(
    migVersions.some((r) => r.version === '001') &&
      migVersions.some((r) => r.version === '002') &&
      migVersions.some((r) => r.version === '003'),
    'schema_migrations must record versions 001, 002, and 003'
  );

  const idxRows = (await migrationSqlClient`
    SELECT indexname FROM pg_indexes
    WHERE indexname IN ('idx_app_entities_ws_active_updated', 'idx_free_usage_prov_created')
  `) as any[];
  assert.strictEqual(idxRows.length, 2, 'Performance composite indexes from migration 003 must exist');

  // Verify restricted application role privilege flags
  const roleRows = (await appSql1`
    SELECT current_user AS role_name, usesuper, usebypassrls
    FROM pg_user
    WHERE usename = current_user
  `) as any[];
  const role = roleRows[0];
  console.log('3. Verified restricted application role:', role);
  if (process.env.RF_TEST_MIGRATION_DATABASE_URL && process.env.RF_TEST_MIGRATION_DATABASE_URL !== appUrl) {
    assert.strictEqual(role.usesuper, false, 'Application DB role MUST NOT be superuser');
    assert.strictEqual(role.usebypassrls, false, 'Application DB role MUST NOT have BYPASSRLS');
  }

  // Verify FORCE ROW LEVEL SECURITY is enabled on all workspace-scoped tables
  const rlsStatus = (await migrationSqlClient`
    SELECT relname, relrowsecurity, relforcerowsecurity
    FROM pg_class
    WHERE relname IN ('app_entities', 'free_provider_usage_log', 'provider_response_cache', 'monitoring_snapshots', 'user_documents_index')
  `) as any[];
  assert.strictEqual(rlsStatus.length, 5, 'All 5 RLS tables must exist');
  for (const row of rlsStatus) {
    assert.strictEqual(row.relrowsecurity, true, `${row.relname} must enable RLS`);
    assert.strictEqual(row.relforcerowsecurity, true, `${row.relname} must FORCE RLS`);
  }

  // Ensure synthetic IDs cleanly isolate this test run
  const ts = Date.now();
  const wsA = `ws_rls_a_${ts}`;
  const wsB = `ws_rls_b_${ts}`;

  console.log('4. Testing cross-tenant read/write/delete isolation via restricted app role...');
  await appSql1.transaction([
    appSql1`SELECT set_config('app.current_workspace_id', ${wsA}, true)`,
    appSql1`INSERT INTO app_entities (collection, id, workspace_id, data) VALUES ('tasks', ${`task_a_${ts}`}, ${wsA}, '{"secret":"alpha"}'::jsonb)`,
    appSql1`INSERT INTO free_provider_usage_log (id, workspace_id, provider_id, quota_units) VALUES (${`u_a_${ts}`}, ${wsA}, 'world_bank_api', 1)`,
    appSql1`INSERT INTO monitoring_snapshots (id, workspace_id, target_entity_id, provider_id, source_url, content_sha256, normalized_summary, diff_status) VALUES (${`m_a_${ts}`}, ${wsA}, 'ent_a', 'rss_atom_feeds', 'https://example.com/feed.xml', 'abc123', 'Summary A', 'BASELINE')`,
    appSql1`INSERT INTO provider_response_cache (cache_key, provider_id, workspace_scope, request_url, license_tag, payload_json, payload_bytes, negative, expires_at) VALUES (${`ck_priv_${ts}`}, 'sec_edgar_api', ${wsA}, 'https://data.sec.gov/test', 'Public Domain', '{"ok":true}'::jsonb, 11, false, NOW() + INTERVAL '1 hour')`,
  ]);

  // Tenant B on separate connection must read 0 rows across all tenant-scoped tables
  const [, rowsB] = (await appSql2.transaction([
    appSql2`SELECT set_config('app.current_workspace_id', ${wsB}, true)`,
    appSql2`SELECT id FROM app_entities WHERE id = ${`task_a_${ts}`}`,
  ])) as [any[], any[]];
  assert.strictEqual(rowsB.length, 0, 'Tenant B must NOT read Tenant A app_entities row');

  const [, usageB] = (await appSql2.transaction([
    appSql2`SELECT set_config('app.current_workspace_id', ${wsB}, true)`,
    appSql2`SELECT id FROM free_provider_usage_log WHERE id = ${`u_a_${ts}`}`,
  ])) as [any[], any[]];
  assert.strictEqual(usageB.length, 0, 'Tenant B must NOT read Tenant A usage logs');

  const [, cacheB] = (await appSql2.transaction([
    appSql2`SELECT set_config('app.current_workspace_id', ${wsB}, true)`,
    appSql2`SELECT cache_key FROM provider_response_cache WHERE cache_key = ${`ck_priv_${ts}`}`,
  ])) as [any[], any[]];
  assert.strictEqual(cacheB.length, 0, 'Tenant B must NOT read Tenant A private cache entry');

  // Tenant B attempt to UPDATE or DELETE Tenant A row must affect 0 rows
  const [, delB] = (await appSql2.transaction([
    appSql2`SELECT set_config('app.current_workspace_id', ${wsB}, true)`,
    appSql2`DELETE FROM app_entities WHERE id = ${`task_a_${ts}`} RETURNING id`,
  ])) as [any[], any[]];
  assert.strictEqual(delB.length, 0, 'Tenant B must NOT delete Tenant A row');

  // Tenant B attempt to spoof workspace_id in INSERT must fail WITH CHECK policy
  await assert.rejects(
    async () => {
      await appSql2.transaction([
        appSql2`SELECT set_config('app.current_workspace_id', ${wsB}, true)`,
        appSql2`INSERT INTO app_entities (collection, id, workspace_id, data) VALUES ('tasks', ${`spoof_${ts}`}, ${wsA}, '{}'::jsonb)`,
      ]);
    },
    /row-level security/i,
    'Cross-tenant WITH CHECK spoof insert must fail RLS'
  );

  // Missing tenant context & pooled connection leak test
  console.log('5. Verifying missing tenant context rejection & pooled context isolation...');
  const [, rowsEmpty] = (await appSql1.transaction([
    appSql1`SELECT set_config('app.current_workspace_id', '', true)`,
    appSql1`SELECT id FROM app_entities WHERE id = ${`task_a_${ts}`}`,
  ])) as [any[], any[]];
  assert.strictEqual(rowsEmpty.length, 0, 'Empty workspace context must fail closed');

  await assert.rejects(
    async () => {
      await appSql1`INSERT INTO app_entities (collection, id, workspace_id, data) VALUES ('tasks', ${`missing_ctx_${ts}`}, ${wsA}, '{}'::jsonb)`;
    },
    /row-level security/i,
    'Unscoped INSERT without set_config must fail RLS WITH CHECK'
  );

  // Pooled bleed check: wsA transaction followed immediately by unscoped SELECT must return 0 rows
  await appSql1.transaction([
    appSql1`SELECT set_config('app.current_workspace_id', ${wsA}, true)`,
    appSql1`SELECT id FROM app_entities WHERE id = ${`task_a_${ts}`}`,
  ]);
  const leakCheckRows = (await appSql1`SELECT id FROM app_entities WHERE id = ${`task_a_${ts}`}`) as any[];
  assert.strictEqual(leakCheckRows.length, 0, 'Transaction-local set_config MUST NOT bleed into subsequent pooled query');

  // Atomic concurrent quota reservation across two independent clients
  console.log('6. Testing atomic concurrent quota reservations & persistence across independent connections...');
  const provId = `test_rls_quota_${ts}`;
  const dayStart = `${new Date().toISOString().slice(0, 10)}T00:00:00.000Z`;
  const attempts = await Promise.all(
    Array.from({ length: 8 }).map((_, idx) => {
      const client = idx % 2 === 0 ? appSql1 : appSql2;
      return client`
        INSERT INTO free_provider_quotas (provider_id, scope_key, window_type, window_start, requests_used, quota_limit, units_used, units_limit)
        VALUES (${provId}, 'GLOBAL', 'DAILY', ${dayStart}::timestamptz, 1, 3, 1, 3)
        ON CONFLICT (provider_id, scope_key, window_type) DO UPDATE SET
          requests_used = free_provider_quotas.requests_used + 1,
          units_used = free_provider_quotas.units_used + 1
        WHERE free_provider_quotas.units_used + 1 <= 3
        RETURNING units_used
      `;
    })
  );
  const granted = attempts.filter((r: any) => Array.isArray(r) && r.length > 0).length;
  assert.strictEqual(granted, 3, `Expected exactly 3 concurrent quota grants across clients, got ${granted}`);

  const persistedQuota = (await appSql2`SELECT units_used FROM free_provider_quotas WHERE provider_id = ${provId} AND window_type = 'DAILY'`) as any[];
  assert.strictEqual(Number(persistedQuota[0]?.units_used), 3, 'Quota state must persist in PostgreSQL');

  // Distributed rate limit check across independent clients
  const bucket = `share_unlock:198.51.100.42:tok_${ts}`;
  for (let i = 1; i <= 5; i++) {
    const client = i % 2 === 0 ? appSql1 : appSql2;
    const rlRes = (await client`
      INSERT INTO distributed_rate_limits (bucket_key, request_count, reset_at, updated_at)
      VALUES (${bucket}, 1, NOW() + (60000 * INTERVAL '1 millisecond'), NOW())
      ON CONFLICT (bucket_key) DO UPDATE SET
        request_count = CASE WHEN distributed_rate_limits.reset_at <= NOW() THEN 1 ELSE distributed_rate_limits.request_count + 1 END,
        updated_at = NOW()
      RETURNING request_count
    `) as any[];
    assert.strictEqual(Number(rlRes[0].request_count), i, 'Distributed rate limit counter must serialize across clients');
  }

  console.log('7. Testing non-destructive rollback SQL (003 -> 002 -> 001 _phase1_bak archival) & clean re-migration...');
  await execMigrationSql(migrationSqlClient, rollback3Sql);
  await execMigrationSql(migrationSqlClient, rollback2Sql);
  await execMigrationSql(migrationSqlClient, rollback1Sql);
  const bakTables = (await migrationSqlClient`
    SELECT relname FROM pg_class
    WHERE relname IN ('free_provider_usage_log_phase1_bak', 'monitoring_snapshots_phase1_bak', 'user_documents_index_phase1_bak')
  `) as any[];
  assert.strictEqual(bakTables.length, 3, 'Non-destructive rollback must preserve _phase1_bak archive tables');

  await execMigrationSql(migrationSqlClient, migration1Sql);
  await execMigrationSql(migrationSqlClient, migration2Sql);
  await execMigrationSql(migrationSqlClient, migration3Sql);

  // Clean synthetic rows from isolated branch
  await appSql1.transaction([
    appSql1`SELECT set_config('app.current_workspace_id', ${wsA}, true)`,
    appSql1`DELETE FROM app_entities WHERE workspace_id = ${wsA}`,
    appSql1`DELETE FROM free_provider_usage_log WHERE workspace_id = ${wsA}`,
    appSql1`DELETE FROM monitoring_snapshots WHERE workspace_id = ${wsA}`,
    appSql1`DELETE FROM provider_response_cache WHERE workspace_scope = ${wsA}`,
  ]);
  await migrationSqlClient`DELETE FROM free_provider_quotas WHERE provider_id = ${provId}`;
  await migrationSqlClient`DELETE FROM distributed_rate_limits WHERE bucket_key = ${bucket}`;

  console.log('[PASS] Real PostgreSQL RLS, non-BYPASSRLS role, idempotent migration, rollback, distributed rate-limit & concurrent quota verified.');
}

runRealDbRlsSuite().catch((err) => {
  console.error('[FAIL] Real DB RLS suite failed:', err);
  process.exit(1);
});
