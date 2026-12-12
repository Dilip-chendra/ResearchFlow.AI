import assert from 'assert';
import fs from 'fs';
import path from 'path';
import express from 'express';
import http from 'http';
import { neon } from '@neondatabase/serverless';
import { ensureNeonDnsFallbackConfigured } from '../db/neonDnsFallback';
import { apiRouter } from '../api/routes';
import { db } from '../db/store';
import { autonomousPlannerService } from '../services/autonomousPlannerService';
import { autonomousOrchestratorService } from '../services/autonomousOrchestratorService';
import { intelligenceMemoryService } from '../services/intelligenceMemoryService';
import { marketSizingService } from '../services/marketSizingService';

ensureNeonDnsFallbackConfigured();

function splitSqlStatements(sqlText: string): string[] {
  const statements: string[] = [];
  let cur = '';
  let inSingle = false;
  let inDollar = false;
  const len = sqlText.length;
  for (let i = 0; i < len; i++) {
    const ch = sqlText[i];
    const next = sqlText[i + 1];
    if (!inSingle && !inDollar && ch === '-' && next === '-') {
      while (i < len && sqlText[i] !== '\n') i++;
      continue;
    }
    if (!inSingle && ch === '$' && next === '$') {
      inDollar = !inDollar;
      cur += '$$';
      i++;
      continue;
    }
    if (!inDollar && ch === "'" && sqlText[i - 1] !== '\\') {
      inSingle = !inSingle;
      cur += ch;
      continue;
    }
    if (!inSingle && !inDollar && ch === ';') {
      const trimmed = cur.trim();
      if (trimmed) statements.push(trimmed);
      cur = '';
      continue;
    }
    cur += ch;
  }
  const tail = cur.trim();
  if (tail) statements.push(tail);
  return statements;
}

async function execMigrationSql(sqlClient: any, filePath: string): Promise<void> {
  const sqlText = fs.readFileSync(filePath, 'utf8');
  const stmts = splitSqlStatements(sqlText).filter((s) => !/^(BEGIN|COMMIT)$/i.test(s));
  await sqlClient.transaction(stmts.map((s) => sqlClient.query(s)));
}

async function runPhase3AutonomousTests() {
  await db.ensureHydrated();
  const ts = Date.now();

  const authA = db.registerUser({ email: `p3_a_${ts}@example.com`, password: 'Password123!', name: 'P3 User A' });
  const wsA = db.createWorkspace({
    id: `ws_p3_a_${ts}`,
    name: 'P3 Workspace A',
    businessName: 'CloudPulse India',
    description: 'B2B DevOps Observability SaaS expanding across India and US',
    industry: 'B2B DevOps SaaS',
    targetAudience: 'DevOps Leads & CTOs',
    ownerId: authA.user.id,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });
  db.addMember({
    id: `mem_p3_a_${ts}`,
    workspaceId: wsA.id,
    name: authA.user.name,
    email: authA.user.email,
    role: 'OWNER',
    title: 'Founder',
    department: 'Exec',
    joinedAt: new Date().toISOString(),
  });

  const authB = db.registerUser({ email: `p3_b_${ts}@example.com`, password: 'Password123!', name: 'P3 User B' });
  const wsB = db.createWorkspace({
    id: `ws_p3_b_${ts}`,
    name: 'P3 Workspace B',
    businessName: 'Secret Tenant B',
    description: 'Tenant B private market model',
    industry: 'E-commerce',
    targetAudience: 'DTC Brands',
    ownerId: authB.user.id,
    createdAt: new Date().toISOString(),
    updatedAt: new Date().toISOString(),
  });
  db.addMember({
    id: `mem_p3_b_${ts}`,
    workspaceId: wsB.id,
    name: authB.user.name,
    email: authB.user.email,
    role: 'OWNER',
    title: 'CEO',
    department: 'Exec',
    joinedAt: new Date().toISOString(),
  });

  console.log('1. Testing deterministic planner across 5 representative business scenarios + bounded mode budgets...');
  const scenarios = [
    { obj: 'Benchmark competitor pricing vs https://example.com for B2B SaaS observability', expectedIntent: 'COMPETITOR_BENCHMARK', geo: 'USA', mode: 'QUICK' as const },
    { obj: 'Build GTM launch plan for a performance marketing agency pitching US DTC brands', expectedIntent: 'PRODUCT_LAUNCH_GTM', geo: 'USA', mode: 'STANDARD' as const },
    { obj: 'Evaluate Indian FinTech startup expansion TAM/SAM and RBI compliance pain points in Bengaluru', expectedIntent: 'MARKET_EXPANSION', geo: 'IND', mode: 'DEEP' as const },
    { obj: 'Identify e-commerce checkout customer complaints and retention gaps across EU retail', expectedIntent: 'CUSTOMER_PAIN_DISCOVERY', geo: 'DEU', mode: 'STANDARD' as const },
    { obj: 'Audit open-source AI vector stack ecosystem, npm SDK adoption and research papers', expectedIntent: 'TECH_STACK_ECOSYSTEM', geo: 'USA', mode: 'STANDARD' as const },
  ];

  for (const sc of scenarios) {
    const plan = autonomousPlannerService.buildPlan({ workspaceId: wsA.id, objective: sc.obj, mode: sc.mode });
    assert.strictEqual(plan.intent, sc.expectedIntent, `Intent mismatch for: ${sc.obj}`);
    assert.ok(plan.geographyCodes.includes(sc.geo), `Geo mismatch for: ${sc.obj}`);
    assert.strictEqual(plan.steps.length, 10, 'Plan must orchestrate all 10 specialized agents across 4 pillars');
    if (sc.mode === 'QUICK') assert.strictEqual(plan.budget.maxModelCalls, 0);
    if (sc.mode === 'DEEP') assert.ok(plan.budget.maxExternalRequests <= 18);
  }
  console.log('   PASS: All 5 scenarios & QUICK/STANDARD/DEEP bounds verified.');

  console.log('2. Testing Intelligence Memory reuse & strict fred_api storage exclusion...');
  const mkt = await marketSizingService.calculateAndPersist({
    workspaceId: wsA.id,
    marketName: 'B2B DevOps Observability India',
    regionCodes: ['IND'],
    currency: 'INR',
    totalAccounts: 15000,
    annualAcvNative: 120000,
    addressablePct: 30,
    targetSharePct: 5,
    includeLiveMacro: false,
  });
  // Ensure synthetic fred_api entry would be filtered out if ever attached
  mkt.macroBenchmarks.push({
    providerId: 'fred_api',
    indicatorTitle: 'Restricted FRED Series',
    regionCode: 'USA',
    value: 5.1,
    units: '%',
    period: '2026',
    sourceUrl: 'https://fred.stlouisfed.org',
    licenseTag: 'FRED Restricted',
    attributionText: 'FRED',
    aiUsagePolicy: 'PROHIBITED_DETERMINISTIC_ONLY',
  });
  db.saveMarketSizingReport(mkt);

  const memLookup = intelligenceMemoryService.lookupReusableMemory(wsA.id, 'DevOps observability expansion in India');
  assert.ok(memLookup.reusableMarketReports.length >= 1);
  assert.ok(
    memLookup.reusableMarketReports[0].macroBenchmarks.every((b) => b.providerId !== 'fred_api'),
    'Memory reuse MUST exclude fred_api from stored/AI reuse'
  );
  console.log('   PASS: Memory reuse matched India observability report and stripped prohibited FRED items.');

  console.log('3. Testing 10-agent orchestration, evidence reuse, idempotency, cancellation, checkpoint resume & traceability...');
  const idempKey = `idemp_${ts}`;
  const run1 = await autonomousOrchestratorService.startRun({
    workspaceId: wsA.id,
    objective: 'DevOps observability expansion in India',
    mode: 'QUICK',
    idempotencyKey: idempKey,
    executeSynchronously: true,
    offlineTestMode: true,
  });
  assert.strictEqual(run1.status, 'COMPLETED');
  assert.strictEqual(run1.retrievalCostUsd, 0);
  assert.strictEqual(run1.modelCallsUsed, 0);
  assert.ok(run1.reusedMemoryKeys.includes(mkt.id));
  assert.ok(run1.report?.pillarExecute.createdTaskIds.length, 'Execution agent must generate traceable task');
  assert.ok(run1.report?.pillarDecide.alternatives.length >= 2);
  assert.ok(run1.report?.pillarDecide.verification.overallTrustScore > 0);

  // Duplicate idempotency check returns exact same run without double-executing
  const dupRun = await autonomousOrchestratorService.startRun({
    workspaceId: wsA.id,
    objective: 'DevOps observability expansion in India',
    mode: 'QUICK',
    idempotencyKey: idempKey,
    executeSynchronously: true,
    offlineTestMode: true,
  });
  assert.strictEqual(dupRun.id, run1.id, 'Duplicate idempotencyKey must return existing run');

  // Cancel & Checkpoint Resume test
  const cancelled = await autonomousOrchestratorService.startRun({
    workspaceId: wsA.id,
    objective: 'Cancelable research run for checkpoint resume test',
    mode: 'STANDARD',
    executeSynchronously: false,
    offlineTestMode: true,
  });
  const afterCancel = await autonomousOrchestratorService.cancelRun(wsA.id, cancelled.id);
  assert.strictEqual(afterCancel.status, 'CANCELLED');

  const resumed = await autonomousOrchestratorService.resumeRun(wsA.id, cancelled.id, { offlineTestMode: true });
  assert.strictEqual(resumed.status, 'COMPLETED');
  assert.strictEqual(resumed.cancelled, false);
  console.log('   PASS: 10-agent DAG, memory reuse, idempotency, cancel & checkpoint resume verified ($0).');

  console.log('4. Testing HTTP routes & cross-workspace IDOR isolation...');
  const app = express();
  app.use(express.json());
  app.use('/api', apiRouter);
  const srv = http.createServer(app);
  await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r));
  const port = (srv.address() as any).port;
  const base = `http://127.0.0.1:${port}/api`;

  try {
    const runsA = await fetch(`${base}/autonomous/runs`, {
      headers: { Authorization: `Bearer ${authA.token}`, 'x-workspace-id': wsA.id },
    });
    assert.strictEqual(runsA.status, 200);
    const runsAJson: any = await runsA.json();
    assert.ok(runsAJson.runs.length >= 2);

    const runsB = await fetch(`${base}/autonomous/runs`, {
      headers: { Authorization: `Bearer ${authB.token}`, 'x-workspace-id': wsB.id },
    });
    const runsBJson: any = await runsB.json();
    assert.strictEqual(runsBJson.runs.length, 0, 'Workspace B must NOT see Workspace A autonomous runs');

    const idorGet = await fetch(`${base}/autonomous/runs/${run1.id}`, {
      headers: { Authorization: `Bearer ${authB.token}`, 'x-workspace-id': wsB.id },
    });
    assert.strictEqual(idorGet.status, 404);

    const idorCancel = await fetch(`${base}/autonomous/runs/${run1.id}/cancel`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${authB.token}`, 'x-workspace-id': wsB.id },
    });
    assert.strictEqual(idorCancel.status, 404);

    const taskRes = await fetch(`${base}/autonomous/runs/${run1.id}/create-task`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${authA.token}`,
        'x-workspace-id': wsA.id,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ alternativeIndex: 0 }),
    });
    assert.strictEqual(taskRes.status, 200);
    console.log('   PASS: HTTP routes & multi-tenant IDOR isolation verified.');
  } finally {
    srv.closeAllConnections?.();
    await new Promise<void>((r) => srv.close(() => r()));
  }

  // Live Neon Migration 005, Rollback, Re-apply & FORCE RLS check under rf_app_user
  const adminUrl = process.env.RF_TEST_MIGRATION_DATABASE_URL || '';
  const appUrl = process.env.RF_TEST_DATABASE_URL || '';
  if (adminUrl && appUrl && process.env.RF_CONFIRM_ISOLATED_TEST_DB === 'true') {
    console.log('5. Running LIVE Neon Migration 005, Rollback, Re-apply & rf_app_user FORCE RLS check...');
    const adminSql: any = neon(adminUrl);
    const appSql: any = neon(appUrl);
    const m005 = path.join(process.cwd(), 'server/db/migrations/005_phase3_autonomous_intelligence.sql');
    const r005 = path.join(process.cwd(), 'server/db/migrations/005_phase3_rollback.sql');
    await execMigrationSql(adminSql, m005);
    await execMigrationSql(adminSql, r005);
    await execMigrationSql(adminSql, m005);

    await appSql.transaction([
      appSql.query("SELECT set_config('app.current_workspace_id', $1, true)", [wsA.id]),
      appSql.query(
        `INSERT INTO autonomous_runs (id, workspace_id, objective, mode, status, plan_json, checkpoint_json)
         VALUES ($1, $2, 'RLS Test Objective', 'QUICK', 'COMPLETED', '{}'::jsonb, '{}'::jsonb)
         ON CONFLICT (id) DO NOTHING`,
        [`autorun_rls_${ts}`, wsA.id]
      ),
    ]);

    const [, resB] = await appSql.transaction([
      appSql.query("SELECT set_config('app.current_workspace_id', $1, true)", [wsB.id]),
      appSql.query('SELECT id FROM autonomous_runs WHERE id = $1', [`autorun_rls_${ts}`]),
    ]);
    assert.strictEqual(resB.length, 0, 'FORCE RLS MUST block cross-workspace read on autonomous_runs');

    const [, resEmpty] = await appSql.transaction([
      appSql.query("SELECT set_config('app.current_workspace_id', '', true)", []),
      appSql.query('SELECT id FROM autonomous_runs WHERE id = $1', [`autorun_rls_${ts}`]),
    ]);
    assert.strictEqual(resEmpty.length, 0, 'Empty tenant context MUST fail closed');
    console.log('   PASS: Live Neon Migration 005, rollback, re-apply & rf_app_user FORCE RLS verified.');
  }

  if (process.argv.includes('--live')) {
    console.log('6. Running LIVE end-to-end STANDARD autonomous run across real free APIs ($0)...');
    const liveRun = await autonomousOrchestratorService.startRun({
      workspaceId: wsA.id,
      objective: 'Analyze AI observability SaaS competition and growth in India and USA',
      mode: 'STANDARD',
      executeSynchronously: true,
      offlineTestMode: false,
    });
    assert.ok(['COMPLETED', 'PARTIAL'].includes(liveRun.status), `Live autonomous run failed: ${liveRun.error}`);
    assert.strictEqual(liveRun.retrievalCostUsd, 0);
    assert.ok(liveRun.evidence.length > 0, 'Live autonomous run produced 0 evidence citations');
    console.log(
      `   PASS: Live STANDARD run=${liveRun.status}, evidence=${liveRun.evidence.length}, extRequests=${liveRun.externalRequestsUsed}/${liveRun.plan.budget.maxExternalRequests}, trust=${liveRun.report?.pillarDecide.verification.overallTrustScore}%, spend=$0.`
    );
  }

  console.log('\nPhase 3 Autonomous Intelligence & Migration 005 Suite: PASS (0 failed)');
}

runPhase3AutonomousTests().catch((err) => {
  console.error('Phase 3 Autonomous Intelligence Suite FAILED:', err);
  process.exitCode = 1;
});
