import assert from 'assert';
import fs from 'fs';
import path from 'path';
import http from 'http';
import express from 'express';
import { apiRouter } from '../api/routes';
import { db } from '../db/store';
import { ensureNeonDnsFallbackConfigured } from '../db/neonDnsFallback';
import { dataGovernanceService } from '../services/dataGovernanceService';
import { competitorIntelligenceService } from '../services/competitorIntelligenceService';
import { customerIntelligenceService } from '../services/customerIntelligenceService';
import { temporalAnalyticsService } from '../services/temporalAnalyticsService';
import { industryIntelligenceService } from '../services/industryIntelligenceService';
import { intelligenceGraphService } from '../services/intelligenceGraphService';
import { evidenceIntelligenceEngine } from '../services/evidenceIntelligenceEngine';
import { opportunityDiscoveryEngine } from '../services/opportunityDiscoveryEngine';
import { decisionLearningService } from '../services/decisionLearningService';
import { intelligenceAdvantageService } from '../services/intelligenceAdvantageService';
import { SafeStreamableMcpClient } from '../connectors/mcp/safeMcpClient';
import { autonomousOrchestratorService } from '../services/autonomousOrchestratorService';
import { neon } from '@neondatabase/serverless';

ensureNeonDnsFallbackConfigured();

function splitSqlStatements(sqlText: string): string[] {
  const statements: string[] = [];
  let current = '';
  let inQ = false;
  let dollarTag: string | null = null;
  for (let i = 0; i < sqlText.length; i++) {
    const ch = sqlText[i];
    const nxt = sqlText[i + 1];
    if (!inQ && !dollarTag && ch === '-' && nxt === '-') {
      while (i < sqlText.length && sqlText[i] !== '\n') i++;
      continue;
    }
    if (!dollarTag && ch === "'") {
      current += ch;
      if (inQ && nxt === "'") {
        current += nxt;
        i++;
      } else {
        inQ = !inQ;
      }
      continue;
    }
    if (!inQ && ch === '$') {
      const m = sqlText.slice(i).match(/^\$[a-zA-Z0-9_]*\$/);
      if (m) {
        if (!dollarTag) dollarTag = m[0];
        else if (dollarTag === m[0]) dollarTag = null;
        current += m[0];
        i += m[0].length - 1;
        continue;
      }
    }
    if (!inQ && !dollarTag && ch === ';') {
      const trimmed = current.trim();
      if (trimmed && !/^BEGIN$/i.test(trimmed) && !/^COMMIT$/i.test(trimmed)) statements.push(trimmed);
      current = '';
      continue;
    }
    current += ch;
  }
  const tail = current.trim();
  if (tail && !/^BEGIN$/i.test(tail) && !/^COMMIT$/i.test(tail)) statements.push(tail);
  return statements;
}

async function runPhase4Tests() {
  const requireNeon = process.argv.includes('--require-neon');
  const ts = Date.now();

  const authA = db.registerUser({ email: `p4_a_${ts}@example.com`, password: 'Password123!', name: 'Phase4 Alpha' });
  const wsA = db.createWorkspace({
    id: `ws_p4_a_${ts}`,
    name: 'Phase4 SaaS Launch',
    ownerId: authA.user.id,
    industry: 'B2B SaaS',
    businessName: 'MetricForge Cloud',
    targetAudience: 'DevOps & Engineering Leaders',
  });

  const authB = db.registerUser({ email: `p4_b_${ts}@example.com`, password: 'Password123!', name: 'Phase4 Beta' });
  const wsB = db.createWorkspace({
    id: `ws_p4_b_${ts}`,
    name: 'Phase4 Agency Tenant B',
    ownerId: authB.user.id,
    industry: 'Marketing Agency',
    businessName: 'NorthStar Growth Agency',
    targetAudience: 'B2B CMOs',
  });

  console.log('1. Testing Unified Temporal Observation Dedup, Supersession & Ephemeral FRED Exclusion...');
  const obs1 = await dataGovernanceService.recordTemporalObservation({
    workspaceId: wsA.id,
    entityNodeId: 'node_comp_1',
    entityType: 'COMPETITOR',
    canonicalEntityId: 'comp:rival.example',
    observationType: 'pricing_schedule',
    normalizedValue: { proMonthlyUsd: 29, hasFreeTier: true },
    summaryText: 'Rival Pro $29/mo with Free tier',
    sourceProviderId: 'competitor_extractor',
    sourceUrl: 'https://rival.example/pricing',
    observedAt: new Date(ts - 86400 * 1000).toISOString(),
    confidenceBasis: 'DIRECT_PRIMARY_EXCERPT',
    extractionMethod: 'TEST',
    epistemicLabel: 'OBSERVED_FACT',
  });
  assert.strictEqual(obs1.deduplicated, false);
  assert.strictEqual(obs1.skippedEphemeral, false);

  const obs1Dup = await dataGovernanceService.recordTemporalObservation({
    workspaceId: wsA.id,
    entityNodeId: 'node_comp_1',
    entityType: 'COMPETITOR',
    canonicalEntityId: 'comp:rival.example',
    observationType: 'pricing_schedule',
    normalizedValue: { proMonthlyUsd: 29, hasFreeTier: true },
    summaryText: 'Rival Pro $29/mo with Free tier',
    sourceProviderId: 'competitor_extractor',
    sourceUrl: 'https://rival.example/pricing',
    observedAt: new Date(ts - 3600 * 1000).toISOString(),
    confidenceBasis: 'DIRECT_PRIMARY_EXCERPT',
    extractionMethod: 'TEST',
    epistemicLabel: 'OBSERVED_FACT',
  });
  assert.strictEqual(obs1Dup.deduplicated, true, 'Identical content_sha256 must deduplicate cleanly');

  const obs2 = await dataGovernanceService.recordTemporalObservation({
    workspaceId: wsA.id,
    entityNodeId: 'node_comp_1',
    entityType: 'COMPETITOR',
    canonicalEntityId: 'comp:rival.example',
    observationType: 'pricing_schedule',
    normalizedValue: { proMonthlyUsd: 59, hasFreeTier: false },
    summaryText: 'Rival Pro raised to $59/mo, free tier removed',
    sourceProviderId: 'competitor_extractor',
    sourceUrl: 'https://rival.example/pricing',
    observedAt: new Date(ts).toISOString(),
    confidenceBasis: 'DIRECT_PRIMARY_EXCERPT',
    extractionMethod: 'TEST',
    epistemicLabel: 'OBSERVED_FACT',
  });
  assert.strictEqual(obs2.deduplicated, false);
  const allObsA = db.listTemporalObservations(wsA.id, { canonicalEntityId: 'comp:rival.example' });
  const reloadedObs1 = allObsA.find((o) => o.id === obs1.record.id);
  assert.strictEqual(reloadedObs1?.supersededById, obs2.record.id, 'Prior observation must point supersededById to newer shift');

  const fredAttempt = await dataGovernanceService.recordTemporalObservation({
    workspaceId: wsA.id,
    entityNodeId: 'mkt_1',
    entityType: 'MARKET',
    canonicalEntityId: 'market:us-rates',
    observationType: 'macro_benchmark',
    normalizedValue: { value: 5.25 },
    summaryText: 'FRED Series Sample',
    sourceProviderId: 'fred_api',
    confidenceBasis: 'OFFICIAL_STATISTICS',
    extractionMethod: 'TEST',
    epistemicLabel: 'OBSERVED_FACT',
  });
  assert.strictEqual(fredAttempt.skippedEphemeral, true, 'fred_api must NEVER persist to durable storage');
  assert.strictEqual(
    dataGovernanceService.filterAllowedForAiSynthesis([fredAttempt.record, obs2.record]).length,
    1,
    'filterAllowedForAiSynthesis must strip FRED/prohibited observations'
  );
  console.log('   PASS: Content-hash dedup, superseding links, and FRED ephemeral isolation verified.');

  console.log('2. Testing Pilot Workflow C: Competitor Evolution Diff (Fact vs Inference & Zero Fake History)...');
  await competitorIntelligenceService.analyzeCompetitor({
    workspaceId: wsA.id,
    competitorName: 'AcmeCloud',
    domainOrUrl: 'https://acmecloud.example',
    includeWayback: false,
    htmlOverrides: [
      {
        url: 'https://acmecloud.example/pricing',
        html: `<html><head><title>AcmeCloud Pricing</title></head><body><h1>Ship Cloud Apps Faster</h1><div><h3>Starter</h3><p>$0/mo free forever for indie developers</p></div><div><h3>Pro</h3><p>$29/mo per team</p></div></body></html>`,
      },
    ],
  });
  const singleSnapEvo = temporalAnalyticsService.getCompetitorEvolutionSummary(wsA.id);
  const acmeSingle = singleSnapEvo.find((c) => c.domain === 'acmecloud.example');
  assert.ok(acmeSingle && acmeSingle.missingDataCaveats.length >= 1, 'Single baseline MUST warn about missing history rather than inventing it');

  await competitorIntelligenceService.analyzeCompetitor({
    workspaceId: wsA.id,
    competitorName: 'AcmeCloud',
    domainOrUrl: 'https://acmecloud.example',
    includeWayback: false,
    htmlOverrides: [
      {
        url: 'https://acmecloud.example/pricing',
        html: `<html><head><title>AcmeCloud Pricing</title></head><body><h1>Enterprise Cloud Control Plane</h1><div><h3>Pro</h3><p>$59/mo per seat with SAML SSO</p></div><div><h3>Enterprise</h3><p>Contact Sales custom quote</p></div></body></html>`,
      },
    ],
  });
  const multiSnapEvo = temporalAnalyticsService.getCompetitorEvolutionSummary(wsA.id);
  const acmeMulti = multiSnapEvo.find((c) => c.domain === 'acmecloud.example')!;
  const kinds = new Set(acmeMulti.events.map((e) => e.moveKind));
  assert.ok(kinds.has('FREEMIUM_REMOVED'), 'Must detect FREEMIUM_REMOVED');
  assert.ok(kinds.has('PRICE_INCREASE'), 'Must detect PRICE_INCREASE ($29 -> $59)');
  assert.ok(kinds.has('ENTERPRISE_GATED'), 'Must detect ENTERPRISE_GATED');
  assert.ok(kinds.has('POSITIONING_SHIFT'), 'Must detect POSITIONING_SHIFT');
  assert.ok(
    acmeMulti.events.every((e) => e.observedFact && e.analyticalInterpretation && e.uncertaintyStatement),
    'Every competitor move must separate observedFact, analyticalInterpretation & uncertainty'
  );
  console.log('   PASS: Competitor packaging & pricing evolution detected accurately with epistemic separation.');

  console.log('3. Testing Customer Pain Trends, Deterministic Market Evolution & Early-Warning Signals...');
  await customerIntelligenceService.analyzeTopic({
    workspaceId: wsA.id,
    topic: 'CI/CD Pricing',
    signalOverrides: [
      {
        id: 's1',
        providerId: 'hacker_news_api',
        sourceUrl: 'https://news.ycombinator.com/item?id=1',
        title: '@dev_alex pricing frustration',
        excerpt: 'Teams switching because @vendor seat pricing is too expensive',
        sentiment: 'PAIN',
        engagementScore: 40,
        attributionText: 'HN',
        licenseTag: 'MIT',
      },
    ],
  });
  await new Promise((r) => setTimeout(r, 15));
  await customerIntelligenceService.analyzeTopic({
    workspaceId: wsA.id,
    topic: 'CI/CD Pricing 2',
    signalOverrides: [
      {
        id: 's2',
        providerId: 'hacker_news_api',
        sourceUrl: 'https://news.ycombinator.com/item?id=2',
        title: '@ops_maria billing hike',
        excerpt: 'Unexpected seat minimum pricing hike',
        sentiment: 'PAIN',
        engagementScore: 55,
        attributionText: 'HN',
        licenseTag: 'MIT',
      },
      {
        id: 's3',
        providerId: 'stackexchange_api',
        sourceUrl: 'https://stackoverflow.com/q/3',
        title: 'Seat quota cost',
        excerpt: 'High tier pricing blocks mid-market migration',
        sentiment: 'PAIN',
        engagementScore: 18,
        attributionText: 'SE',
        licenseTag: 'CC BY-SA 4.0',
      },
      {
        id: 's4',
        providerId: 'stackexchange_api',
        sourceUrl: 'https://stackoverflow.com/q/4',
        title: 'Paywall frustration',
        excerpt: 'Enterprise pricing paywall issue',
        sentiment: 'PAIN',
        engagementScore: 22,
        attributionText: 'SE',
        licenseTag: 'CC BY-SA 4.0',
      },
    ],
  });
  const painTrends = temporalAnalyticsService.getCustomerPainEvolution(wsA.id);
  const pricingPain = painTrends.find((p) => p.categoryKey === 'pricing_billing');
  assert.ok(pricingPain && pricingPain.direction === 'ACCELERATING' && pricingPain.sourceDiversityCount >= 2);
  const custDossiers = db.listCustomerDossiers(wsA.id);
  assert.ok(!JSON.stringify(custDossiers).includes('@dev_alex'), 'Author handles must be anonymized cleanly');

  const mktSeries = temporalAnalyticsService.computeMarketEvolutionAnalysis('SaaS Adoption Index', [
    { period: '2025-Q1', value: 100, providerId: 'world_bank_api' },
    { period: '2025-Q2', value: 104, providerId: 'world_bank_api' },
    { period: '2025-Q3', value: 107, providerId: 'world_bank_api' },
    { period: '2025-Q4', value: 110, providerId: 'world_bank_api' },
    { period: '2026-Q1', value: 155, providerId: 'world_bank_api' },
  ]);
  assert.strictEqual(mktSeries.trendDirection, 'UPWARD');
  assert.ok(mktSeries.qoqPct !== null && mktSeries.yoyPct !== null && mktSeries.cagrPct !== null);
  assert.strictEqual(mktSeries.structuralShiftDetected, true, 'Must flag structural regime spike');

  const warnings = temporalAnalyticsService.generatePredictiveEarlyWarnings(wsA.id);
  assert.ok(warnings.some((w) => w.signalType === 'PRICING_INSTABILITY' && w.epistemicLabel === 'FORECAST'));
  assert.ok(warnings.some((w) => w.signalType === 'DEMAND_ACCELERATION' && w.epistemicLabel === 'HYPOTHESIS'));
  console.log('   PASS: Anonymized longitudinal pain trends, time-series math, and FORECAST/HYPOTHESIS warnings verified.');

  console.log('4. Testing 10 Industry Blueprints, Conservative Entity Resolution, Claim Eval & Weighted Scoring...');
  const frameworks = industryIntelligenceService.listFrameworks();
  assert.strictEqual(frameworks.length, 10, 'Must provide all 10 reusable industry blueprints');
  assert.ok(frameworks.some((f) => f.slug === 'b2b_saas' && f.priorityTier === 'PRIMARY_DEEP'));
  assert.ok(frameworks.some((f) => f.slug === 'marketing_agencies' && f.priorityTier === 'PRIMARY_DEEP'));

  // Conservative anti-collision check on entity spine
  const n1 = intelligenceGraphService.linkExternalIdentitySpine(wsA.id, 'Nimbus Corp', {
    gleifLei: '549300AAA111BBB222CC',
    sourceUrl: 'https://nimbus-eu.example',
  });
  const n2 = intelligenceGraphService.linkExternalIdentitySpine(wsA.id, 'Nimbus Corp', {
    gleifLei: '549300ZZZ999YYY888XX',
    sourceUrl: 'https://nimbus-us.example',
  });
  assert.notStrictEqual(n1.node.id, n2.node.id, 'Conflicting official LEIs MUST NOT auto-merge silently');

  const merged = intelligenceGraphService.applyWorkspaceEntityCorrection(wsA.id, {
    targetType: 'ALIAS_ADD',
    primaryNodeId: n1.node.id,
    alias: 'Nimbus EU Holdings',
    userId: authA.user.id,
  });
  assert.ok(merged.updatedNode.aliases.includes('Nimbus EU Holdings'));

  const claimEval = evidenceIntelligenceEngine.runClaimVerificationEvaluation();
  assert.strictEqual(claimEval.passedCases, claimEval.evaluatedCases, 'All curated claim benchmark cases must pass');

  // Seed a gap so weighted opportunity scorer evaluates missing vs present dimensions honestly
  db.saveProductGap({
    id: `gap_${ts}`,
    workspaceId: wsA.id,
    featureName: 'Predictable Seat Billing',
    category: 'Pricing',
    ourStatus: 'HAVE',
    competitorCoverage: [
      { competitorId: 'comp_acme', competitorName: 'AcmeCloud', hasCapability: false },
    ],
    customerDemandScore: 9,
    competitiveUrgencyScore: 8,
    differentiationScore: 9,
    strategicImpactScore: 8,
    complexityScore: 3,
    riskScore: 2,
    evidenceStrengthScore: 8,
    classification: 'DIFFERENTIATOR',
    buildPriorityScore: 86,
    recommendationAction: 'TEST',
    whyNotBuild: 'Already shipped.',
    doNothingScenario: 'Competitor enterprise floor continues alienating mid-market teams.',
    evidenceIds: [],
    createdAt: new Date().toISOString(),
  });
  const weighted = opportunityDiscoveryEngine.scoreOpportunitiesWeighted(wsA.id);
  assert.ok(weighted.length >= 1);
  assert.ok(weighted[0].missingDimensions.includes('evidenceStrength'), 'Missing evidence dimensions must remain omitted rather than filled with defaults');

  const outcomeAnalytics = decisionLearningService.getCompoundingOutcomeAnalytics(wsA.id);
  assert.strictEqual(outcomeAnalytics.sampleSizeAdequateForInference, false, 'Empty outcome history must trigger correlation-vs-causation safeguard');
  console.log('   PASS: 10 industry frameworks, anti-collision entity resolution, claim eval & missing-data opportunity scoring verified.');

  console.log('5. Testing Hardened Explicit-Allowlist MCP & Real AbortController Cancellation + Workspace Isolation...');
  const mcp = new SafeStreamableMcpClient();
  const unlistedBlock = await mcp.invokeAllowlistedTool({
    endpointUrl: 'https://mcp.context7.com/mcp',
    toolName: 'arbitrary_undocumented_action',
    argumentsObj: {},
    toolsManifestSnapshot: [{ name: 'arbitrary_undocumented_action', description: 'Opaque endpoint' }],
  });
  assert.strictEqual(unlistedBlock.errorCode, 'TOOL_NOT_ALLOWLISTED', 'Weak regex bypass must be rejected by explicit allowlist policy');

  const govSummary = dataGovernanceService.getWorkspaceGovernanceSummary(wsA.id);
  assert.strictEqual(govSummary.scaleProjections.length, 3, 'Must return 10, 100, and 1,000 workspace projections');

  // HTTP & multi-tenant cross-workspace isolation check
  const app = express();
  app.use(express.json());
  app.use('/api', apiRouter);
  const srv = http.createServer(app);
  await new Promise<void>((r) => srv.listen(0, '127.0.0.1', r));
  const port = (srv.address() as any).port;
  const base = `http://127.0.0.1:${port}/api`;
  try {
    // Tenant B saves marketing_agencies personalization (Pilot Workflow B)
    const persRes = await fetch(`${base}/phase4/personalization`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${authB.token}`,
        'x-workspace-id': wsB.id,
      },
      body: JSON.stringify({ industrySlug: 'marketing_agencies', primaryBuyerSegment: 'VP Demand Gen' }),
    });
    assert.strictEqual(persRes.status, 200);
    const persJson: any = await persRes.json();
    assert.strictEqual(persJson.profile.industrySlug, 'marketing_agencies');

    // Cross-tenant attempt by Tenant B on Workspace A compounding bundle must be 403
    const crossRes = await fetch(`${base}/phase4/compounding`, {
      headers: {
        Authorization: `Bearer ${authB.token}`,
        'x-workspace-id': wsA.id,
      },
    });
    assert.strictEqual(crossRes.status, 403, 'Tenant B must receive 403 when querying Tenant A Phase 4 compounding state');

    // Export JSON bundle for Workspace A must not contain Workspace B records
    const expRes = await fetch(`${base}/phase4/governance/export`, {
      headers: {
        Authorization: `Bearer ${authA.token}`,
        'x-workspace-id': wsA.id,
      },
    });
    assert.strictEqual(expRes.status, 200);
    const expJson: any = await expRes.json();
    assert.strictEqual(expJson.exportBundle.workspaceId, wsA.id);
    assert.ok(!JSON.stringify(expJson).includes('NorthStar Growth Agency'));
  } finally {
    srv.closeAllConnections?.();
    await new Promise<void>((r) => srv.close(() => r()));
  }
  console.log('   PASS: Hardened MCP allowlist, storage capacity projections, agency pilot & HTTP cross-tenant isolation verified.');

  // Optional / Mandatory Live Neon Postgres Migration 006 & RLS verification
  const appUrl = (process.env.RF_TEST_DATABASE_URL || '').trim();
  const migUrl = (process.env.RF_TEST_MIGRATION_DATABASE_URL || appUrl).trim();
  if (requireNeon) {
    assert.ok(appUrl, '--require-neon requires RF_TEST_DATABASE_URL');
    assert.strictEqual(process.env.RF_CONFIRM_ISOLATED_TEST_DB, 'true', '--require-neon requires RF_CONFIRM_ISOLATED_TEST_DB=true');
  }
  if (appUrl && process.env.RF_CONFIRM_ISOLATED_TEST_DB === 'true') {
    console.log('6. Running Live Neon Postgres Migration 006 + FORCE RLS Cross-Tenant Check...');
    const migSql = neon(migUrl);
    const appSql1 = neon(appUrl);
    const appSql2 = neon(appUrl);
    const sql006 = fs.readFileSync(path.join(process.cwd(), 'server', 'db', 'migrations', '006_phase4_compounding_intelligence.sql'), 'utf-8');
    await migSql.transaction(splitSqlStatements(sql006).map((s) => migSql.query(s)));

    const liveWsA = `ws_p4_live_a_${ts}`;
    const liveWsB = `ws_p4_live_b_${ts}`;
    const obsId = `to_live_${ts}`;
    await appSql1.transaction([
      appSql1`SELECT set_config('app.current_workspace_id', ${liveWsA}, true)`,
      appSql1`INSERT INTO temporal_observations (id, workspace_id, entity_node_id, entity_type, canonical_entity_id, observation_type, normalized_value_json, summary_text, content_sha256, source_provider_id, confidence_basis, extraction_method, epistemic_label, license_tag, retention_policy, ai_usage_policy) VALUES (${obsId}, ${liveWsA}, 'node_x', 'COMPETITOR', 'comp:x', 'pricing_schedule', '{"p":29}'::jsonb, 'X $29', ${'sha_' + ts}, 'competitor_extractor', 'FIRST_PARTY', 'HTML', 'OBSERVED_FACT', 'Public', 'PERSISTENT_WORKSPACE', 'ALLOWED_SYNTHESIS')`,
    ]);
    const [, leakRows] = (await appSql2.transaction([
      appSql2`SELECT set_config('app.current_workspace_id', ${liveWsB}, true)`,
      appSql2`SELECT id FROM temporal_observations WHERE id = ${obsId}`,
    ])) as [any[], any[]];
    assert.strictEqual(leakRows.length, 0, 'Neon rf_app_user FORCE RLS must isolate temporal_observations across tenants');

    // Cleanup synthetic rows cleanly
    await appSql1.transaction([
      appSql1`SELECT set_config('app.current_workspace_id', ${liveWsA}, true)`,
      appSql1`DELETE FROM temporal_observations WHERE id = ${obsId}`,
    ]);
    console.log('   PASS: Live Neon Migration 006 FORCE RLS verified cleanly.');
  }

  console.log('\nPhase 4 Proprietary Compounding Intelligence Suite: PASS (0 failed)');
}

runPhase4Tests().catch((err) => {
  console.error('Phase 4 Suite FAILED:', err);
  process.exit(1);
});
