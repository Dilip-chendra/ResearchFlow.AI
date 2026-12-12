import assert from 'assert';
import express from 'express';
import http from 'http';
import { apiRouter } from '../api/routes';
import { db } from '../db/store';
import { imfAdapter } from '../connectors/providers/imfAdapter';
import { eurostatAdapter } from '../connectors/providers/eurostatAdapter';
import { freeProviderRegistry } from '../connectors/gateway/providerRegistry';
import { universalProviderGateway } from '../connectors/gateway/providerGateway';
import {
  computeDeterministicCagrPct,
  computeDeterministicYoyPct,
  marketSizingService,
} from '../services/marketSizingService';

async function runPhase2CMarketTests() {
  await db.ensureHydrated();
  const ts = Date.now();

  console.log('1. Verifying Phase 2C provider registry + licensing compliance...');
  const imfRec = freeProviderRegistry.getRecord('imf_sdmx_api');
  const euRec = freeProviderRegistry.getRecord('eurostat_api');
  const oecdRec = freeProviderRegistry.getRecord('oecd_sdmx_api');
  const censusRec = freeProviderRegistry.getRecord('us_census_api');
  const indiaRec = freeProviderRegistry.getRecord('data_gov_in_api');
  const fredRec = freeProviderRegistry.getRecord('fred_api');
  assert.ok(imfRec?.enabled && euRec?.enabled && oecdRec?.enabled);
  assert.ok(censusRec && indiaRec);
  assert.ok(oecdRec?.manifest.licenseTag.includes('No OECD Logo'));
  assert.ok(indiaRec?.manifest.attributionRequired);
  // Strict FRED zero-cache compliance check must NEVER regress
  assert.strictEqual(fredRec?.manifest.ratePolicy.cacheTtlSeconds, 0);
  assert.strictEqual(fredRec?.manifest.ratePolicy.sharedPublicCachePermitted, false);

  const imfNorm = imfAdapter.normalizeResponse(
    { values: { NGDP_RPCH: { USA: { '2024': 2.8, '2025': 2.2 }, IND: { '2024': 7.0, '2025': 6.5 } } } },
    'https://www.imf.org/external/datamapper/api/v1/NGDP_RPCH',
    { workspaceId: 'ws_p2c', capability: 'weo_indicator', params: { indicator: 'NGDP_RPCH', countries: ['USA', 'IND'] } }
  );
  assert.strictEqual(imfNorm.observations.length, 2);
  assert.strictEqual(imfNorm.observations[0].confidenceBasis, 'OFFICIAL_STATISTICS');

  const euNorm = eurostatAdapter.normalizeResponse(
    {
      label: 'Digital Skills',
      updated: '2026-04-17T11:00:00Z',
      value: { '0': 51.2, '1': 54.8 },
      dimension: { time: { category: { label: { '2023': '2023', '2025': '2025' } } } },
    },
    'https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/isoc_sk_dskl_i21',
    { workspaceId: 'ws_p2c', capability: 'dataset_indicator', params: { dataset: 'isoc_sk_dskl_i21', geo: 'DE' } }
  );
  assert.strictEqual(euNorm.observations.length, 1);
  assert.strictEqual(euNorm.observations[0].numericalValue, 54.8);
  console.log('   PASS: Providers, CC/NDSAP/No-OECD-Logo compliance & FRED zero-cache verified.');

  console.log('2. Testing deterministic TAM / SAM / SOM / CAGR / YoY math (0 LLM tokens)...');
  assert.strictEqual(computeDeterministicCagrPct(100, 133.1, 3), 10);
  assert.strictEqual(computeDeterministicYoyPct(100, 125), 25);

  const app = express();
  app.use(express.json());
  app.use('/api', apiRouter);
  const server = http.createServer(app);
  await new Promise<void>((r) => server.listen(0, '127.0.0.1', r));
  const port = (server.address() as any).port;
  const base = `http://127.0.0.1:${port}/api`;

  try {
    const authA = db.registerUser({ email: `p2c_a_${ts}@example.com`, password: 'Password123!', name: 'P2C A' });
    const wsA = db.createWorkspace({
      id: `ws_p2c_a_${ts}`,
      name: 'P2C WS A',
      businessName: 'P2C A',
      description: 'Sizing A',
      industry: 'SaaS',
      targetAudience: 'Founders',
      ownerId: authA.user.id,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    db.addMember({
      id: `mem_p2c_a_${ts}`,
      workspaceId: wsA.id,
      name: authA.user.name,
      email: authA.user.email,
      role: 'OWNER',
      title: 'CEO',
      department: 'Exec',
      joinedAt: new Date().toISOString(),
    });

    const authB = db.registerUser({ email: `p2c_b_${ts}@example.com`, password: 'Password123!', name: 'P2C B' });
    const wsB = db.createWorkspace({
      id: `ws_p2c_b_${ts}`,
      name: 'P2C WS B',
      businessName: 'P2C B',
      description: 'Sizing B',
      industry: 'SaaS',
      targetAudience: 'Founders',
      ownerId: authB.user.id,
      createdAt: new Date().toISOString(),
      updatedAt: new Date().toISOString(),
    });
    db.addMember({
      id: `mem_p2c_b_${ts}`,
      workspaceId: wsB.id,
      name: authB.user.name,
      email: authB.user.email,
      role: 'OWNER',
      title: 'CFO',
      department: 'Finance',
      joinedAt: new Date().toISOString(),
    });

    const offlineReport = await marketSizingService.calculateAndPersist({
      workspaceId: wsA.id,
      marketName: 'European Compliance SaaS',
      regionCodes: ['DEU'],
      currency: 'EUR',
      totalAccounts: 10000,
      annualAcvNative: 1000,
      addressablePct: 40,
      targetSharePct: 5,
      baselineAnnualRevenueUsd: 100000,
      targetEndRevenueUsd: 133100,
      horizonYears: 3,
      includeLiveMacro: false,
    });
    assert.strictEqual(offlineReport.llmTokensUsed, 0);
    assert.strictEqual(offlineReport.retrievalCostUsd, 0);
    assert.strictEqual(offlineReport.cagrPct, 10);
    assert.strictEqual(offlineReport.yoyGrowthPct, 33.1);
    assert.strictEqual(offlineReport.projectionSeries.length, 4);
    assert.ok(offlineReport.formulaAudits.some((f) => f.metric === 'TAM'));

    const taskRes = await fetch(`${base}/market-sizing/${offlineReport.id}/create-task`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${authA.token}`, 'x-workspace-id': wsA.id },
    });
    assert.strictEqual(taskRes.status, 200);
    const taskJson: any = await taskRes.json();
    assert.ok(taskJson.task?.id);

    // Cross-tenant IDOR verification
    const listB = await fetch(`${base}/market-sizing`, {
      headers: { Authorization: `Bearer ${authB.token}`, 'x-workspace-id': wsB.id },
    });
    const listBJson: any = await listB.json();
    assert.strictEqual(listBJson.reports.length, 0);

    const idorTask = await fetch(`${base}/market-sizing/${offlineReport.id}/create-task`, {
      method: 'POST',
      headers: { Authorization: `Bearer ${authB.token}`, 'x-workspace-id': wsB.id },
    });
    assert.strictEqual(idorTask.status, 404);
    console.log('   PASS: Deterministic TAM/SAM/SOM/CAGR, task execution & tenant IDOR verified.');

    if (process.argv.includes('--live')) {
      console.log('3. Running LIVE IMF WEO + Eurostat + end-to-end live calculation ($0)...');
      const [liveImf, liveEu] = await Promise.all([
        universalProviderGateway.execute('imf_sdmx_api', {
          workspaceId: wsA.id,
          capability: 'weo_indicator',
          params: { indicator: 'NGDP_RPCH', countries: ['USA', 'IND'], startYear: 2024, endYear: 2026 },
        }),
        universalProviderGateway.execute('eurostat_api', {
          workspaceId: wsA.id,
          capability: 'dataset_indicator',
          params: { dataset: 'isoc_sk_dskl_i21', geo: 'DE', lastTimePeriod: 2 },
        }),
      ]);
      assert.strictEqual(liveImf.ok, true, `IMF live failed: ${liveImf.error}`);
      assert.ok(liveImf.observations.length >= 2, 'IMF live returned fewer than 2 country series');
      assert.strictEqual(liveEu.ok, true, `Eurostat live failed: ${liveEu.error}`);
      assert.ok(liveEu.observations.length > 0, 'Eurostat live returned 0 points');

      const liveReport = await marketSizingService.calculateAndPersist({
        workspaceId: wsA.id,
        marketName: 'Global AI Workflow Automation',
        regionCodes: ['USA', 'IND', 'DEU'],
        currency: 'EUR',
        totalAccounts: 25000,
        annualAcvNative: 3000,
        addressablePct: 30,
        targetSharePct: 3,
        horizonYears: 3,
        includeLiveMacro: true,
      });
      assert.ok(liveReport.macroBenchmarks.length >= 2, 'Live macro calculation should embed IMF/WB/Eurostat benchmarks');
      assert.strictEqual(liveReport.llmTokensUsed, 0);
      console.log(
        `   PASS: IMF=${liveImf.observations.length} (${liveImf.latencyMs}ms), Eurostat=${liveEu.observations.length} (${liveEu.latencyMs}ms), live macro benchmarks=${liveReport.macroBenchmarks.length}, FX=${liveReport.fxRateToUsd} ($0).`
      );
    }

    console.log('\nPhase 2C Market Intelligence Suite: PASS (0 failed)');
  } finally {
    server.closeAllConnections?.();
    await new Promise<void>((r) => server.close(() => r()));
  }
}

runPhase2CMarketTests().catch((err) => {
  console.error('Phase 2C Market Intelligence Suite FAILED:', err);
  process.exitCode = 1;
});
