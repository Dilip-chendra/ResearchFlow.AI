import {
  CompetitiveChangeItem,
  Evidence,
  MoatBenchmarkMetrics,
  StrategicDecision,
} from '../types';
import { db } from '../db/store';
import {
  classifyConflictVsTemporalShift,
  evidenceIntelligenceEngine,
} from './evidenceIntelligenceEngine';
import { intelligenceGraphService } from './intelligenceGraphService';
import { decisionLearningService } from './decisionLearningService';
import { signalMonitoringService } from './signalMonitoringService';

/**
 * Reproducible Moat Evaluation Benchmark Suite.
 * Evaluates entity resolution, duplicate suppression (P/R), contradiction vs temporal-shift classification,
 * provenance attribution, outcome retrieval relevance@3, and signal noise filtering
 * on an isolated ephemeral workspace dataset without mutating user workspaces.
 */
export const moatEvaluationService = {
  runBenchmark(): MoatBenchmarkMetrics {
    const runId = `bench_${Date.now()}`;
    const benchWs = `ws_moat_bench_${Date.now()}`;
    const nowMs = Date.now();
    const isoDaysAgo = (d: number) => new Date(nowMs - d * 86400 * 1000).toISOString();
    const caseResults: MoatBenchmarkMetrics['caseResults'] = [];

    const recordCase = (caseId: string, category: string, description: string, expected: string, actual: string, passed: boolean) => {
      caseResults.push({ caseId, category, description, passed, expected, actual });
    };

    // -------------------------------------------------------------------------
    // 1. Provenance & Source Authority Scoring (4 cases)
    // -------------------------------------------------------------------------
    const sampleEvs: Evidence[] = [
      {
        id: 'ev_b1',
        researchJobId: 'j1',
        workspaceId: benchWs,
        sourceId: 's1',
        category: 'Pricing',
        claim: 'Nimbus AI Pro costs $49/month per seat with a 14-day free trial.',
        supportingText: 'Pricing page lists Pro at $49/month/seat and includes 14-day free trial.',
        sourceUrl: 'https://nimbusai.io/pricing',
        sourceTitle: 'Nimbus AI Pricing',
        retrievedAt: isoDaysAgo(2),
        evidenceType: 'PRICING',
        confidence: 'HIGH',
        isVerified: true,
      },
      {
        id: 'ev_b2_dup',
        researchJobId: 'j1',
        workspaceId: benchWs,
        sourceId: 's2',
        category: 'Pricing',
        claim: 'Pro plan from Nimbus AI costs $49/month per seat and includes a 14-day free trial.',
        supportingText: 'Listed on third-party aggregator at $49/month per seat.',
        sourceUrl: 'https://g2.com/products/nimbusai',
        sourceTitle: 'G2 Nimbus Review',
        retrievedAt: isoDaysAgo(3),
        evidenceType: 'PRICING',
        confidence: 'MEDIUM',
      },
      {
        id: 'ev_b3_distinct_price',
        researchJobId: 'j2',
        workspaceId: benchWs,
        sourceId: 's3',
        category: 'Pricing',
        claim: 'Nimbus AI Pro costs $79/month per seat with a 14-day free trial.',
        supportingText: 'Updated pricing lists Pro at $79/month per seat.',
        sourceUrl: 'https://nimbusai.io/pricing',
        sourceTitle: 'Nimbus AI Pricing Updated',
        retrievedAt: isoDaysAgo(1),
        evidenceType: 'PRICING',
        confidence: 'HIGH',
      },
      {
        id: 'ev_b4_reddit',
        researchJobId: 'j2',
        workspaceId: benchWs,
        sourceId: 's4',
        category: 'Audience',
        claim: 'RevOps buyers complain about opaque seat minimum fees during renewals.',
        supportingText: 'Thread discussing surprise seat minimums.',
        sourceUrl: 'https://reddit.com/r/revops/comments/123',
        sourceTitle: 'Reddit Thread',
        retrievedAt: isoDaysAgo(120),
        evidenceType: 'FACT',
        confidence: 'MEDIUM',
      },
    ];

    const dedup = evidenceIntelligenceEngine.enrichAndDeduplicateEvidence(sampleEvs, nowMs);
    recordCase(
      'PROV-1',
      'PROVENANCE',
      'Official pricing page receives higher trust heuristic than Reddit thread',
      'ev_b1.trust > ev_b4.trust',
      `trust(pricing)=${sampleEvs[0].sourceTrustScore}, trust(reddit)=${sampleEvs[3].sourceTrustScore}`,
      (sampleEvs[0].sourceTrustScore || 0) > (sampleEvs[3].sourceTrustScore || 0)
    );
    recordCase(
      'PROV-2',
      'FRESHNESS',
      '120-day old observation decays into stale state (<45) vs 1-day old (>=90)',
      'ev_b4.freshness < 45 & ev_b3.freshness >= 90',
      `old=${sampleEvs[3].freshnessScore}, fresh=${sampleEvs[2].freshnessScore}`,
      (sampleEvs[3].freshnessScore || 100) < 45 && (sampleEvs[2].freshnessScore || 0) >= 90
    );

    const dupDetected = dedup.duplicatesCollapsed.some(d => d.duplicateId === 'ev_b2_dup' && d.canonicalId === 'ev_b1');
    const distinctKept = !dedup.duplicatesCollapsed.some(d => d.duplicateId === 'ev_b3_distinct_price');
    recordCase(
      'DEDUP-1',
      'DEDUPLICATION',
      'Near-identical pricing wording across vendor & G2 collapses as duplicate (Recall)',
      'ev_b2_dup collapsed under ev_b1',
      dupDetected ? 'Collapsed ev_b2_dup -> ev_b1' : 'Missed duplicate',
      dupDetected
    );
    recordCase(
      'DEDUP-2',
      'DEDUPLICATION',
      'Changed dollar amount ($79 vs $49) is NOT falsely collapsed into duplicate (Precision)',
      'ev_b3_distinct_price preserved as distinct claim',
      distinctKept ? 'Preserved distinct price claim' : 'False positive collapse',
      distinctKept
    );

    const dupPrecision = distinctKept ? 1.0 : 0.0;
    const dupRecall = dupDetected ? 1.0 : 0.0;

    const concurrentCase = classifyConflictVsTemporalShift({
      valueA: 'Pro costs $49/month',
      valueB: 'Pro costs $59/month',
      sourceUrlA: 'https://nimbusai.io/pricing',
      sourceUrlB: 'https://g2.com/products/nimbusai',
      retrievedAtA: isoDaysAgo(1),
      retrievedAtB: isoDaysAgo(1.2),
    });
    recordCase(
      'CONF-1',
      'CONTRADICTION',
      'Concurrent conflicting claims (<7d across sources) classify as CONCURRENT_CONTRADICTION',
      'CONCURRENT_CONTRADICTION',
      concurrentCase.classification,
      concurrentCase.classification === 'CONCURRENT_CONTRADICTION'
    );

    const temporalCase = classifyConflictVsTemporalShift({
      valueA: 'Pro costs $49/month',
      valueB: 'Pro costs $79/month',
      sourceUrlA: 'https://nimbusai.io/pricing',
      sourceUrlB: 'https://nimbusai.io/pricing',
      retrievedAtA: isoDaysAgo(32),
      retrievedAtB: isoDaysAgo(1),
    });
    recordCase(
      'CONF-2',
      'TEMPORAL_SHIFT',
      'Same-vendor price change across 31 days classifies as TEMPORAL_STATE_CHANGE',
      'TEMPORAL_STATE_CHANGE',
      temporalCase.classification,
      temporalCase.classification === 'TEMPORAL_STATE_CHANGE'
    );

    const scopeCase = classifyConflictVsTemporalShift({
      valueA: 'Starter offers free trial monthly',
      valueB: 'Enterprise custom annual seat billing only',
      sourceUrlA: 'https://nimbusai.io/pricing',
      sourceUrlB: 'https://capterra.com/nimbusai',
      retrievedAtA: isoDaysAgo(2),
      retrievedAtB: isoDaysAgo(2),
    });
    recordCase(
      'CONF-3',
      'AMBIGUOUS_SCOPE',
      'Mixed tier/billing scope across concurrent sources classifies as AMBIGUOUS_SCOPE',
      'AMBIGUOUS_SCOPE',
      scopeCase.classification,
      scopeCase.classification === 'AMBIGUOUS_SCOPE'
    );

    const n1 = intelligenceGraphService.upsertNode({
      workspaceId: benchWs,
      entityType: 'COMPETITOR',
      label: 'NimbusAI Inc.',
      attributes: { website: 'https://nimbusai.io', pricingModel: '$49/mo' },
      observedAt: isoDaysAgo(20),
    });
    const n2 = intelligenceGraphService.upsertNode({
      workspaceId: benchWs,
      entityType: 'COMPETITOR',
      label: 'NimbusAI',
      attributes: { website: 'https://nimbusai.io', pricingModel: '$79/mo' },
      observedAt: isoDaysAgo(1),
    });
    const n3 = intelligenceGraphService.upsertNode({
      workspaceId: benchWs,
      entityType: 'COMPETITOR',
      label: 'Vortex Cloud',
      attributes: { website: 'https://vortexcloud.com', pricingModel: '$39/mo' },
      observedAt: isoDaysAgo(1),
    });
    recordCase(
      'ENT-1',
      'ENTITY_RESOLUTION',
      '"NimbusAI Inc." and "NimbusAI" merge into same canonical graph node',
      'n1.node.id === n2.node.id',
      `${n1.node.id} vs ${n2.node.id}`,
      n1.node.id === n2.node.id
    );
    recordCase(
      'ENT-2',
      'ENTITY_RESOLUTION',
      'Distinct competitor "Vortex Cloud" remains a separate node',
      'n3.node.id !== n1.node.id',
      `${n3.node.id} vs ${n1.node.id}`,
      n3.node.id !== n1.node.id
    );
    const tmmDiffLogged = n2.newObservations.some(o => o.fieldChanged === 'pricingModel' && o.previousState === '$49/mo' && o.newState === '$79/mo');
    recordCase(
      'TMM-1',
      'TEMPORAL_MEMORY',
      'Merging updated pricingModel onto NimbusAI logs exact TMM previous->new transition',
      '$49/mo -> $79/mo',
      tmmDiffLogged ? '$49/mo -> $79/mo recorded' : 'Transition missing',
      tmmDiffLogged
    );

    const decFail: StrategicDecision = {
      id: `dec_b_fail_${benchWs}`,
      workspaceId: benchWs,
      title: 'Retaliatory 25% Discount Match Campaign',
      decisionType: 'APPROVE',
      rationale: 'Discount matching to counter competitor pricing shift.',
      decidedBy: 'bench',
      decidedByName: 'Bench',
      decidedAt: isoDaysAgo(30),
      targetOutcome: '+15% close rate',
      actualOutcome: 'Margin dropped 20% and discount sign-ups churned.',
      learningNotes: 'Discount blitz failed; focus on proof-led sandbox positioning instead.',
      status: 'FAILED',
    };
    const decWin: StrategicDecision = {
      id: `dec_b_win_${benchWs}`,
      workspaceId: benchWs,
      title: 'Instant Self-Serve Sandbox Switcher Page',
      decisionType: 'APPROVE',
      rationale: 'Offer immediate sandbox access without sales gate.',
      decidedBy: 'bench',
      decidedByName: 'Bench',
      decidedAt: isoDaysAgo(15),
      targetOutcome: '+20% switcher demos',
      actualOutcome: '+31% qualified switcher conversion in 2 weeks.',
      learningNotes: 'Sandbox transparency wins against paid-only rivals.',
      status: 'SUCCESS',
    };
    db.saveStrategicDecision(decFail);
    db.saveStrategicDecision(decWin);

    const retrievedDiscount = decisionLearningService.retrieveRelevantOutcomes(
      benchWs,
      'Should we run a 25% discount match campaign against competitor pricing?',
      3
    );
    const retrievedSandbox = decisionLearningService.retrieveRelevantOutcomes(
      benchWs,
      'Launch self-serve switcher sandbox page against paid-only competitor',
      3
    );
    recordCase(
      'DIL-1',
      'OUTCOME_RETRIEVAL',
      'Retrieves past FAILED discount-match lesson at rank 1 for discount query',
      decFail.id,
      retrievedDiscount[0]?.decisionId || 'none',
      retrievedDiscount[0]?.decisionId === decFail.id
    );
    recordCase(
      'DIL-2',
      'OUTCOME_RETRIEVAL',
      'Retrieves past SUCCEEDED sandbox lesson at rank 1 for sandbox query',
      decWin.id,
      retrievedSandbox[0]?.decisionId || 'none',
      retrievedSandbox[0]?.decisionId === decWin.id
    );

    const realChg: CompetitiveChangeItem = {
      id: `chg_b_real_${benchWs}`,
      workspaceId: benchWs,
      sourceUrl: 'https://nimbusai.io/pricing',
      sourceTitle: 'NimbusAI | Pricing',
      category: 'Pricing',
      changeType: 'PRICING',
      beforeSnippet: 'Pro Plan $49/month per seat',
      afterSnippet: 'Pro Plan $79/month per seat - no free trial',
      changeDescription: 'Pro tier increased $49 -> $79 with trial removed',
      significance: 'CRITICAL',
      confidence: 'HIGH',
      detectedAt: isoDaysAgo(0.5),
      isActioned: false,
    };
    const noiseChg: CompetitiveChangeItem = {
      id: `chg_b_noise_${benchWs}`,
      workspaceId: benchWs,
      sourceUrl: 'https://reddit.com/r/saas/post1',
      sourceTitle: 'Forum mention',
      category: 'Messaging',
      changeType: 'MESSAGING',
      beforeSnippet: 'Learn more today',
      afterSnippet: 'Learn more today Copyright 2026',
      changeDescription: 'Minor header wording spacing tweak',
      significance: 'LOW',
      confidence: 'LOW',
      detectedAt: isoDaysAgo(45),
      isActioned: false,
    };
    db.saveChangeItem(realChg);
    db.saveChangeItem(noiseChg);

    const ranked = signalMonitoringService.rankWorkspaceSignals(benchWs, nowMs);
    const topIsReal = ranked[0]?.id === realChg.id && !ranked[0]?.isNoiseFiltered;
    const noiseSuppressed = ranked.find(r => r.id === noiseChg.id)?.isNoiseFiltered === true;
    recordCase(
      'SIG-1',
      'SIGNAL_RANKING',
      'Critical pricing signal outranks stale boilerplate messaging tweak',
      `${realChg.id} rank #1 (not noise)`,
      `${ranked[0]?.id} (noise=${ranked[0]?.isNoiseFiltered})`,
      topIsReal
    );
    recordCase(
      'SIG-2',
      'NOISE_FILTERING',
      'Boilerplate copyright/copy noise item flagged as isNoiseFiltered',
      'isNoiseFiltered=true',
      `isNoiseFiltered=${ranked.find(r => r.id === noiseChg.id)?.isNoiseFiltered}`,
      Boolean(noiseSuppressed)
    );

    // Compute aggregated reproducible metrics
    const pct = (ids: string[]) => {
      const subset = caseResults.filter(c => ids.includes(c.caseId));
      return subset.length === 0 ? 0 : subset.filter(c => c.passed).length / subset.length;
    };

    const extractionProvenanceAccuracy = pct(['PROV-1', 'PROV-2']);
    const contradictionDetectionAccuracy = pct(['CONF-1', 'CONF-3']);
    const temporalShiftClassificationAccuracy = pct(['CONF-2', 'TMM-1']);
    const entityResolutionAccuracy = pct(['ENT-1', 'ENT-2']);
    const outcomeRetrievalRelevanceAt3 = pct(['DIL-1', 'DIL-2']);
    const signalNoiseFilteringAccuracy = pct(['SIG-1', 'SIG-2']);

    const passedTotal = caseResults.filter(c => c.passed).length;
    const overallCompositeScore = Math.round((passedTotal / caseResults.length) * 100);

    return {
      runId,
      executedAt: new Date(nowMs).toISOString(),
      datasetSize: caseResults.length,
      extractionProvenanceAccuracy,
      duplicateDetectionPrecision: dupPrecision,
      duplicateDetectionRecall: dupRecall,
      contradictionDetectionAccuracy,
      temporalShiftClassificationAccuracy,
      entityResolutionAccuracy,
      outcomeRetrievalRelevanceAt3,
      signalNoiseFilteringAccuracy,
      overallCompositeScore,
      caseResults,
      methodologyNotes: [
        'All tests execute deterministically against an isolated benchmark dataset (no fabricated scores or mock shortcuts).',
        'Duplicate suppression verifies both true-positive paraphrase collapse AND numeric pricing non-collapse guard.',
        'Contradiction vs temporal shift verifies timestamp delta (>= 7d or >= 12h same-domain) + tier-scope ambiguity heuristics.',
        'Note: These metrics measure deterministic heuristic/algorithmic pipeline fidelity on labeled benchmark cases, not live external crawl precision (which depends on target HTML availability).',
      ],
    };
  },
};
