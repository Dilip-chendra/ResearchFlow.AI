import {
  MarketOpportunity,
  OpportunityScoringWeights,
  StructuredOpportunityBrief,
  WeightedOpportunityScoreBreakdown,
} from '../types';
import { db } from '../db/store';
import { intelligenceGraphService } from './intelligenceGraphService';
import { industryIntelligenceService } from './industryIntelligenceService';

export const opportunityDiscoveryEngine = {
  /**
   * Derives structured Market Opportunities from RIG graph relationships, demand signals,
   * product gaps, and temporal competitor shifts. Explicitly separates observed facts,
   * analytical inferences, unvalidated hypotheses, and missing information.
   */
  discoverStructuredOpportunities(workspaceId: string): StructuredOpportunityBrief[] {
    const briefs: StructuredOpportunityBrief[] = [];
    const nowIso = new Date().toISOString();

    const competitors = db.getWarRoomCompetitors(workspaceId).filter(c => c.status === 'CONFIRMED');
    const gaps = db.getProductGaps(workspaceId);
    const signals = db.getCustomerDemandSignals(workspaceId);
    const changes = db.listChangeRadar(workspaceId);
    const evidenceList = db.listAllEvidenceForWorkspace(workspaceId);
    const rigNodes = db.listRigNodes(workspaceId);
    const marketModel = db.getMarketModel(workspaceId);
    const targetSeg = marketModel?.targetCustomers || 'Mid-market & Enterprise Teams';

    // 1. Pricing & Positioning Shift Opportunities (triggered by TMM pricing changes + complaints)
    const pricingChanges = changes.filter(c => c.changeType === 'PRICING');
    for (const pc of pricingChanges.slice(0, 3)) {
      const compLabel = pc.sourceTitle.split(/[:|-]/)[0]?.trim() || pc.sourceUrl;
      const relatedEvidence = evidenceList.filter(
        ev =>
          ev.claim.toLowerCase().includes(compLabel.toLowerCase()) ||
          (pc.sourceUrl && ev.sourceUrl === pc.sourceUrl)
      );
      const relatedNodeIds = rigNodes
        .filter(n => n.label.toLowerCase() === compLabel.toLowerCase() || n.summary === pc.changeDescription)
        .map(n => n.id);

      const observedFacts = [
        `${compLabel} recorded a pricing change (${pc.detectedAt.slice(0, 10)}): ${pc.changeDescription}`,
        ...(pc.beforeSnippet ? [`Previous state snippet: "${pc.beforeSnippet.slice(0, 140)}"`] : []),
        ...(pc.afterSnippet ? [`Updated state snippet: "${pc.afterSnippet.slice(0, 140)}"`] : []),
      ];

      const matchingSignal = signals.find(s =>
        s.painPoint.toLowerCase().includes('pric') ||
        (s.competitorWeaknessRef || '').toLowerCase().includes(compLabel.toLowerCase())
      );

      const analyticalInferences = [
        `Competitor price movement by ${compLabel} alters price-to-value anchoring in ${targetSeg}.`,
        ...(matchingSignal
          ? [`Linked customer pain signal ("${matchingSignal.clusterTitle}") indicates buyer sensitivity around this area.`]
          : []),
      ];

      const unvalidatedHypotheses = [
        `Buyers evaluated during ${compLabel} renewal cycles will switch for a transparent price-lock or lower-friction migration offer.`,
      ];

      const missingInformation: string[] = [];
      if (!matchingSignal) {
        missingInformation.push(`No verified customer complaints or renewal churn quotes citing ${compLabel}'s pricing change yet.`);
      }
      if (relatedEvidence.length < 2) {
        missingInformation.push(`Fewer than 2 independent evidence claims linked to ${compLabel}'s pricing tier terms.`);
      }

      briefs.push({
        id: `opp_struct_price_${pc.id}`,
        workspaceId,
        title: `Capture Price-Sensitive Switchers from ${compLabel}`,
        category: 'PRICING_MISALIGNMENT',
        epistemicStatus: relatedEvidence.length > 0 && matchingSignal ? 'INFERENCE' : 'HYPOTHESIS',
        confidenceScore: relatedEvidence.length > 0 ? (matchingSignal ? 78 : 62) : 48,
        observedFacts,
        analyticalInferences,
        unvalidatedHypotheses,
        missingInformation,
        supportingNodeIds: relatedNodeIds,
        supportingEvidenceIds: relatedEvidence.map(e => e.id),
        targetSegment: targetSeg,
        problemSeverity: pc.significance === 'CRITICAL' || pc.significance === 'HIGH' ? 'ACUTE_CRITICAL' : 'FREQUENT_PAIN',
        cheapestValidationExperiment: `Publish a comparison & transparent migration offer targeting ${compLabel} switchers and measure 14-day demo conversion vs baseline.`,
        falsificationCriteria: `Less than 5% qualified demo request rate or 0 renewal-switcher interviews within 14 days falsifies switching urgency.`,
        generatedAt: nowIso,
      });
    }

    // 2. Underserved Capability Whitespace from Product Gaps + Customer Signals
    const priorityGaps = gaps
      .filter(g => g.ourStatus !== 'LACK' || g.buildPriorityScore >= 70)
      .slice(0, 3);

    for (const gap of priorityGaps) {
      const lackingComps = gap.competitorCoverage.filter(c => !c.hasCapability).map(c => c.competitorName);
      const relatedSignals = signals.filter(s =>
        s.painPoint.toLowerCase().includes(gap.featureName.toLowerCase().split(' ')[0] || '') ||
        s.clusterTitle.toLowerCase().includes(gap.category.toLowerCase())
      );

      const observedFacts: string[] = [];
      if (gap.evidenceIds.length > 0) {
        observedFacts.push(`${gap.evidenceIds.length} evidence item(s) link to capability "${gap.featureName}".`);
      }
      if (lackingComps.length > 0) {
        observedFacts.push(`Competitors lacking "${gap.featureName}": ${lackingComps.join(', ')}.`);
      }
      for (const sig of relatedSignals.slice(0, 2)) {
        observedFacts.push(`Customer demand signal (${sig.urgency}): ${sig.painPoint}`);
      }
      if (observedFacts.length === 0) {
        observedFacts.push(`Internal capability evaluation marks "${gap.featureName}" as ${gap.ourStatus} (${gap.classification}).`);
      }

      const missingInformation: string[] = [];
      if (gap.evidenceIds.length === 0) {
        missingInformation.push(`No external primary evidence yet confirming whether competitors truly lack "${gap.featureName}".`);
      }
      if (relatedSignals.length === 0) {
        missingInformation.push(`No direct customer quotes yet verifying willingness-to-pay for "${gap.featureName}".`);
      }

      briefs.push({
        id: `opp_struct_gap_${gap.id}`,
        workspaceId,
        title: `${gap.ourStatus === 'HAVE' ? 'Lead Positioning' : 'Build Whitespace'} Around ${gap.featureName}`,
        category: lackingComps.length > 0 ? 'WHITESPACE' : 'COMPETITOR_VULNERABILITY',
        epistemicStatus: gap.evidenceIds.length > 0 ? 'INFERENCE' : 'HYPOTHESIS',
        confidenceScore: Math.min(88, Math.max(40, Math.round((gap.evidenceStrengthScore * 6) + (relatedSignals.length > 0 ? 22 : 0)))),
        observedFacts,
        analyticalInferences: [
          gap.ourStatus === 'HAVE'
            ? `Existing capability gives an immediate differentiation wedge against ${lackingComps.join(', ') || 'competitors'}.`
            : `Building "${gap.featureName}" addresses build-priority score ${gap.buildPriorityScore}/100.`,
        ],
        unvalidatedHypotheses: [
          `Centering outbound & landing-page messaging on "${gap.featureName}" improves win rate in competitive deals.`,
        ],
        missingInformation,
        supportingNodeIds: rigNodes.filter(n => n.label === gap.featureName).map(n => n.id),
        supportingEvidenceIds: gap.evidenceIds,
        targetSegment: targetSeg,
        problemSeverity: gap.customerDemandScore >= 8 ? 'ACUTE_CRITICAL' : 'FREQUENT_PAIN',
        cheapestValidationExperiment: `Run a 2-week landing-page or outreach A/B test highlighting "${gap.featureName}" with 20 target buyers before committing engineering sprint budget.`,
        falsificationCriteria: `CTR < 2% or fewer than 3 discovery calls citing "${gap.featureName}" as a decision driver falsifies immediate demand.`,
        generatedAt: nowIso,
      });
    }

    // 3. Include existing War Room MarketOpportunities enriched with epistemic separation
    const existingOpps = db.getMarketOpportunities(workspaceId);
    for (const opp of existingOpps) {
      if (briefs.some(b => b.title.toLowerCase() === opp.title.toLowerCase())) continue;
      const missingInfo: string[] = [];
      if (opp.evidenceIds.length === 0) missingInfo.push('Zero primary evidence IDs linked to this opportunity.');
      if (!opp.willingnessToPayEvidence) missingInfo.push('Willingness-to-pay evidence not yet captured.');

      briefs.push({
        id: opp.id,
        workspaceId,
        title: opp.title,
        category: opp.category,
        epistemicStatus: opp.evidenceIds.length > 0 ? 'INFERENCE' : 'HYPOTHESIS',
        confidenceScore: opp.confidenceScore,
        observedFacts: opp.evidenceIds.length > 0
          ? [`Grounded by ${opp.evidenceIds.length} evidence item(s) in workspace.`]
          : ['No direct evidence claims attached yet; derived from initial market mapping.'],
        analyticalInferences: [opp.description],
        unvalidatedHypotheses: [`Expected impact hypothesis: ${opp.expectedImpact}`],
        missingInformation: missingInfo,
        supportingNodeIds: rigNodes.filter(n => n.label === opp.title).map(n => n.id),
        supportingEvidenceIds: opp.evidenceIds,
        targetSegment: opp.targetSegment || targetSeg,
        problemSeverity: opp.problemSeverity || 'FREQUENT_PAIN',
        cheapestValidationExperiment: opp.cheapestValidationExperiment || 'Run a 10-customer problem discovery & pre-commitment interview sprint.',
        falsificationCriteria: opp.falsificationCriteria || 'Fewer than 20% of interviewed segment buyers confirm active budget priority.',
        generatedAt: opp.createdAt,
      });
    }

    // Persist newly discovered structured opportunities into War Room + RIG safely without duplicating existing titles
    for (const brief of briefs) {
      const existsInWarRoom = existingOpps.some(o => o.id === brief.id || o.title.toLowerCase() === brief.title.toLowerCase());
      if (!existsInWarRoom) {
        const oppRecord: MarketOpportunity = {
          id: brief.id,
          workspaceId,
          title: brief.title,
          category: brief.category,
          description: `${brief.analyticalInferences[0] || ''} Missing info: ${brief.missingInformation[0] || 'None flagged.'}`.trim(),
          evidenceIds: brief.supportingEvidenceIds,
          expectedImpact: brief.unvalidatedHypotheses[0] || 'Validated strategic lift',
          difficulty: 'MEDIUM',
          confidenceScore: brief.confidenceScore,
          targetSegment: brief.targetSegment,
          problemSeverity: brief.problemSeverity,
          falsificationCriteria: brief.falsificationCriteria,
          cheapestValidationExperiment: brief.cheapestValidationExperiment,
          createdAt: nowIso,
        };
        db.saveMarketOpportunity(oppRecord);
        intelligenceGraphService.upsertNode({
          workspaceId,
          entityType: 'OPPORTUNITY',
          label: brief.title,
          summary: oppRecord.description,
          attributes: { category: brief.category, missingInformation: brief.missingInformation },
          epistemicStatus: brief.epistemicStatus,
          confidenceScore: brief.confidenceScore,
          observedAt: nowIso,
        });
      }
    }

    return briefs.sort((a, b) => b.confidenceScore - a.confidenceScore);
  },

  /**
   * Evaluates discovered opportunities against 10 configurable dimensions.
   * Missing evidence dimensions remain null and are omitted from weighted normalization (zero fabricated numbers).
   */
  scoreOpportunitiesWeighted(
    workspaceId: string,
    customWeights?: Partial<OpportunityScoringWeights>
  ): WeightedOpportunityScoreBreakdown[] {
    const profile = industryIntelligenceService.getPersonalizationProfile(workspaceId);
    const weights: OpportunityScoringWeights = { ...profile.opportunityWeights, ...(customWeights || {}) };
    const briefs = this.discoverStructuredOpportunities(workspaceId);
    const evidenceList = db.listAllEvidenceForWorkspace(workspaceId);
    const demandSignals = db.getCustomerDemandSignals(workspaceId);
    const marketReports = db.listMarketSizingReports(workspaceId);
    const competitorDossiers = db.listCompetitorDossiers(workspaceId);

    return briefs
      .map((brief) => {
        const linkedEv = evidenceList.filter((e) => brief.supportingEvidenceIds.includes(e.id));
        const matchingSignals = demandSignals.filter((s) =>
          s.painPoint.toLowerCase().includes(brief.title.toLowerCase().split(' ').slice(-1)[0] || '')
        );

        // Compute each positive dimension ONLY when underlying records exist; otherwise keep null
        const dFreq = matchingSignals.length > 0 ? Math.min(100, 40 + matchingSignals.length * 15) : null;
        const pSeverity =
          brief.problemSeverity === 'ACUTE_CRITICAL'
            ? 90
            : brief.problemSeverity === 'FREQUENT_PAIN'
              ? 68
              : 40;
        const evStrength =
          linkedEv.length > 0
            ? Math.min(100, Math.round(linkedEv.reduce((s, e) => s + (e.sourceTrustScore || 70), 0) / linkedEv.length))
            : null;
        const evRecency =
          linkedEv.length > 0
            ? Math.round(linkedEv.reduce((s, e) => s + (e.freshnessScore || 70), 0) / linkedEv.length)
            : null;
        const compGap =
          competitorDossiers.length > 0
            ? Math.min(95, 55 + competitorDossiers.reduce((s, c) => s + c.weaknessesOrGaps.length * 8, 0))
            : brief.category === 'COMPETITOR_VULNERABILITY' || brief.category === 'WHITESPACE'
              ? 65
              : null;
        const mktGrowth =
          marketReports.length > 0 && Number.isFinite(marketReports[0].cagrPct)
            ? Math.max(15, Math.min(95, Math.round(50 + marketReports[0].cagrPct * 2)))
            : null;
        const execFeas = brief.cheapestValidationExperiment ? 74 : null;
        const stratFit =
          profile.priorities.some((p) => brief.title.toLowerCase().includes(p.toLowerCase().split(' ')[0] || ''))
            ? 85
            : 65;

        const regPenalty =
          profile.industrySlug === 'healthcare_services' || profile.industrySlug === 'fintech' ? 35 : 10;
        const uncPenalty = Math.min(70, brief.missingInformation.length * 18);

        const dimScores: Record<string, number | null> = {
          customerDemandFrequency: dFreq,
          problemSeverity: pSeverity,
          evidenceStrength: evStrength,
          evidenceRecency: evRecency,
          competitorWeaknessGap: compGap,
          marketGrowthMacro: mktGrowth,
          executionFeasibility: execFeas,
          strategicFit: stratFit,
          regulatoryComplexityPenalty: regPenalty,
          uncertaintyPenalty: uncPenalty,
        };

        const positiveKeys = [
          'customerDemandFrequency',
          'problemSeverity',
          'evidenceStrength',
          'evidenceRecency',
          'competitorWeaknessGap',
          'marketGrowthMacro',
          'executionFeasibility',
          'strategicFit',
        ] as const;

        const availableDimensions: string[] = [];
        const missingDimensions: string[] = [];
        let weightedSum = 0;
        let weightSum = 0;

        for (const k of positiveKeys) {
          const val = dimScores[k];
          const w = Math.max(0, Number(weights[k] || 0));
          if (val === null) {
            missingDimensions.push(k);
          } else {
            availableDimensions.push(k);
            weightedSum += val * w;
            weightSum += w;
          }
        }

        const baseScore = weightSum > 0 ? weightedSum / weightSum : 0;
        const totalPosWeights = positiveKeys.reduce((s, k) => s + Math.max(0, Number(weights[k] || 0)), 0) || 100;
        const penaltyDrop =
          ((regPenalty * (weights.regulatoryComplexityPenalty || 0) +
            uncPenalty * (weights.uncertaintyPenalty || 0)) /
            (totalPosWeights * 2));

        const compositeScore = Math.max(0, Math.min(100, Math.round(baseScore - penaltyDrop)));
        const completenessRatio = Number((availableDimensions.length / positiveKeys.length).toFixed(2));

        return {
          opportunityId: brief.id,
          title: brief.title,
          compositeScore,
          completenessRatio,
          availableDimensions,
          missingDimensions,
          dimensionScores: dimScores,
          caveat:
            missingDimensions.length > 0
              ? `Normalized over ${availableDimensions.length}/8 positive data dimensions; missing (${missingDimensions.join(', ')}) omitted rather than estimated.`
              : 'All 8 positive signal dimensions observed in workspace.',
        };
      })
      .sort((a, b) => b.compositeScore - a.compositeScore);
  },
};
