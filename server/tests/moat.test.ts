import { db } from '../db/store';
import { intelligenceAdvantageService } from '../services/intelligenceAdvantageService';
import { intelligenceGraphService } from '../services/intelligenceGraphService';
import { decisionLearningService } from '../services/decisionLearningService';
import { moatEvaluationService } from '../services/moatEvaluationService';

export async function runMoatTestSuite(): Promise<{
  passed: number;
  failed: number;
  results: { name: string; passed: boolean; details: string }[];
}> {
  await db.ensureHydrated();
  const results: { name: string; passed: boolean; details: string }[] = [];

  const assert = (name: string, condition: boolean, details: string) => {
    results.push({ name, passed: condition, details });
    if (!condition) {
      throw new Error(`Moat test failed [${name}]: ${details}`);
    }
  };

  // 1. Reproducible Benchmark Suite
  const bench = moatEvaluationService.runBenchmark();
  assert(
    'Benchmark Suite All Cases Pass',
    bench.overallCompositeScore === 100 && bench.caseResults.every(c => c.passed),
    `Composite score=${bench.overallCompositeScore}% (${bench.caseResults.filter(c => c.passed).length}/${bench.datasetSize})`
  );

  // 2. Full 11-Step Investor Demo Workflow in isolated workspace A
  const wsA = `ws_moat_test_a_${Date.now()}`;
  const wsB = `ws_moat_test_b_${Date.now()}`;
  db.createWorkspace({
    id: wsA,
    name: 'Test Tenant A',
    businessName: 'FlowPulse A',
    description: 'Automated test workspace A',
    industry: 'B2B SaaS',
    targetAudience: 'RevOps Leaders',
    ownerId: 'usr_test_a',
  });
  db.createWorkspace({
    id: wsB,
    name: 'Test Tenant B',
    businessName: 'Secret Tenant B',
    description: 'Isolated tenant B',
    industry: 'Fintech',
    targetAudience: 'CFOs',
    ownerId: 'usr_test_b',
  });

  const stepOut = intelligenceAdvantageService.runInvestorDemoStep(wsA, 0, 'usr_test_a', 'Alice Test');
  assert(
    '11-Step Compounding Flow Populates RIG + TMM + EIE + DIL',
    stepOut.overview.compoundingMetrics.entitiesCount >= 5 &&
      stepOut.overview.compoundingMetrics.edgesCount >= 4 &&
      stepOut.overview.compoundingMetrics.observationsCount >= 2 &&
      stepOut.overview.compoundingMetrics.duplicatesCollapsedCount >= 1 &&
      stepOut.overview.compoundingMetrics.evaluatedDecisionsCount >= 2,
    `entities=${stepOut.overview.compoundingMetrics.entitiesCount}, edges=${stepOut.overview.compoundingMetrics.edgesCount}, obs=${stepOut.overview.compoundingMetrics.observationsCount}, dups=${stepOut.overview.compoundingMetrics.duplicatesCollapsedCount}, decisions=${stepOut.overview.compoundingMetrics.evaluatedDecisionsCount}`
  );

  // 3. Verify Competitor History Diff captures $49 -> $79 state change
  const compHistory = intelligenceGraphService.compareCompetitorHistory(wsA, 'Acme Cloud');
  assert(
    'TMM Competitor History Diff Tracks Pricing Shift',
    Boolean(compHistory && compHistory.changedFields.some(f => f.field === 'pricingModel')),
    `changedFields=${JSON.stringify(compHistory?.changedFields || [])}`
  );

  // 4. Verify DIL confidence penalty for failed discount strategy vs boost for sandbox strategy
  const discountCal = decisionLearningService.applyHistoricalCalibration(
    wsA,
    'Match Competitor 20% Discount Blitz',
    'Cut prices with temporary discount',
    78
  );
  const sandboxCal = decisionLearningService.applyHistoricalCalibration(
    wsA,
    'Instant Transparent Sandbox Switcher Campaign',
    'Highlight self-serve sandbox over discounting',
    78
  );
  assert(
    'DIL Adjusts Future Confidence from Past Outcomes',
    discountCal.adjustedConfidence < 78 && sandboxCal.adjustedConfidence > 78,
    `discountConf=${discountCal.adjustedConfidence} (expected <78), sandboxConf=${sandboxCal.adjustedConfidence} (expected >78)`
  );

  // 5. Verify strict Workspace Isolation between wsA and wsB
  const wsANodes = db.listRigNodes(wsA);
  const wsBNodes = db.listRigNodes(wsB);
  const crossLookup = wsANodes[0] ? db.getRigNode(wsANodes[0].id, wsB) : undefined;
  const crossComp = intelligenceGraphService.compareCompetitorHistory(wsB, 'Acme Cloud');
  assert(
    'Strict Multi-Tenant Workspace Isolation on RIG & TMM',
    wsBNodes.length === 0 && crossLookup === undefined && crossComp === null,
    `wsBNodes=${wsBNodes.length}, crossLookup=${String(crossLookup)}, crossComp=${String(crossComp)}`
  );

  return {
    passed: results.filter(r => r.passed).length,
    failed: results.filter(r => !r.passed).length,
    results,
  };
}
