import assert from 'assert';
import { spawn, ChildProcess } from 'child_process';
import net from 'net';
import path from 'path';
import { ensureNeonDnsFallbackConfigured } from '../db/neonDnsFallback';

ensureNeonDnsFallbackConfigured();

interface CheckRecord {
  name: string;
  status: 'PASS' | 'FAIL' | 'BLOCKED';
  details: string;
}

const results: CheckRecord[] = [];
const requireNeon = process.argv.includes('--require-neon');

function getFreePort(): Promise<number> {
  return new Promise((resolve, reject) => {
    const srv = net.createServer();
    srv.unref();
    srv.on('error', reject);
    srv.listen(0, '127.0.0.1', () => {
      const addr = srv.address() as net.AddressInfo;
      srv.close(() => resolve(addr.port));
    });
  });
}

async function waitForHealth(baseUrl: string, timeoutMs = 20_000): Promise<{ status: number; body: any }> {
  const start = Date.now();
  while (Date.now() - start < timeoutMs) {
    try {
      const res = await fetch(`${baseUrl}/api/health`);
      const body = await res.json().catch(() => ({}));
      return { status: res.status, body };
    } catch {
      await new Promise((r) => setTimeout(r, 250));
    }
  }
  throw new Error(`Timed out waiting for server at ${baseUrl}`);
}

function spawnBackend(port: number, envOverrides: Record<string, string>): ChildProcess {
  const tsxCli = path.join(process.cwd(), 'node_modules', 'tsx', 'dist', 'cli.mjs');
  const child = spawn(process.execPath, [tsxCli, 'server.ts'], {
    cwd: process.cwd(),
    shell: false,
    env: {
      ...process.env,
      PORT: String(port),
      ...envOverrides,
    },
    stdio: ['ignore', 'pipe', 'pipe'],
  });
  return child;
}

async function stopBackend(child: ChildProcess | null | undefined): Promise<void> {
  if (!child || child.exitCode !== null || child.killed) return;
  await new Promise<void>((resolve) => {
    let settled = false;
    const done = () => {
      if (settled) return;
      settled = true;
      clearTimeout(t);
      resolve();
    };
    child.once('exit', done);
    try {
      child.kill('SIGTERM');
    } catch {
      done();
      return;
    }
    const t = setTimeout(() => {
      try {
        child.kill('SIGKILL');
      } catch {
        // ignore
      }
      done();
    }, 2000);
  });
}

async function runDistributedExecutionSuite() {
  // =========================================================================
  // TRACK A: ALWAYS-RUN PROCESS-BOUNDARY & POLICY COMPLIANCE VERIFICATION
  // =========================================================================

  // 1. Fail-closed production DB outage check across real spawned Node process
  const unreachablePort = await getFreePort();
  const outageServerPort = await getFreePort();
  const outageProc = spawnBackend(outageServerPort, {
    NODE_ENV: 'production',
    RF_DISABLE_NEON: 'false',
    RF_SKIP_AUTO_DDL: 'true',
    DATABASE_URL: `postgresql://failclosed_user:redacted@127.0.0.1:${unreachablePort}/neondb?sslmode=require`,
    POSTGRES_URL: `postgresql://failclosed_user:redacted@127.0.0.1:${unreachablePort}/neondb?sslmode=require`,
    JWT_SECRET: 'test_jwt_secret_minimum_thirty_two_chars_0001',
    AI_ENCRYPTION_KEY: '0123456789abcdef0123456789abcdef0123456789abcdef0123456789abcdef',
    CRON_SECRET: 'test_cron_secret_minimum_thirty_two_chars_0001',
    RF_ZERO_PAID_POLICY: 'true',
    RF_ALLOW_PAID_LLM_FALLBACK: 'false',
  });

  try {
    const baseOutageUrl = `http://127.0.0.1:${outageServerPort}`;
    const health = await waitForHealth(baseOutageUrl);
    assert.strictEqual(health.status, 200, 'Health endpoint should remain readable to report DB outage diagnostics');

    // Attempt private read/login under production DB outage -> MUST fail closed (503 DB_UNAVAILABLE or auth denial, NEVER local fallback)
    const wsResp = await fetch(`${baseOutageUrl}/api/workspaces`);
    const wsJson = await wsResp.json().catch(() => ({}));
    assert.strictEqual(wsResp.status, 503, `Expected 503 DB_UNAVAILABLE under production DB outage, got ${wsResp.status}`);
    assert.strictEqual(wsJson.code, 'DB_UNAVAILABLE');

    const shareUnlockResp = await fetch(`${baseOutageUrl}/api/share/research/nonexistent_tok/unlock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'guess' }),
    });
    assert.strictEqual(shareUnlockResp.status, 503, `Expected 503 fail-closed on share unlock during DB outage, got ${shareUnlockResp.status}`);

    results.push({
      name: 'Process Check: Production DB outage fails closed (503 DB_UNAVAILABLE, zero local JSON/demo fallback)',
      status: 'PASS',
      details: `HTTP 503 verified on /api/workspaces & /api/share/research/:token/unlock against unreachable Postgres`,
    });
  } finally {
    await stopBackend(outageProc);
  }

  // 2. Execution-boundary FRED & Zero-Paid policy check inside isolated test module context
  process.env.RF_DISABLE_NEON = 'true';
  process.env.RF_ZERO_PAID_POLICY = 'true';
  process.env.RF_ALLOW_PAID_LLM_FALLBACK = 'false';

  const { fredAdapter } = await import('../connectors/providers/fredAdapter');
  const { quotaAndCacheManager } = await import('../connectors/gateway/quotaAndCacheManager');
  const { evaluateExecutionPolicy, getZeroPaidPolicySnapshot } = await import('../policy/zeroPaidPolicy');

  const snap = getZeroPaidPolicySnapshot();
  assert.strictEqual(snap.zeroPaidPolicyEnforced, true);
  assert.strictEqual(snap.paidLlmFallbackAllowed, false);
  assert.strictEqual(fredAdapter.manifest.ratePolicy.cacheTtlSeconds, 0, 'FRED cacheTtlSeconds must be 0 per ToS');
  assert.strictEqual(fredAdapter.manifest.ratePolicy.sharedPublicCachePermitted, false, 'FRED shared public cache forbidden');

  await quotaAndCacheManager.setCachedResponse(
    fredAdapter.manifest,
    'series_observations',
    { seriesId: 'GDP' },
    'ws_policy_check',
    { requestUrl: 'https://api.stlouisfed.org/fred/series/observations', payload: { observations: [{ date: '2026-01-01', value: '100' }] } }
  );
  const cachedFred = await quotaAndCacheManager.getCachedResponse(
    fredAdapter.manifest,
    'series_observations',
    { seriesId: 'GDP' },
    'ws_policy_check'
  );
  assert.strictEqual(cachedFred, null, 'FRED observations MUST NOT be cached in memory or database');

  const pomDecision = evaluateExecutionPolicy({
    providerId: 'pomlabs_mcp_connector',
    classification: 'PAID',
    creditCardRequired: true,
    commercialUseApproved: false,
  });
  assert.strictEqual(pomDecision.allowed, false);

  results.push({
    name: 'Policy Boundary: FRED no-cache ToS guard + zero-paid policy runtime enforcement',
    status: 'PASS',
    details: `cacheTtlSeconds=0, getCachedResponse=null, pomlabs_mcp_connector blocked (${pomDecision.classification})`,
  });

  // 3. Startup policy guard MUST reject unsafe production env combinations (RF_DISABLE_NEON=true or RF_ZERO_PAID_POLICY=false)
  const { evaluateProductionStartupPolicy } = await import('../policy/productionGuard');
  const unsafeDisableNeon = evaluateProductionStartupPolicy({
    NODE_ENV: 'production',
    RF_DISABLE_NEON: 'true',
    JWT_SECRET: 'x'.repeat(32),
    CRON_SECRET: 'y'.repeat(32),
    AI_ENCRYPTION_KEY: 'a'.repeat(64),
  } as any);
  assert.strictEqual(unsafeDisableNeon.valid, false, 'Production MUST reject RF_DISABLE_NEON=true');

  const unsafePaidFlip = evaluateProductionStartupPolicy({
    NODE_ENV: 'production',
    DATABASE_URL: 'postgresql://u:p@ep-test.neon.tech/neondb?sslmode=require',
    RF_ZERO_PAID_POLICY: 'false',
    RF_ALLOW_PAID_LLM_FALLBACK: 'true',
    JWT_SECRET: 'x'.repeat(32),
    CRON_SECRET: 'y'.repeat(32),
    AI_ENCRYPTION_KEY: 'a'.repeat(64),
  } as any);
  assert.strictEqual(unsafePaidFlip.valid, false, 'Production MUST reject unapproved RF_ZERO_PAID_POLICY=false / paid fallback');

  results.push({
    name: 'Startup Policy Guard: Rejects NODE_ENV=production + RF_DISABLE_NEON=true or unapproved paid fallback',
    status: 'PASS',
    details: `Unsafe production configs cleanly rejected (${unsafeDisableNeon.errors.length} + ${unsafePaidFlip.errors.length} policy errors)`,
  });

  // =========================================================================
  // TRACK B: MULTI-INSTANCE NEON DISTRIBUTED EXECUTION (REQUIRES RF_TEST_DATABASE_URL)
  // =========================================================================
  const testDbUrl = (process.env.RF_TEST_DATABASE_URL || '').trim();
  const confirmed = process.env.RF_CONFIRM_ISOLATED_TEST_DB === 'true';

  if (!testDbUrl || !confirmed) {
    results.push({
      name: 'Multi-Instance Neon Execution: cross-instance share unlock rate limit, restart quota persistence & cache parity',
      status: 'BLOCKED',
      details: !testDbUrl
        ? 'RF_TEST_DATABASE_URL unset (production DATABASE_URL untouched)'
        : 'RF_CONFIRM_ISOLATED_TEST_DB=true not set',
    });
    printSummary();
    process.exit(requireNeon ? 2 : 0);
  }

  // Safeguard: normalize Neon -pooler suffix so neither pooled nor direct prod URLs can ever be targeted
  const normalizeFp = (raw: string) => {
    const u = new URL(raw);
    const parts = u.hostname.toLowerCase().split('.');
    parts[0] = parts[0].replace(/-pooler$/i, '');
    return `${parts.join('.')}${u.pathname}`;
  };
  const prodUrls = [process.env.DATABASE_URL, process.env.POSTGRES_URL].map((v) => (v || '').trim()).filter(Boolean);
  const testFp = normalizeFp(testDbUrl);
  for (const prodRaw of prodUrls) {
    if (normalizeFp(prodRaw) === testFp) {
      results.push({
        name: 'Multi-Instance Neon Execution: production safety guard',
        status: 'BLOCKED',
        details: `SAFETY ABORT: RF_TEST_DATABASE_URL references production endpoint (${testFp})`,
      });
      printSummary();
      process.exit(2);
    }
  }

  const p1 = await getFreePort();
  const p2 = await getFreePort();
  let p3 = 0;

  const sharedEnv: Record<string, string> = {
    NODE_ENV: 'production',
    RF_DISABLE_NEON: 'false',
    RF_SKIP_AUTO_DDL: 'true',
    DATABASE_URL: testDbUrl,
    POSTGRES_URL: testDbUrl,
    JWT_SECRET: 'dist_exec_jwt_secret_minimum_thirty_two_chars_99',
    AI_ENCRYPTION_KEY: 'abcdef0123456789abcdef0123456789abcdef0123456789abcdef0123456789',
    CRON_SECRET: 'dist_exec_cron_secret_minimum_thirty_two_chars_99',
    RF_ZERO_PAID_POLICY: 'true',
    RF_ALLOW_PAID_LLM_FALLBACK: 'false',
  };

  let inst1: ChildProcess | null = spawnBackend(p1, sharedEnv);
  let inst2: ChildProcess | null = spawnBackend(p2, sharedEnv);
  let inst3: ChildProcess | null = null;

  try {
    const url1 = `http://127.0.0.1:${p1}`;
    const url2 = `http://127.0.0.1:${p2}`;
    await Promise.all([waitForHealth(url1), waitForHealth(url2)]);

    const ts = Date.now();
    // Signup User A on Instance 1
    const regA = await fetch(`${url1}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: `dist_a_${ts}@example.com`,
        password: 'Password123!',
        name: 'Dist A',
        workspaceName: 'Dist WS A',
      }),
    });
    assert.strictEqual(regA.status, 200, 'Signup User A on Instance 1 must succeed');
    const authA = await regA.json();
    const wsAId = authA.workspace?.id || authA.activeWorkspaceId || authA.workspaces?.[0]?.id;
    assert.ok(wsAId, 'Signup User A must return workspace id');

    // Create Job + Protected Share Link on Instance 1
    const jobResp = await fetch(`${url1}/api/research/jobs`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authA.token}`,
        'x-workspace-id': wsAId,
      },
      body: JSON.stringify({
        businessName: `DistTest Corp ${ts}`,
        businessDescription: 'Testing distributed persistence',
        campaignObjective: 'Verify RLS across processes',
        targetAudience: 'Engineers',
        competitorUrls: ['https://example.com'],
      }),
    });
    assert.ok(jobResp.status === 200 || jobResp.status === 201, `Expected 200/201 creating research job, got ${jobResp.status}`);
    const jobData = await jobResp.json();

    const shareResp = await fetch(`${url1}/api/research/jobs/${jobData.id}/share`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authA.token}`,
        'x-workspace-id': wsAId,
      },
      body: JSON.stringify({
        scope: 'EVIDENCE_ONLY',
        permission: 'VIEW_ONLY',
        passwordProtected: true,
        password: 'CorrectSharePass99!',
      }),
    });
    assert.strictEqual(shareResp.status, 200);
    const shareData = await shareResp.json();
    const shareTok = shareData.shareLink?.token || shareData.token;
    const shareId = shareData.shareLink?.id || shareData.id;
    assert.ok(shareTok && shareId, 'Share link id and token must be created');

    // Share password rate limit test SPLIT across Instance 1 (6 wrong tries) + Instance 2 (5 wrong tries = 11 > 10)
    let hit429OnInst2 = false;
    for (let i = 0; i < 6; i++) {
      const r = await fetch(`${url1}/api/share/research/${shareTok}/unlock`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: 'wrong' }),
      });
      assert.strictEqual(r.status, 401);
    }
    for (let i = 0; i < 6; i++) {
      const r = await fetch(`${url2}/api/share/research/${shareTok}/unlock`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ password: 'wrong' }),
      });
      if (r.status === 429) {
        hit429OnInst2 = true;
        break;
      }
    }
    assert.strictEqual(hit429OnInst2, true, 'Share unlock rate limit MUST enforce globally across Instance 1 and Instance 2');

    // Kill Instance 1 and spawn Restarted Instance 3 -> verify lockout & jobs survive process restart!
    await stopBackend(inst1);
    inst1 = null;
    p3 = await getFreePort();
    inst3 = spawnBackend(p3, sharedEnv);
    const url3 = `http://127.0.0.1:${p3}`;
    await waitForHealth(url3);

    const postRestartUnlock = await fetch(`${url3}/api/share/research/${shareTok}/unlock`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ password: 'CorrectSharePass99!' }),
    });
    assert.strictEqual(postRestartUnlock.status, 429, 'Share unlock lockout MUST survive backend process restart');

    // Cross-tenant job check on Instance 3 using Tenant B user created on Instance 2
    const regB = await fetch(`${url2}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: `dist_b_${ts}@example.com`,
        password: 'Password123!',
        name: 'Dist B',
        workspaceName: 'Dist WS B',
      }),
    });
    const authB = await regB.json();
    const wsBId = authB.workspace?.id || authB.activeWorkspaceId || authB.workspaces?.[0]?.id;
    assert.ok(wsBId, 'Signup User B must return workspace id');
    const idorResp = await fetch(`${url3}/api/research/jobs/${jobData.id}/sources`, {
      headers: {
        Authorization: `Bearer ${authB.token}`,
        'x-workspace-id': wsBId,
      },
    });
    assert.strictEqual(idorResp.status, 404, 'Tenant B on Instance 3 must be denied Tenant A job created on Instance 1');

    // Immediate cross-instance share revocation (< 2.5s read coalesce window must NOT delay share revocation!)
    await fetch(`${url3}/api/overview/summary`, {
      headers: { Authorization: `Bearer ${authA.token}`, 'x-workspace-id': wsAId },
    });
    const revokeShareRes = await fetch(`${url2}/api/research/share-links/${shareId}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${authA.token}`, 'x-workspace-id': wsAId },
    });
    assert.strictEqual(revokeShareRes.status, 200, 'Instance 2 must revoke share link cleanly');
    const immediatelyRevokedShare = await fetch(`${url3}/api/share/research/${shareTok}`);
    assert.strictEqual(immediatelyRevokedShare.status, 404, 'Instance 3 must immediately enforce share link revocation (0ms lag)');

    // Immediate cross-instance session logout revocation inside 2500ms read coalesce window
    const logoutOnInst2 = await fetch(`${url2}/api/auth/logout`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${authA.token}` },
    });
    assert.strictEqual(logoutOnInst2.status, 200, 'Logout on Instance 2 must succeed');
    const staleTokenOnInst3 = await fetch(`${url3}/api/overview/summary`, {
      headers: { Authorization: `Bearer ${authA.token}`, 'x-workspace-id': wsAId },
    });
    assert.strictEqual(staleTokenOnInst3.status, 401, 'Instance 3 MUST reject revoked session token immediately within 2500ms read window');

    results.push({
      name: 'Multi-Instance Neon Execution: cross-instance share rate-limit (429), immediate share/session revocation, process restart persistence & cross-tenant isolation',
      status: 'PASS',
      details: `Verified across 3 independent Express server processes (ports ${p1}, ${p2}, ${p3})`,
    });
  } finally {
    await Promise.all([stopBackend(inst1), stopBackend(inst2), stopBackend(inst3)]);
  }

  printSummary();
}

function printSummary() {
  console.log('\n=== Phase 1.6 Distributed Execution Verification Summary ===');
  for (const r of results) {
    console.log(`[${r.status}] ${r.name} — ${r.details}`);
  }
}

runDistributedExecutionSuite().catch((err) => {
  printSummary();
  console.error('[FAIL] Distributed execution suite error:', err);
  process.exit(1);
});
