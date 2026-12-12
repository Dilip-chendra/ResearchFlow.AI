import { Evidence, ConflictItem, ConflictSeverity } from '../types';
import { db } from '../db/store';
import { logger } from '../utils/logger';
import { classifyConflictVsTemporalShift } from './evidenceIntelligenceEngine';

function buildClassifiedConflict(params: {
  idSuffix: string;
  jobId: string;
  workspaceId: string;
  description: string;
  severity: ConflictSeverity;
  evA: Evidence;
  evB: Evidence;
  valueA: string;
  valueB: string;
}): ConflictItem {
  const analysis = classifyConflictVsTemporalShift({
    valueA: params.valueA,
    valueB: params.valueB,
    sourceUrlA: params.evA.sourceUrl,
    sourceUrlB: params.evB.sourceUrl,
    retrievedAtA: params.evA.retrievedAt,
    retrievedAtB: params.evB.retrievedAt,
    claimTypeA: params.evA.claimType,
    claimTypeB: params.evB.claimType,
  });

  return {
    id: `conf_${Date.now()}_${params.idSuffix}`,
    researchJobId: params.jobId,
    workspaceId: params.workspaceId,
    category: 'Pricing',
    description: params.description,
    severity: analysis.classification === 'TEMPORAL_STATE_CHANGE' ? 'MEDIUM' : params.severity,
    status: 'UNRESOLVED',
    classification: analysis.classification,
    timeSpanHours: analysis.timeSpanHours,
    winningSourceReason: analysis.winningSourceReason,
    conflictingValues: [
      {
        sourceId: params.evA.sourceId,
        sourceUrl: params.evA.sourceUrl,
        sourceTitle: params.evA.sourceTitle,
        value: params.valueA,
        evidenceId: params.evA.id,
        retrievedAt: params.evA.retrievedAt,
        sourceTrustScore: analysis.trustScoreA,
      },
      {
        sourceId: params.evB.sourceId,
        sourceUrl: params.evB.sourceUrl,
        sourceTitle: params.evB.sourceTitle,
        value: params.valueB,
        evidenceId: params.evB.id,
        retrievedAt: params.evB.retrievedAt,
        sourceTrustScore: analysis.trustScoreB,
      },
    ],
    detectedAt: new Date().toISOString(),
  };
}

export const conflictService = {
  /**
   * Scans evidence from a research job and historical workspace evidence,
   * distinguishing true concurrent contradictions from temporal price/policy shifts.
   */
  detectConflicts(jobId: string, workspaceId: string, evidenceList: Evidence[]): ConflictItem[] {
    const detected: ConflictItem[] = [];

    const isProductPricingClaim = (item: Evidence) => {
      if ((item.category || '').toLowerCase() !== 'pricing') return false;
      const macroProviders = new Set(['world_bank_api', 'fred_api', 'frankfurter_api', 'sec_edgar_api']);
      if (item.providerId && macroProviders.has(item.providerId)) return false;
      if (typeof item.numericalValue === 'number' && Math.abs(item.numericalValue) > 50000) return false;
      return true;
    };

    const pricingItems = evidenceList.filter(isProductPricingClaim);
    const historicalPricing = db
      .listAllEvidenceForWorkspace(workspaceId)
      .filter(
        item =>
          isProductPricingClaim(item) &&
          item.researchJobId !== jobId &&
          !evidenceList.some(e => e.id === item.id)
      );

    const combinedPricing = [...pricingItems, ...historicalPricing];

    if (combinedPricing.length >= 2 && pricingItems.length >= 1) {
      const distinctPrices: { price: string; evidence: Evidence }[] = [];

      for (const p of combinedPricing) {
        const match = p.claim.match(/\$(\d+(?:\.\d{2})?)/);
        if (match) {
          const val = match[1];
          if (!distinctPrices.some(dp => dp.price === val)) {
            distinctPrices.push({ price: val, evidence: p });
          }
        }
      }

      if (distinctPrices.length >= 2) {
        detected.push(
          buildClassifiedConflict({
            idSuffix: 'pricing',
            jobId,
            workspaceId,
            description: `Discrepancy in advertised pricing across observations ($${distinctPrices[0].price} vs $${distinctPrices[1].price}).`,
            severity: 'HIGH',
            evA: distinctPrices[0].evidence,
            evB: distinctPrices[1].evidence,
            valueA: `$${distinctPrices[0].price} (${distinctPrices[0].evidence.claim})`,
            valueB: `$${distinctPrices[1].price} (${distinctPrices[1].evidence.claim})`,
          })
        );
      }

      const hasFreeClaim = pricingItems.find(p => /free\s*(plan|tier|trial|forever)/i.test(p.claim));
      const hasNoFreeClaim = combinedPricing.find(p => /no\s*free|paid\s*only|credit\s*card\s*required/i.test(p.claim));

      if (hasFreeClaim && hasNoFreeClaim && hasFreeClaim.id !== hasNoFreeClaim.id) {
        detected.push(
          buildClassifiedConflict({
            idSuffix: 'freetier',
            jobId,
            workspaceId,
            description: 'Contradiction regarding free plan availability across analyzed sources.',
            severity: 'MEDIUM',
            evA: hasFreeClaim,
            evB: hasNoFreeClaim,
            valueA: hasFreeClaim.claim,
            valueB: hasNoFreeClaim.claim,
          })
        );
      }
    }

    // Save detected conflicts to database store
    for (const c of detected) {
      db.saveConflict(c);
      db.recordAudit({
        workspaceId,
        researchJobId: jobId,
        eventType: 'conflict_detected',
        summary: `Conflict detected in ${c.category}: ${c.description}`,
        details: { conflictId: c.id, severity: c.severity },
      });
    }

    logger.info(`Conflict detection completed for job ${jobId}. Found ${detected.length} conflict(s).`);
    return detected;
  },

  resolveConflict(
    conflictId: string,
    status: 'HUMAN_VERIFIED' | 'DISMISSED',
    resolutionNotes: string,
    workspaceId?: string
  ): ConflictItem | null {
    const all = Array.from((db as any).conflicts.values()) as ConflictItem[];
    const target = all.find((c) => c.id === conflictId);
    if (!target) return null;
    if (workspaceId && target.workspaceId !== workspaceId) {
      return null;
    }

    target.status = status;
    target.resolutionNotes = resolutionNotes;
    target.resolvedAt = new Date().toISOString();
    db.updateConflict(target);

    db.recordAudit({
      workspaceId: target.workspaceId,
      researchJobId: target.researchJobId,
      eventType: 'conflict_detected',
      summary: `Conflict ${conflictId} resolved by user as ${status}.`,
      details: { resolutionNotes },
    });

    return target;
  },
};
