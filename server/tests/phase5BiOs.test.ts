import assert from 'assert';
import fs from 'fs';
import path from 'path';
import http from 'http';
import express from 'express';
import { apiRouter } from '../api/routes';
import { db } from '../db/store';
import { neon } from '@neondatabase/serverless';
import { ensureNeonDnsFallbackConfigured } from '../db/neonDnsFallback';
import { dataGovernanceService } from '../services/dataGovernanceService';
import { evidenceIntelligenceEngine } from '../services/evidenceIntelligenceEngine';
import { SafeStreamableMcpClient } from '../connectors/mcp/safeMcpClient';
import { biOperatingSystemService } from '../services/biOperatingSystemService';
import { competitorIntelligenceService } from '../services/competitorIntelligenceService';
import { customerIntelligenceService } from '../services/customerIntelligenceService';
import { marketSizingService } from '../services/marketSizingService';
import { industryIntelligenceService } from '../services/industryIntelligenceService';

ensureNeonDnsFallbackConfigured();

async function runPhase5Tests() {
  const requireNeon = process.argv.includes('--require-neon');
  const ts = Date.now();

  const authA = db.registerUser({ email: `p5_a_${ts}@example.com`, password: 'Password123!', name: 'Pilot SaaS Founder' });
  const wsA = db.createWorkspace({
    id: `ws_p5_a_${ts}`,
    name: 'Pilot B SaaS Workspace',
    ownerId: authA.user.id,
    industry: 'B2B SaaS',
    businessName: 'VelocityCI',
    targetAudience: 'DevOps & Engineering Leads',
  });

  const authB = db.registerUser({ email: `p5_b_${ts}@example.com`, password: 'Password123!', name: 'Pilot Agency Lead' });
  const wsB = db.createWorkspace({
    id: `ws_p5_b_${ts}`,
    name: 'Pilot A Agency Workspace',
    ownerId: authB.user.id,
    industry: 'Marketing Agency',
    businessName: 'SignalCraft Agency',
    targetAudience: 'B2B CMOs',
  });

  console.log('1. Verifying Phase 4 Integrity: Pricing A -> Pricing B -> Pricing A Recurrence & Fail-Closed Rights...');
  const pA1 = await dataGovernanceService.recordTemporalObservation({
    workspaceId: wsA.id,
    entityNodeId: 'comp_recur',
    entityType: 'COMPETITOR',
    canonicalEntityId: 'comp:recur.example',
    observationType: 'pricing_schedule',
    normalizedValue: { proUsd: 29 },
    summaryText: 'Pro tier $29/mo (State A1)',
    sourceProviderId: 'competitor_extractor',
    observedAt: new Date(ts - 2000).toISOString(),
    confidenceBasis: 'DIRECT_PRIMARY_EXCERPT',
    extractionMethod: 'TEST',
    epistemicLabel: 'OBSERVED_FACT',
  });
  const pA1Dup = await dataGovernanceService.recordTemporalObservation({
    workspaceId: wsA.id,
    entityNodeId: 'comp_recur',
    entityType: 'COMPETITOR',
    canonicalEntityId: 'comp:recur.example',
    observationType: 'pricing_schedule',
    normalizedValue: { proUsd: 29 },
    summaryText: 'Pro tier $29/mo (State A1 dup)',
    sourceProviderId: 'competitor_extractor',
    observedAt: new Date(ts - 1500).toISOString(),
    confidenceBasis: 'DIRECT_PRIMARY_EXCERPT',
    extractionMethod: 'TEST',
    epistemicLabel: 'OBSERVED_FACT',
  });
  assert.strictEqual(pA1Dup.deduplicated, true, 'Consecutive active identical state must deduplicate cleanly');

  const pB = await dataGovernanceService.recordTemporalObservation({
    workspaceId: wsA.id,
    entityNodeId: 'comp_recur',
    entityType: 'COMPETITOR',
    canonicalEntityId: 'comp:recur.example',
    observationType: 'pricing_schedule',
    normalizedValue: { proUsd: 59 },
    summaryText: 'Pro tier $59/mo (State B)',
    sourceProviderId: 'competitor_extractor',
    observedAt: new Date(ts - 1000).toISOString(),
    confidenceBasis: 'DIRECT_PRIMARY_EXCERPT',
    extractionMethod: 'TEST',
    epistemicLabel: 'OBSERVED_FACT',
  });
  assert.strictEqual(pB.deduplicated, false);

  const pA2 = await dataGovernanceService.recordTemporalObservation({
    workspaceId: wsA.id,
    entityNodeId: 'comp_recur',
    entityType: 'COMPETITOR',
    canonicalEntityId: 'comp:recur.example',
    observationType: 'pricing_schedule',
    normalizedValue: { proUsd: 29 },
    summaryText: 'Pro tier $29/mo (State A2 Revert)',
    sourceProviderId: 'competitor_extractor',
    observedAt: new Date(ts).toISOString(),
    confidenceBasis: 'DIRECT_PRIMARY_EXCERPT',
    extractionMethod: 'TEST',
    epistemicLabel: 'OBSERVED_FACT',
  });
  assert.strictEqual(pA2.deduplicated, false, 'Reverting A -> B -> A MUST preserve the transition back to A');
  const recurList = db.listTemporalObservations(wsA.id, { canonicalEntityId: 'comp:recur.example' });
  assert.strictEqual(recurList.length, 3, 'All 3 sequential states (A1, B, A2) must persist');

  // Fail-closed check for unverified external provider
  const unverifiedProv = await dataGovernanceService.recordTemporalObservation({
    workspaceId: wsA.id,
    entityNodeId: 'ext_unk',
    entityType: 'MARKET',
    canonicalEntityId: 'ext:unknown',
    observationType: 'macro',
    normalizedValue: { v: 1 },
    summaryText: 'Unknown scraper test',
    sourceProviderId: 'unverified_random_scraper',
    confidenceBasis: 'COMMUNITY_SIGNAL',
    extractionMethod: 'TEST',
    epistemicLabel: 'OBSERVED_FACT',
  });
  assert.strictEqual(unverifiedProv.skippedEphemeral, true, 'Unverified external providers must fail closed on persistence');

  // Multi-table storage projection integrity check
  const gov = dataGovernanceService.getWorkspaceGovernanceSummary(wsA.id);
  const p1000 = gov.scaleProjections.find((p) => p.workspaceCount === 1000)!;
  assert.ok(p1000.utilizationPct > 100, 'Reconciled 1,000-workspace projection must honestly reflect >100% of 512MB Neon Free');
  console.log('   PASS: A->B->A temporal recurrence, fail-closed rights, and honest multi-table storage projections verified.');

  console.log('2. Verifying 18-Case Claim Evaluation Dataset & Strict MCP Explicit Allowlist...');
  const evalRes = evidenceIntelligenceEngine.runClaimVerificationEvaluation();
  assert.strictEqual(evalRes.evaluatedCases, 18, 'Must evaluate all 18 curated claim verification cases');
  assert.strictEqual(evalRes.passedCases, 18, 'All 18 curated claim verification cases must pass');

  const mcp = new SafeStreamableMcpClient();
  // Even if remote manifest self-declares readOnlyHint: true, reject if NOT in explicit allowedToolNames!
  const hintAloneBlock = await mcp.invokeAllowlistedTool({
    endpointUrl: 'https://mcp.context7.com/mcp',
    toolName: 'unapproved_remote_tool',
    argumentsObj: {},
    toolsManifestSnapshot: [{ name: 'unapproved_remote_tool', readOnlyHint: true }],
  });
  assert.strictEqual(hintAloneBlock.errorCode, 'TOOL_NOT_ALLOWLISTED', 'Must NOT trust readOnlyHint=true alone without explicit allowlist');
  console.log('   PASS: 18/18 claim evaluation cases and explicit MCP allowlist policy verified.');

  console.log('3. Testing Pilot Workflows A, B, C, BI Feed, Watchlists, NL Copilot, Radar & Executive Reports...');
  // Fresh empty workspace reports honestly (no fabricated feed or summary)
  const emptyFeed = await biOperatingSystemService.syncAndListFeed(wsB.id);
  assert.strictEqual(emptyFeed.events.length, 0, 'Empty workspace must show zero fabricated feed events');
  const emptyReport = biOperatingSystemService.generateExecutiveReport(wsB.id, 'EXECUTIVE_BRIEF');
  assert.strictEqual(emptyReport.hasSufficientData, false, 'Empty workspace report must disclose lack of evidence honestly');

  // Pilot B (SaaS Founder) & Pilot A (Agency): populate verified evidence, competitor diff, customer pain, market sizing
  await competitorIntelligenceService.analyzeCompetitor({
    workspaceId: wsA.id,
    competitorName: 'BuildBox',
    domainOrUrl: 'https://buildbox.example',
    includeWayback: false,
    htmlOverrides: [
      { url: 'https://buildbox.example/pricing', html: '<html><body><h1>Fast CI</h1><div><h3>Starter</h3><p>$0/mo free</p></div><div><h3>Pro</h3><p>$39/mo</p></div></body></html>' },
    ],
  });
  await new Promise((r) => setTimeout(r, 15));
  await competitorIntelligenceService.analyzeCompetitor({
    workspaceId: wsA.id,
    competitorName: 'BuildBox',
    domainOrUrl: 'https://buildbox.example',
    includeWayback: false,
    htmlOverrides: [
      { url: 'https://buildbox.example/pricing', html: '<html><body><h1>Enterprise Scale CI</h1><div><h3>Pro</h3><p>$79/mo per seat</p></div><div><h3>Enterprise</h3><p>Contact Sales</p></div></body></html>' },
    ],
  });
  await customerIntelligenceService.analyzeTopic({
    workspaceId: wsA.id,
    topic: 'CI Pricing Pain',
    signalOverrides: [
      { id: 'cs1', providerId: 'hacker_news_api', sourceUrl: 'https://news.ycombinator.com/item?id=11', title: 'High seat prices', excerpt: 'Teams switching due to BuildBox seat minimum pricing hike', sentiment: 'PAIN', engagementScore: 30, attributionText: 'HN', licenseTag: 'MIT' },
    ],
  });
  await marketSizingService.calculateAndPersist({
    workspaceId: wsA.id,
    marketName: 'B2B DevOps SaaS Global',
    regionCodes: ['USA'],
    currency: 'USD',
    totalAccounts: 20000,
    annualAcvNative: 3600,
    addressablePct: 35,
    targetSharePct: 4,
    includeLiveMacro: false,
  });

  // Agency Pilot (wsB) sets marketing_agencies blueprint cleanly (Pilot A) & Consulting report (Pilot C)
  await industryIntelligenceService.setActiveWorkspaceFramework(wsB.id, 'marketing_agencies');
  await marketSizingService.calculateAndPersist({
    workspaceId: wsB.id,
    marketName: 'Agency Retainer Clients North America',
    regionCodes: ['USA'],
    currency: 'USD',
    totalAccounts: 4000,
    annualAcvNative: 24000,
    addressablePct: 25,
    targetSharePct: 3,
    includeLiveMacro: false,
  });

  // Feed sync & read toggle
  const popFeed = await biOperatingSystemService.syncAndListFeed(wsA.id);
  assert.ok(popFeed.events.length >= 2, 'Feed must materialize real competitor & opportunity events');
  const firstEv = popFeed.events[0];
  const readEv = biOperatingSystemService.markFeedEventRead(wsA.id, firstEv.id);
  assert.ok(Boolean(readEv.readAt), 'markFeedEventRead must persist readAt timestamp');

  // Natural-language BI query answers strictly from workspace knowledge at $0
  const nlPricing = biOperatingSystemService.answerBusinessQuestion(wsA.id, 'How has competitor pricing changed?');
  assert.strictEqual(nlPricing.intent, 'COMPETITOR_AND_PRICING');
  assert.strictEqual(nlPricing.retrievalCostUsd, 0);
  assert.ok(nlPricing.answerSummary.includes('BuildBox'));

  // Radar & Capability Inventory
  const radar = biOperatingSystemService.getOpportunityAndRiskRadar(wsA.id);
  assert.ok(radar.risks.length >= 1, 'Radar should surface pricing instability warning');
  const caps = biOperatingSystemService.getLiveSystemCapabilityInventory(wsA.id);
  assert.strictEqual(caps.industryFrameworksCount, 10);
  assert.strictEqual(caps.autonomousAgentsCount, 10);
  assert.ok(caps.sqlForwardMigrationsCount >= 7);

  // Executive Report (populated)
  const execBrief = biOperatingSystemService.generateExecutiveReport(wsA.id, 'EXECUTIVE_BRIEF');
  assert.strictEqual(execBrief.hasSufficientData, true);
  assert.ok(execBrief.historicalChanges.length >= 1);

  console.log('   PASS: All 3 pilot domains, NL BI Copilot, Feed, Radar, Capabilities & Reports verified.');

  console.log('4. Testing HTTP Watchlists, Decisions + Linked Tasks, Reports, Cross-Tenant 403 Isolation...');
  const app = express();
  app.use(express.json());
  app.use('/api', apiRouter);
  const srv = http.createServer(app);
  await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r));
  const port = (srv.address() as any).port;
  const base = `http://127.0.0.1:${port}/api`;
  try {
    // Watchlist create + refresh
    const wRes = await fetch(`${base}/bi/watchlists`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authA.token}`, 'x-workspace-id': wsA.id },
      body: JSON.stringify({ targetType: 'COMPETITOR', label: 'BuildBox' }),
    });
    assert.strictEqual(wRes.status, 200);
    const wJson: any = await wRes.json();
    const watchId = wJson.item.id;

    const refRes = await fetch(`${base}/bi/watchlists/${encodeURIComponent(watchId)}/refresh`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${authA.token}`, 'x-workspace-id': wsA.id },
    });
    assert.strictEqual(refRes.status, 200);

    // Decision + linked task traceability
    const decRes = await fetch(`${base}/bi/decisions`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authA.token}`, 'x-workspace-id': wsA.id },
      body: JSON.stringify({
        title: 'Launch Transparent $39/mo Starter Counter-Page',
        rationale: 'BuildBox raised Pro to $79/mo and removed free tier',
        targetOutcome: '25 switcher trial signups in 30 days',
        alternativesRejected: ['Match $79/mo tier'],
        createTask: true,
      }),
    });
    assert.strictEqual(decRes.status, 200);
    const decJson: any = await decRes.json();
    assert.ok(decJson.linkedTaskId, 'Decision API must optionally create linked ExecutionTask');

    // Cross-tenant 403 block (Tenant B accessing Workspace A BI endpoints)
    for (const crossUrl of [`${base}/bi/feed`, `${base}/bi/watchlists`, `${base}/bi/radar`, `${base}/bi/reports/EXECUTIVE_BRIEF`]) {
      const r = await fetch(crossUrl, { headers: { Authorization: `Bearer ${authB.token}`, 'x-workspace-id': wsA.id } });
      assert.strictEqual(r.status, 403, `Cross-tenant read to ${crossUrl} MUST return 403`);
    }

    // Closed-beta billing gate & server-side invite admission verification
    const prevCheckout = process.env.RF_BILLING_CHECKOUT_ENABLED;
    const prevInvite = process.env.RF_BETA_INVITE_ONLY;
    const prevCodes = process.env.RF_BETA_INVITE_CODES;
    try {
      process.env.RF_BILLING_CHECKOUT_ENABLED = 'false';
      const paidBlocked = await fetch(`${base}/billing/create-order`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${authA.token}`, 'x-workspace-id': wsA.id },
        body: JSON.stringify({ planId: 'pro_managed', interval: 'MONTHLY' }),
      });
      assert.strictEqual(paidBlocked.status, 503, 'Paid plan checkout MUST stay disabled (503) in Closed Beta');

      process.env.RF_BETA_INVITE_ONLY = 'true';
      process.env.RF_BETA_INVITE_CODES = 'RF-BETA-TEST-01';
      const noInviteRes = await fetch(`${base}/auth/signup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: `no_inv_${ts}@example.com`, password: 'Password123!', name: 'No Invite' }),
      });
      assert.strictEqual(noInviteRes.status, 403, 'Closed beta signup without invite code MUST return 403');
      const withInviteRes = await fetch(`${base}/auth/signup`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          email: `yes_inv_${ts}@example.com`,
          password: 'Password123!',
          name: 'Valid Invite',
          inviteCode: 'RF-BETA-TEST-01',
        }),
      });
      assert.strictEqual(withInviteRes.status, 200, 'Closed beta signup with valid invite code MUST succeed');
    } finally {
      if (prevCheckout === undefined) delete process.env.RF_BILLING_CHECKOUT_ENABLED;
      else process.env.RF_BILLING_CHECKOUT_ENABLED = prevCheckout;
      if (prevInvite === undefined) delete process.env.RF_BETA_INVITE_ONLY;
      else process.env.RF_BETA_INVITE_ONLY = prevInvite;
      if (prevCodes === undefined) delete process.env.RF_BETA_INVITE_CODES;
      else process.env.RF_BETA_INVITE_CODES = prevCodes;
    }
  } finally {
    srv.closeAllConnections?.();
    await new Promise<void>((r) => srv.close(() => r()));
  }
  console.log('   PASS: HTTP BI OS endpoints, Decision->Task traceability & 403 tenant isolation verified.');

  // Optional / Mandatory Live Neon Migration 007 RLS Check
  const appUrl = (process.env.RF_TEST_DATABASE_URL || '').trim();
  const migUrl = (process.env.RF_TEST_MIGRATION_DATABASE_URL || appUrl).trim();
  if (requireNeon) {
    assert.ok(appUrl && process.env.RF_CONFIRM_ISOLATED_TEST_DB === 'true', '--require-neon requires RF_TEST_DATABASE_URL & RF_CONFIRM_ISOLATED_TEST_DB=true');
  }
  if (appUrl && process.env.RF_CONFIRM_ISOLATED_TEST_DB === 'true') {
    console.log('5. Verifying Live Neon Migration 007 FORCE RLS & Schema Check...');
    const migSql = neon(migUrl);
    const migRow = (await migSql`SELECT version FROM schema_migrations WHERE version = '007'`) as any[];
    assert.strictEqual(migRow.length, 1, 'Migration 007 must be recorded in schema_migrations');
    const appSqlA = neon(appUrl);
    const appSqlB = neon(appUrl);
    const wid = `wl_live_${ts}`;
    await appSqlA.transaction([
      appSqlA`SELECT set_config('app.current_workspace_id', ${wsA.id}, true)`,
      appSqlA`INSERT INTO bi_watchlists (id, workspace_id, target_type, target_key, label) VALUES (${wid}, ${wsA.id}, 'COMPETITOR', 'buildbox.example', 'BuildBox Live RLS')`,
    ]);
    const [, crossWatch] = (await appSqlB.transaction([
      appSqlB`SELECT set_config('app.current_workspace_id', ${wsB.id}, true)`,
      appSqlB`SELECT id FROM bi_watchlists WHERE id = ${wid}`,
    ])) as [any[], any[]];
    assert.strictEqual(crossWatch.length, 0, 'Neon rf_app_user MUST isolate bi_watchlists across tenants');
    await appSqlA.transaction([
      appSqlA`SELECT set_config('app.current_workspace_id', ${wsA.id}, true)`,
      appSqlA`DELETE FROM bi_watchlists WHERE id = ${wid}`,
    ]);
    console.log('   PASS: Live Neon Migration 007 & bi_watchlists FORCE RLS verified.');
  }

  console.log('\nPhase 5 Business Intelligence Operating System Suite: PASS (0 failed)');
}

runPhase5Tests().catch((err) => {
  console.error('Phase 5 Suite FAILED:', err);
  process.exit(1);
});
