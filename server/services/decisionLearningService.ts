import {
  OutcomeRetrievalMatch,
  StrategicDecision,
} from '../types';
import { db } from '../db/store';
import { computeTokenJaccard, tokenizeNormalized } from './evidenceIntelligenceEngine';

function scoreOutcomeDelta(status: StrategicDecision['status']): { delta: number; adjustment: number } {
  switch (status) {
    case 'SUCCESS':
      return { delta: 1, adjustment: 8 };
    case 'MIXED':
      return { delta: 0, adjustment: -3 };
    case 'FAILED':
      return { delta: -1, adjustment: -15 };
    default:
      return { delta: 0, adjustment: 0 };
  }
}

export const decisionLearningService = {
  /**
   * Retrieves past evaluated decisions in the same workspace matching the candidate topic/action context
   * and returns relevance scores + confidence calibration adjustments.
   */
  retrieveRelevantOutcomes(workspaceId: string, queryContext: string, topK = 3): OutcomeRetrievalMatch[] {
    const evaluated = db
      .getStrategicDecisions(workspaceId)
      .filter(d => d.status !== 'PENDING_EVALUATION' && Boolean(d.actualOutcome || d.learningNotes));

    if (evaluated.length === 0) return [];

    const queryTokens = new Set(tokenizeNormalized(queryContext));
    const scored: OutcomeRetrievalMatch[] = evaluated.map(d => {
      // Match against what was actually decided and observed (excluding prescriptive counter-advice in learningNotes)
      const strategyText = `${d.title} ${d.recommendationTitle || ''} ${d.rationale} ${d.targetOutcome} ${d.actualOutcome || ''}`;
      const sim = computeTokenJaccard(queryContext, strategyText);
      const candidateTokens = tokenizeNormalized(strategyText);
      const matchedTerms = Array.from(new Set(candidateTokens.filter(t => queryTokens.has(t)))).slice(0, 6);
      const termBoost = matchedTerms.length > 0 ? Math.min(0.45, matchedTerms.length * 0.12) : 0;
      const finalSim = Math.min(1, Math.round((sim * 0.65 + termBoost) * 100) / 100);
      const { delta, adjustment } = scoreOutcomeDelta(d.status);

      return {
        decisionId: d.id,
        title: d.title,
        decisionType: d.decisionType,
        status: d.status,
        targetOutcome: d.targetOutcome,
        actualOutcome: d.actualOutcome || 'Outcome logged without notes',
        learningNotes: d.learningNotes,
        similarityScore: finalSim,
        matchedTerms,
        confidenceAdjustment: finalSim >= 0.15 ? adjustment : 0,
        outcomeDeltaScore: delta,
        decidedAt: d.decidedAt,
        outcomeEvaluatedAt: d.outcomeEvaluatedAt,
      };
    });

    return scored
      .sort((a, b) => {
        if (b.similarityScore !== a.similarityScore) return b.similarityScore - a.similarityScore;
        return new Date(b.decidedAt).getTime() - new Date(a.decidedAt).getTime();
      })
      .slice(0, topK);
  },

  /**
   * Computes a workspace-wide Decision Intelligence summary plus structured prompt lines
   * consumed actively by AI synthesis and War Room recommendation scoring.
   */
  getWorkspaceDecisionSummary(workspaceId: string, queryContext = ''): {
    totalDecisions: number;
    evaluatedDecisions: number;
    successCount: number;
    mixedCount: number;
    failedCount: number;
    avgOutcomeDeltaScore: number;
    topLessons: OutcomeRetrievalMatch[];
    activeFeedbackPrompts: string[];
  } {
    const all = db.getStrategicDecisions(workspaceId);
    const evaluated = all.filter(d => d.status !== 'PENDING_EVALUATION');
    const successCount = evaluated.filter(d => d.status === 'SUCCESS').length;
    const mixedCount = evaluated.filter(d => d.status === 'MIXED').length;
    const failedCount = evaluated.filter(d => d.status === 'FAILED').length;

    const avgOutcomeDeltaScore =
      evaluated.length === 0
        ? 0
        : Math.round(
            (evaluated.reduce((sum, d) => sum + scoreOutcomeDelta(d.status).delta, 0) / evaluated.length) * 100
          ) / 100;

    const contextQuery =
      queryContext ||
      db.getMarketModel(workspaceId)?.strategicGoal ||
      db.getWorkspace(workspaceId)?.description ||
      'pricing positioning competitive campaign conversion';

    const topLessons = this.retrieveRelevantOutcomes(workspaceId, contextQuery, 5);
    const activeFeedbackPrompts = topLessons.map(lesson => {
      const outcomeVerb =
        lesson.status === 'SUCCESS'
          ? 'SUCCEEDED (reinforce)'
          : lesson.status === 'FAILED'
            ? 'FAILED (avoid repeating without modification)'
            : 'HAD MIXED OUTCOME (refine execution)';
      return `[Past Decision ${outcomeVerb} | Sim ${(lesson.similarityScore * 100).toFixed(0)}%]: "${lesson.title}" -> Target: "${lesson.targetOutcome}" | Observed: "${lesson.actualOutcome}"${lesson.learningNotes ? ` | Lesson: ${lesson.learningNotes}` : ''}`;
    });

    return {
      totalDecisions: all.length,
      evaluatedDecisions: evaluated.length,
      successCount,
      mixedCount,
      failedCount,
      avgOutcomeDeltaScore,
      topLessons,
      activeFeedbackPrompts,
    };
  },

  /**
   * Actively adjusts a candidate recommendation's confidence score & rationale suffix
   * based on matching historical decision outcomes in the workspace.
   */
  applyHistoricalCalibration(
    workspaceId: string,
    title: string,
    rationale: string,
    baseConfidence: number
  ): {
    adjustedConfidence: number;
    matchedLessons: OutcomeRetrievalMatch[];
    calibrationNote?: string;
  } {
    const allMatches = this.retrieveRelevantOutcomes(workspaceId, `${title} ${rationale}`, 3).filter(
      m => m.similarityScore >= 0.15
    );

    if (allMatches.length === 0) {
      return { adjustedConfidence: baseConfidence, matchedLessons: [] };
    }

    // Weight by similarity so strong direct strategy precedents dominate tangential keyword overlaps
    const lead = allMatches[0];
    const weightedTotal = allMatches.reduce((sum, m, idx) => {
      const rankWeight = idx === 0 ? 1.0 : m.similarityScore >= lead.similarityScore * 0.7 ? 0.5 : 0;
      return sum + m.confidenceAdjustment * rankWeight;
    }, 0);

    const boundedAdj = Math.max(-20, Math.min(15, Math.round(weightedTotal)));
    const adjustedConfidence = Math.max(20, Math.min(96, Math.round(baseConfidence + boundedAdj)));

    const calibrationNote =
      boundedAdj < 0
        ? `Historical Outcome Caution (${boundedAdj} pts): Similar decision "${lead.title}" resulted in ${lead.status} ("${lead.actualOutcome}").`
        : boundedAdj > 0
          ? `Historical Outcome Boost (+${boundedAdj} pts): Similar strategy "${lead.title}" succeeded ("${lead.actualOutcome}").`
          : `Historical Context Matched: "${lead.title}" (${lead.status}).`;

    return {
      adjustedConfidence,
      matchedLessons: allMatches,
      calibrationNote,
    };
  },

  /**
   * Computes Phase 4 longitudinal expected-vs-actual outcome calibration analytics per decision category
   * while strictly separating historical observation correlation from causal proof.
   */
  getCompoundingOutcomeAnalytics(workspaceId: string): {
    totalDecisions: number;
    evaluatedDecisions: number;
    successRatePct: number | null;
    byDecisionType: Array<{
      decisionType: string;
      total: number;
      evaluated: number;
      successes: number;
      failures: number;
      avgConfidenceCalibration: number;
    }>;
    causalityDisclaimer: string;
    sampleSizeAdequateForInference: boolean;
  } {
    const all = db.getStrategicDecisions(workspaceId);
    const evaluated = all.filter((d) => d.status !== 'PENDING_EVALUATION');
    const successes = evaluated.filter((d) => d.status === 'SUCCESS').length;
    const successRatePct = evaluated.length > 0 ? Math.round((successes / evaluated.length) * 100) : null;

    const groups = new Map<string, StrategicDecision[]>();
    for (const d of all) {
      const list = groups.get(d.decisionType) || [];
      list.push(d);
      groups.set(d.decisionType, list);
    }

    const byDecisionType = Array.from(groups.entries()).map(([decisionType, list]) => {
      const evalList = list.filter((d) => d.status !== 'PENDING_EVALUATION');
      const succ = evalList.filter((d) => d.status === 'SUCCESS').length;
      const fail = evalList.filter((d) => d.status === 'FAILED').length;
      const avgAdj =
        evalList.length === 0
          ? 0
          : Math.round(
              evalList.reduce((sum, d) => sum + scoreOutcomeDelta(d.status).adjustment, 0) / evalList.length
            );
      return {
        decisionType,
        total: list.length,
        evaluated: evalList.length,
        successes: succ,
        failures: fail,
        avgConfidenceCalibration: avgAdj,
      };
    });

    const sampleSizeAdequateForInference = evaluated.length >= 10;
    return {
      totalDecisions: all.length,
      evaluatedDecisions: evaluated.length,
      successRatePct,
      byDecisionType,
      sampleSizeAdequateForInference,
      causalityDisclaimer: sampleSizeAdequateForInference
        ? `Observed ${evaluated.length} historical outcomes. Associations reflect past workspace correlation only; confirm causality with controlled experiments.`
        : `Only ${evaluated.length} evaluated decision outcome(s) recorded (<10 minimum for reliable statistical trend inference). Treat confidence shifts as directional hypotheses only, not causal proof.`,
    };
  },
};
