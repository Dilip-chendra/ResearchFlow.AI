import assert from 'assert';
import express from 'express';
import http from 'http';
import { apiRouter } from '../api/routes';
import { db } from '../db/store';
import { extractCompetitorSignalsFromHtml } from '../crawler/competitorExtractor';
import { competitorIntelligenceService } from '../services/competitorIntelligenceService';
import { waybackAdapter } from '../connectors/providers/waybackAdapter';
import { universalProviderGateway } from '../connectors/gateway/providerGateway';
import { freeProviderRegistry } from '../connectors/gateway/providerRegistry';

async function runPhase2ACompetitorTests() {
  await db.ensureHydrated();
  const ts = Date.now();

  console.log('1. Verifying Wayback CDX adapter registration, quota policy & normalization...');
  const rec = freeProviderRegistry.getRecord('internet_archive_wayback');
  assert.ok(rec, 'internet_archive_wayback must be registered in freeProviderRegistry');
  assert.strictEqual(rec!.enabled, true);
  assert.strictEqual(rec!.manifest.creditCardRequired, false);
  const reqSpec = await waybackAdapter.buildRequest({ url: 'https://example.com/pricing', limit: 4 });
  assert.ok(reqSpec.url.startsWith('https://web.archive.org/cdx/search/cdx?'));

  const normalizedWb = waybackAdapter.normalizeResponse(
    [
      ['timestamp', 'original', 'statuscode', 'digest', 'mimetype'],
      ['20251015091200', 'https://example.com/pricing', '200', 'ABCDEF123456', 'text/html'],
    ],
    reqSpec.url,
    { workspaceId: 'ws_p2a', capability: 'cdx_snapshots', params: { url: 'example.com/pricing' } }
  );
  assert.strictEqual(normalizedWb.observations.length, 1);
  assert.ok(normalizedWb.observations[0].sourceUrl.includes('https://web.archive.org/web/20251015091200/'));
  console.log('   PASS: Wayback CDX adapter verified.');

  console.log('2. Testing deterministic HTML + JSON-LD pricing, features & gap extraction...');
  const samplePricingHtml = `
    <html>
      <head>
        <title>AcmeCloud — Pricing & Plans</title>
        <meta name="description" content="Built for developers and growing teams." />
        <script type="application/ld+json">
          {"@type":"SoftwareApplication","name":"AcmeCloud Core","offers":{"price":"0","priceCurrency":"USD","name":"Starter Free"}}
        </script>
      </head>
      <body>
        <h1>Simple developer workflow orchestration</h1>
        <section>
          <h3>Starter Free</h3>
          <p>$0/mo free tier for indie developers</p>
          <ul><li>Up to 3 projects</li><li>Community support</li></ul>
        </section>
        <section>
          <h3>Growth Plan</h3>
          <p>$49/mo per team for scaling teams and marketing teams</p>
          <ul><li>Unlimited workflows</li><li>Priority API access</li></ul>
        </section>
        <section>
          <h3>Enterprise</h3>
          <p>Contact Sales for SAML SSO, Audit Logs, and SOC 2 compliance</p>
        </section>
      </body>
    </html>
  `;
  const parsed = extractCompetitorSignalsFromHtml(samplePricingHtml, 'https://acmecloud.example/pricing');
  assert.ok(parsed.pricingTiers.some((t) => t.billingCycle === 'FREE'));
  assert.ok(parsed.pricingTiers.some((t) => t.numericAmount === 49 && t.currency === 'USD'));
  assert.ok(parsed.pricingTiers.some((t) => t.contactSales === true));
  assert.ok(parsed.targetSegments.includes('Enterprise'));
  assert.ok(parsed.weaknessesOrGaps.some((w) => /Contact Sales|SSO/i.test(w.claim)));
  console.log(`   PASS: Extracted ${parsed.pricingTiers.length} tiers, ${parsed.features.length} features, ${parsed.weaknessesOrGaps.length} gaps ($0 LLM).`);

  console.log('3. Testing zero-fabrication guard when competitor hides pricing...');
  const opaqueHtml = `<html><body><h1>Custom Solutions</h1><p>Book a demo with sales.</p></body></html>`;
  const opaqueParsed = extractCompetitorSignalsFromHtml(opaqueHtml, 'https://opaque.example/pricing');
  assert.strictEqual(opaqueParsed.pricingTiers.length, 0);

  console.log('4. Testing CompetitorIntelligenceService persistence, matrix, diffing, Task execution & multi-tenant IDOR isolation...');
  const app = express();
  app.use(express.json());
  app.use('/api', apiRouter);
  const server = http.createServer(app);
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const port = (server.address() as any).port;
  const base = `http://127.0.0.1:${port}/api`;

  try {
    const authA = db.registerUser({ email: `p2a_a_${ts}@example.com`, password: 'Password123!', name: 'Phase2A User A' });
    const wsA = db.createWorkspace({
      id: `ws_p2a_a_${ts}`,
      name: 'Workspace A',
      businessName: 'Workspace A',
      description: 'Phase 2A Tenant A',
      industry: 'SaaS',
      targetAudience: 'CTOs',
      ownerId: authA.user.id,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    db.addMember({
      id: `mem_p2a_a_${ts}`,
      workspaceId: wsA.id,
      name: authA.user.name,
      email: authA.user.email,
      role: 'OWNER',
      title: 'Founder',
      department: 'Exec',
      joinedAt: new Date().toISOString(),
    });

    const authB = db.registerUser({ email: `p2a_b_${ts}@example.com`, password: 'Password123!', name: 'Phase2A User B' });
    const wsB = db.createWorkspace({
      id: `ws_p2a_b_${ts}`,
      name: 'Workspace B',
      businessName: 'Workspace B',
      description: 'Phase 2A Tenant B',
      industry: 'SaaS',
      targetAudience: 'CFOs',
      ownerId: authB.user.id,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    db.addMember({
      id: `mem_p2a_b_${ts}`,
      workspaceId: wsB.id,
      name: authB.user.name,
      email: authB.user.email,
      role: 'OWNER',
      title: 'CEO',
      department: 'Exec',
      joinedAt: new Date().toISOString(),
    });

    const dossierA = await competitorIntelligenceService.analyzeCompetitor({
      workspaceId: wsA.id,
      competitorName: 'AcmeCloud',
      domainOrUrl: 'https://acmecloud.example',
      includeWayback: false,
      htmlOverrides: [{ url: 'https://acmecloud.example/pricing', html: samplePricingHtml }],
    });
    assert.strictEqual(dossierA.pricingModel, 'FREEMIUM');
    assert.strictEqual(dossierA.hasFreeTier, true);
    assert.strictEqual(dossierA.startingMonthlyUsd, 49);
    assert.strictEqual(dossierA.retrievalCostUsd, 0);
    assert.ok(dossierA.opportunities.length >= 1);

    // Re-analyze with changed price to confirm historical snapshot diff detection
    const updatedHtml = samplePricingHtml.replace('$49/mo', '$69/mo');
    const dossierA2 = await competitorIntelligenceService.analyzeCompetitor({
      workspaceId: wsA.id,
      competitorName: 'AcmeCloud',
      domainOrUrl: 'https://acmecloud.example',
      includeWayback: false,
      htmlOverrides: [{ url: 'https://acmecloud.example/pricing', html: updatedHtml }],
    });
    assert.strictEqual(dossierA2.id, dossierA.id);
    assert.strictEqual(dossierA2.historicalSnapshots[0].changedSincePrevious, true);

    // Verify Workspace A reads matrix & converts opportunity -> ExecutionTask
    const listA = await fetch(`${base}/competitors`, {
      headers: { Authorization: `Bearer ${authA.token}`, 'x-workspace-id': wsA.id },
    });
    assert.strictEqual(listA.status, 200);
    const listAJson: any = await listA.json();
    assert.strictEqual(listAJson.matrix.length, 1);

    const taskRes = await fetch(`${base}/competitors/${dossierA.id}/create-task`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${authA.token}`,
        'x-workspace-id': wsA.id,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ opportunityIndex: 0 }),
    });
    assert.strictEqual(taskRes.status, 200);
    const taskJson: any = await taskRes.json();
    assert.ok(taskJson.task?.id);

    // Cross-tenant IDOR check: Workspace B CANNOT see, query history, convert task, or delete Workspace A dossier
    const listB = await fetch(`${base}/competitors`, {
      headers: { Authorization: `Bearer ${authB.token}`, 'x-workspace-id': wsB.id },
    });
    const listBJson: any = await listB.json();
    assert.strictEqual(listBJson.matrix.length, 0, 'Workspace B must NOT see Workspace A competitors');

    const idorHist = await fetch(`${base}/competitors/${dossierA.id}/history`, {
      headers: { Authorization: `Bearer ${authB.token}`, 'x-workspace-id': wsB.id },
    });
    assert.strictEqual(idorHist.status, 404);

    const idorDel = await fetch(`${base}/competitors/${dossierA.id}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${authB.token}`, 'x-workspace-id': wsB.id },
    });
    assert.strictEqual(idorDel.status, 404);
    console.log('   PASS: Phase 2A dossier, diffing, task conversion & tenant isolation verified.');

    if (process.argv.includes('--live')) {
      console.log('5. Running LIVE Wayback CDX smoke test ($0 spend)...');
      const liveWb = await universalProviderGateway.execute('internet_archive_wayback', {
        workspaceId: wsA.id,
        capability: 'cdx_snapshots',
        params: { url: 'cloudflare.com', limit: 3 },
      });
      assert.strictEqual(liveWb.ok, true, `Wayback live check failed: ${liveWb.error}`);
      assert.ok(liveWb.observations.length > 0, 'Wayback live returned 0 observations');
      console.log(`   PASS: Wayback CDX returned ${liveWb.observations.length} snapshot(s) in ${liveWb.latencyMs}ms ($0).`);
    }

    console.log('\nPhase 2A Competitor Intelligence Suite: PASS (0 failed)');
  } finally {
    server.closeAllConnections?.();
    await new Promise<void>((r) => server.close(() => r()));
  }
}

runPhase2ACompetitorTests().catch((err) => {
  console.error('Phase 2A Competitor Intelligence Suite FAILED:', err);
  process.exitCode = 1;
});
