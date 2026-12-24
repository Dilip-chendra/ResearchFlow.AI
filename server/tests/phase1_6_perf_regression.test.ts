import assert from 'assert';
import fs from 'fs';
import path from 'path';
import net from 'net';
import { spawn } from 'child_process';
import { evidenceIntelligenceEngine } from '../services/evidenceIntelligenceEngine';

function getFreePort(): Promise<number> {
  return new Promise((resolve) => {
    const srv = net.createServer();
    srv.listen(0, '127.0.0.1', () => {
      const p = (srv.address() as net.AddressInfo).port;
      srv.close(() => resolve(p));
    });
  });
}

async function runPerfRegressionSuite() {
  console.log('1. Checking built frontend chunk budgets (dist/assets)...');
  const assetsDir = path.join(process.cwd(), 'dist', 'assets');
  assert.ok(fs.existsSync(assetsDir), 'dist/assets must exist (run npm run build before regression check)');
  const files = fs.readdirSync(assetsDir);

  const overviewChunk = files.find((f) => /^OverviewDashboard-.*\.js$/.test(f));
  const shellChunk = files.find((f) => /^AuthenticatedShell-.*\.js$/.test(f));
  const pdfChunk = files.find((f) => /^vendor-pdf-.*\.js$/.test(f));
  const chartsChunk = files.find((f) => /^vendor-charts-.*\.js$/.test(f));

  assert.ok(overviewChunk, 'OverviewDashboard code-split chunk must exist');
  assert.ok(shellChunk, 'AuthenticatedShell code-split chunk must exist');
  assert.ok(pdfChunk, 'vendor-pdf deferred chunk must exist');
  assert.ok(chartsChunk, 'vendor-charts deferred chunk must exist');

  const overviewBytes = fs.statSync(path.join(assetsDir, overviewChunk)).size;
  const shellBytes = fs.statSync(path.join(assetsDir, shellChunk)).size;
  assert.ok(overviewBytes < 120 * 1024, `OverviewDashboard chunk budget exceeded (<120KB): ${overviewBytes} bytes`);
  assert.ok(shellBytes < 100 * 1024, `AuthenticatedShell chunk budget exceeded (<100KB): ${shellBytes} bytes`);

  // Verify index.html never eagerly references vendor-charts or vendor-pdf on first landing load
  const indexHtml = fs.readFileSync(path.join(process.cwd(), 'dist', 'index.html'), 'utf-8');
  assert.ok(!indexHtml.includes(chartsChunk), 'index.html must not eagerly modulepreload vendor-charts');
  assert.ok(!indexHtml.includes(pdfChunk), 'index.html must not eagerly modulepreload vendor-pdf');
  console.log(`   PASS: Overview=${(overviewBytes / 1024).toFixed(1)}KB, Shell=${(shellBytes / 1024).toFixed(1)}KB`);

  console.log('2. Starting isolated server for Overview API latency, caching headers & tenant isolation...');
  const port = await getFreePort();
  const proc = spawn(process.execPath, ['dist/server.cjs'], {
    env: {
      ...process.env,
      PORT: String(port),
      NODE_ENV: 'development',
      RF_DISABLE_NEON: 'true',
      DISABLE_HMR: 'true',
    },
    stdio: ['ignore', 'ignore', 'ignore'],
  });
  const base = `http://127.0.0.1:${port}`;

  try {
    let healthy = false;
    for (let i = 0; i < 60; i++) {
      try {
        const res = await fetch(`${base}/api/health`);
        if (res.ok) {
          healthy = true;
          break;
        }
      } catch {}
      await new Promise((r) => setTimeout(r, 150));
    }
    assert.ok(healthy, 'Server failed health check');

    const demoRes = await fetch(`${base}/api/auth/demo`, { method: 'POST' });
    assert.strictEqual(demoRes.status, 200);
    const demoJson: any = await demoRes.json();
    const wsDemo = demoJson.workspace?.id || demoJson.activeWorkspaceId;
    assert.ok(wsDemo, 'Demo session must return workspace ID');
    const hdrA = { Authorization: `Bearer ${demoJson.token}`, 'x-workspace-id': wsDemo };

    await fetch(`${base}/api/demo/seed`, { method: 'POST', headers: hdrA });

    const tOvStart = performance.now();
    const ovRes = await fetch(`${base}/api/overview/summary`, { headers: hdrA });
    const ovBody: any = await ovRes.json();
    const ovMs = performance.now() - tOvStart;

    assert.strictEqual(ovRes.status, 200);
    assert.ok(ovRes.headers.get('server-timing')?.includes('rf-api'), 'Server-Timing header missing');
    assert.ok(ovRes.headers.get('cache-control')?.includes('no-store'), 'Private no-store header missing');
    assert.ok(ovBody.categoryDistribution?.allStats, 'Precomputed categoryDistribution missing');
    assert.ok(ovMs < 250, `Warm Overview summary exceeded 250ms budget: ${ovMs.toFixed(1)}ms`);

    const tInsStart = performance.now();
    const insRes = await fetch(`${base}/api/research/insights/summary?mode=fast`, { headers: hdrA });
    const insMs = performance.now() - tInsStart;
    assert.strictEqual(insRes.status, 200);
    assert.ok(insMs < 250, `Fast insights summary exceeded 250ms budget: ${insMs.toFixed(1)}ms`);

    // Tenant Isolation check on /api/overview/summary
    const ts = Date.now();
    const signupB = await fetch(`${base}/api/auth/signup`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        email: `perf_reg_${ts}@example.com`,
        password: 'Password123!',
        name: 'Perf Regression User',
        workspaceName: 'Isolated WS B',
      }),
    });
    const bJson: any = await signupB.json();
    const wsB = bJson.workspace?.id || bJson.activeWorkspaceId || bJson.workspaces?.[0]?.id;
    assert.ok(wsB, 'Workspace B signup failed');
    const ovBRes = await fetch(`${base}/api/overview/summary`, {
      headers: { Authorization: `Bearer ${bJson.token}`, 'x-workspace-id': wsB },
    });
    const ovBBody: any = await ovBRes.json();
    assert.strictEqual(ovBBody.metrics?.totalJobs, 0, 'Cross-tenant Overview isolation violated (jobs)');
    assert.strictEqual(ovBBody.metrics?.totalEvidenceCount, 0, 'Cross-tenant Overview isolation violated (evidence)');
    console.log(`   PASS: Overview=${ovMs.toFixed(1)}ms, FastInsights=${insMs.toFixed(1)}ms, Isolation=PASS`);

    console.log('3. Benchmarking EIE 400-claim deduplication budget (<250ms)...');
    const synthetic = Array.from({ length: 400 }).map((_, idx) => ({
      id: `ev_reg_${idx}`,
      researchJobId: `job_reg_${idx % 5}`,
      workspaceId: 'ws_reg',
      sourceId: `src_${idx % 10}`,
      category: (['Pricing', 'Features', 'Positioning', 'Pain Points'] as const)[idx % 4],
      claim: `Competitor plan ${idx % 40} offers team analytics and API webhook support at $${(idx % 5) * 10 + 19}/mo`,
      supportingText: 'Quote',
      sourceUrl: `https://competitor${idx % 6}.example/pricing`,
      sourceTitle: 'Pricing',
      confidence: 'HIGH' as const,
      evidenceType: 'FACT' as const,
      retrievedAt: new Date().toISOString(),
    }));
    const tEieStart = performance.now();
    const eieOut = evidenceIntelligenceEngine.enrichAndDeduplicateEvidence(synthetic as any);
    const eieMs = performance.now() - tEieStart;
    assert.strictEqual(eieOut.uniqueEvidence.length, 20);
    assert.ok(eieMs < 250, `EIE 400-claim dedup exceeded 250ms budget: ${eieMs.toFixed(1)}ms`);
    console.log(`   PASS: EIE 400-claim dedup=${eieMs.toFixed(1)}ms`);

    console.log('[PASS] All performance regression & tenant isolation gates satisfied.');
  } finally {
    proc.kill();
    setTimeout(() => process.exit(process.exitCode ?? 0), 50);
  }
}

runPerfRegressionSuite().catch((err) => {
  console.error('[FAIL] Perf regression suite failed:', err);
  process.exit(1);
});
