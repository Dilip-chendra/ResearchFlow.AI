import crypto from 'crypto';
import {
  ConflictClassification,
  ConflictItem,
  Evidence,
  EvidenceQualityEvaluation,
  KnowledgeGapItem,
  ResearchCategory,
  SourceAuthorityType,
  SourceQualityProfile,
} from '../types';
import { db } from '../db/store';

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'that', 'this', 'from', 'into', 'are', 'was', 'were',
  'have', 'has', 'had', 'its', 'their', 'about', 'can', 'will', 'your', 'our', 'per',
  'offers', 'offer', 'includes', 'include', 'provides', 'provide', 'using', 'based',
]);

export function normalizeClaimText(text: string): string {
  return (text || '')
    .toLowerCase()
    .replace(/https?:\/\/\S+/g, ' ')
    .replace(/[^a-z0-9$%.\s]/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

export function tokenizeNormalized(text: string): string[] {
  return normalizeClaimText(text)
    .split(' ')
    .filter(t => t.length > 2 && !STOP_WORDS.has(t));
}

export function computeTokenJaccard(a: string, b: string): number {
  const setA = new Set(tokenizeNormalized(a));
  const setB = new Set(tokenizeNormalized(b));
  if (setA.size === 0 && setB.size === 0) return 1;
  if (setA.size === 0 || setB.size === 0) return 0;
  let intersection = 0;
  for (const token of setA) {
    if (setB.has(token)) intersection++;
  }
  const union = setA.size + setB.size - intersection;
  return union === 0 ? 0 : intersection / union;
}

export function computeCanonicalHash(category: ResearchCategory | string, claim: string): string {
  const tokens = Array.from(new Set(tokenizeNormalized(claim))).sort().join('|');
  return crypto.createHash('sha1').update(`${category}::${tokens}`).digest('hex').slice(0, 16);
}

export function extractDomain(url?: string): string {
  if (!url) return 'internal-inference';
  try {
    return new URL(url.startsWith('http') ? url : `https://${url}`).hostname.replace(/^www\./, '').toLowerCase();
  } catch {
    return 'unknown-domain';
  }
}

export function classifySourceAuthority(url?: string, claimType?: string): {
  sourceType: SourceAuthorityType;
  baseTrustScore: number;
} {
  if (claimType === 'INFERRED_SYNTHESIS') {
    return { sourceType: 'AI_INFERENCE', baseTrustScore: 48 };
  }
  const lower = (url || '').toLowerCase();
  if (!lower || lower === 'internal-inference') {
    return { sourceType: 'UNKNOWN', baseTrustScore: 45 };
  }
  if (lower.includes('/pricing') || lower.includes('/plans') || lower.includes('docs.') || lower.includes('/docs')) {
    return { sourceType: 'PRICING_OR_DOCS', baseTrustScore: 88 };
  }
  if (/(g2\.com|trustradius\.com|capterra\.com|gartner\.com|producthunt\.com)/.test(lower)) {
    return { sourceType: 'USER_REVIEW', baseTrustScore: 68 };
  }
  if (/(reddit\.com|news\.ycombinator\.com|x\.com|twitter\.com|linkedin\.com)/.test(lower)) {
    return { sourceType: 'SOCIAL_DISCUSSION', baseTrustScore: 52 };
  }
  if (/(reuters\.com|techcrunch\.com|bloomberg\.com|prnewswire\.com|businesswire\.com|forbes\.com)/.test(lower)) {
    return { sourceType: 'NEWS_OR_PR', baseTrustScore: 76 };
  }
  return { sourceType: 'FIRST_PARTY_VENDOR', baseTrustScore: 80 };
}

export function computeFreshnessScore(timestampIso?: string, category?: ResearchCategory | string, nowMs = Date.now()): {
  freshnessScore: number;
  ageDays: number;
  isStale: boolean;
} {
  if (!timestampIso) {
    return { freshnessScore: 40, ageDays: 90, isStale: true };
  }
  const ts = new Date(timestampIso).getTime();
  if (!Number.isFinite(ts)) {
    return { freshnessScore: 40, ageDays: 90, isStale: true };
  }
  const ageDays = Math.max(0, (nowMs - ts) / (1000 * 60 * 60 * 24));
  // Pricing & product claims decay faster than high-level audience/company profile facts
  const halfLifeDays = category === 'pricing' || category === 'features' ? 45 : 90;
  const decay = Math.exp((-Math.LN2 * ageDays) / halfLifeDays);
  const freshnessScore = Math.max(10, Math.min(100, Math.round(decay * 100)));
  return {
    freshnessScore,
    ageDays: Math.round(ageDays * 10) / 10,
    isStale: freshnessScore < 45,
  };
}

export interface ConflictAnalysisInput {
  valueA: string;
  valueB: string;
  sourceUrlA?: string;
  sourceUrlB?: string;
  retrievedAtA?: string;
  retrievedAtB?: string;
  claimTypeA?: string;
  claimTypeB?: string;
}

export interface ConflictAnalysisResult {
  classification: ConflictClassification;
  timeSpanHours: number;
  trustScoreA: number;
  trustScoreB: number;
  winningSourceReason: string;
}

/**
 * Classifies whether two conflicting observations represent a concurrent contradiction,
 * an expected temporal state transition over time, or an ambiguous tier/scope comparison.
 */
export function classifyConflictVsTemporalShift(input: ConflictAnalysisInput): ConflictAnalysisResult {
  const authA = classifySourceAuthority(input.sourceUrlA, input.claimTypeA);
  const authB = classifySourceAuthority(input.sourceUrlB, input.claimTypeB);

  const msA = input.retrievedAtA ? new Date(input.retrievedAtA).getTime() : NaN;
  const msB = input.retrievedAtB ? new Date(input.retrievedAtB).getTime() : NaN;
  const timeSpanHours =
    Number.isFinite(msA) && Number.isFinite(msB)
      ? Math.round((Math.abs(msA - msB) / (1000 * 60 * 60)) * 10) / 10
      : 0;

  const domainA = extractDomain(input.sourceUrlA);
  const domainB = extractDomain(input.sourceUrlB);
  const scopeText = `${input.valueA} ${input.valueB}`.toLowerCase();
  const hasMixedPlanScope =
    /(free trial|freemium|starter|pro plan|enterprise|annual|monthly)/.test(scopeText) &&
    /(enterprise|custom|seat|annual)/.test(scopeText) &&
    domainA !== domainB;

  let classification: ConflictClassification = 'CONCURRENT_CONTRADICTION';
  if (timeSpanHours >= 24 * 7 || (domainA === domainB && timeSpanHours >= 12)) {
    classification = 'TEMPORAL_STATE_CHANGE';
  } else if (hasMixedPlanScope) {
    classification = 'AMBIGUOUS_SCOPE';
  }

  let winningSourceReason = 'Equal heuristic authority; preserve both claims until human review.';
  if (classification === 'TEMPORAL_STATE_CHANGE') {
    const newerLabel = msB >= msA ? input.sourceUrlB || domainB : input.sourceUrlA || domainA;
    winningSourceReason = `Temporal shift detected across ${timeSpanHours}h span; newer observation (${newerLabel}) supersedes older baseline while preserving history.`;
  } else if (Math.abs(authA.baseTrustScore - authB.baseTrustScore) >= 8) {
    const winner = authA.baseTrustScore > authB.baseTrustScore
      ? `${domainA} (${authA.sourceType}, trust ${authA.baseTrustScore})`
      : `${domainB} (${authB.sourceType}, trust ${authB.baseTrustScore})`;
    winningSourceReason = `Higher source authority heuristic favors ${winner}, though conflicting value remains preserved for audit.`;
  } else if (classification === 'AMBIGUOUS_SCOPE') {
    winningSourceReason = 'Conflicting figures may reference different tiers or billing intervals (e.g., trial vs annual enterprise).';
  }

  return {
    classification,
    timeSpanHours,
    trustScoreA: authA.baseTrustScore,
    trustScoreB: authB.baseTrustScore,
    winningSourceReason,
  };
}

export interface DeduplicationOutcome {
  uniqueEvidence: Evidence[];
  duplicatesCollapsed: { duplicateId: string; canonicalId: string; reason: string }[];
}

export const evidenceIntelligenceEngine = {
  /**
   * Annotates Evidence records with canonical hashes, source trust heuristics, and freshness decay,
   * and links near-duplicate claims without erasing provenance.
   */
  enrichAndDeduplicateEvidence(evidenceList: Evidence[], nowMs = Date.now()): DeduplicationOutcome {
    const canonicalByHash = new Map<string, Evidence>();
    const uniqueEvidence: Evidence[] = [];
    const duplicatesCollapsed: { duplicateId: string; canonicalId: string; reason: string }[] = [];

    const ordered = [...evidenceList].sort((a, b) => {
      const trustA = classifySourceAuthority(a.sourceUrl, a.claimType).baseTrustScore + (a.isVerified ? 10 : 0);
      const trustB = classifySourceAuthority(b.sourceUrl, b.claimType).baseTrustScore + (b.isVerified ? 10 : 0);
      if (trustB !== trustA) return trustB - trustA;
      return new Date(b.retrievedAt).getTime() - new Date(a.retrievedAt).getTime();
    });

    for (const item of ordered) {
      const auth = classifySourceAuthority(item.sourceUrl, item.claimType);
      const fresh = computeFreshnessScore(item.retrievedAt, item.category, nowMs);
      const hash = computeCanonicalHash(item.category, item.claim);

      item.canonicalHash = hash;
      item.sourceTrustScore = auth.baseTrustScore;
      item.freshnessScore = fresh.freshnessScore;

      const exactMatch = canonicalByHash.get(hash);
      if (exactMatch && exactMatch.id !== item.id) {
        item.duplicateOfId = exactMatch.id;
        duplicatesCollapsed.push({
          duplicateId: item.id,
          canonicalId: exactMatch.id,
          reason: `Exact normalized claim token hash match (${hash})`,
        });
        continue;
      }

      // Check fuzzy semantic overlap against kept canonical evidence in the same category
      let nearDuplicate: Evidence | undefined;
      let bestSim = 0;
      for (const candidate of uniqueEvidence) {
        if (candidate.category !== item.category) continue;
        const sim = computeTokenJaccard(candidate.claim, item.claim);
        if (sim >= 0.78 && sim > bestSim) {
          // Ensure numeric pricing values are not accidentally merged if numbers differ!
          const numsA = (candidate.claim.match(/\$?\d+(?:[.,]\d+)?/g) || []).join(',');
          const numsB = (item.claim.match(/\$?\d+(?:[.,]\d+)?/g) || []).join(',');
          if (numsA === numsB) {
            bestSim = sim;
            nearDuplicate = candidate;
          }
        }
      }

      if (nearDuplicate) {
        item.duplicateOfId = nearDuplicate.id;
        duplicatesCollapsed.push({
          duplicateId: item.id,
          canonicalId: nearDuplicate.id,
          reason: `Token Jaccard overlap ${Math.round(bestSim * 100)}% in category "${item.category}"`,
        });
        continue;
      }

      item.duplicateOfId = undefined;
      canonicalByHash.set(hash, item);
      uniqueEvidence.push(item);
    }

    return { uniqueEvidence, duplicatesCollapsed };
  },

  /**
   * Builds and persists domain-level SourceQualityProfiles for a workspace.
   */
  refreshSourceQualityProfiles(workspaceId: string, nowMs = Date.now()): SourceQualityProfile[] {
    const evidenceList = db.listAllEvidenceForWorkspace(workspaceId);
    const conflicts = db.listConflictsForWorkspace(workspaceId);
    const conflictCountByDomain = new Map<string, number>();

    for (const conflict of conflicts) {
      for (const val of conflict.conflictingValues || []) {
        const domain = extractDomain(val.sourceUrl);
        conflictCountByDomain.set(domain, (conflictCountByDomain.get(domain) || 0) + 1);
      }
    }

    const byDomain = new Map<string, { items: Evidence[]; sourceType: SourceAuthorityType; baseTrust: number }>();
    for (const ev of evidenceList) {
      const domain = extractDomain(ev.sourceUrl);
      const auth = classifySourceAuthority(ev.sourceUrl, ev.claimType);
      const existing = byDomain.get(domain);
      if (!existing) {
        byDomain.set(domain, { items: [ev], sourceType: auth.sourceType, baseTrust: auth.baseTrustScore });
      } else {
        existing.items.push(ev);
      }
    }

    const profiles: SourceQualityProfile[] = [];
    for (const [domain, bucket] of byDomain.entries()) {
      const total = bucket.items.length;
      const verified = bucket.items.filter(i => i.isVerified || i.reviewStatus === 'APPROVED').length;
      const conflictCount = conflictCountByDomain.get(domain) || 0;
      const avgAgeDays =
        total === 0
          ? 0
          : Math.round(
              (bucket.items.reduce((acc, ev) => acc + computeFreshnessScore(ev.retrievedAt, ev.category, nowMs).ageDays, 0) /
                total) *
                10
            ) / 10;
      const conflictRate = total === 0 ? 0 : Math.min(1, Math.round((conflictCount / total) * 100) / 100);
      const adjustedTrust = Math.max(
        15,
        Math.min(100, Math.round(bucket.baseTrust + Math.min(10, verified * 2) - conflictRate * 20))
      );

      const profile: SourceQualityProfile = {
        id: `srcprof_${workspaceId}_${domain.replace(/[^a-z0-9]/g, '_')}`,
        workspaceId,
        domain,
        sourceType: bucket.sourceType,
        baseTrustScore: adjustedTrust,
        verificationCount: verified,
        conflictCount,
        conflictRate,
        avgFreshnessDays: avgAgeDays,
        lastAuditedAt: new Date(nowMs).toISOString(),
      };
      db.saveSourceQualityProfile(profile);
      profiles.push(profile);
    }

    return profiles.sort((a, b) => b.baseTrustScore - a.baseTrustScore);
  },

  /**
   * Detects missing evidence, ungrounded recommendations, stale competitor profiles,
   * and unresolved contradictions across a workspace.
   */
  detectKnowledgeGaps(workspaceId: string, nowMs = Date.now()): KnowledgeGapItem[] {
    const existingById = new Map(db.listKnowledgeGaps(workspaceId).map(g => [g.id, g]));
    const activeGaps: KnowledgeGapItem[] = [];

    const saveOrReuse = (keySuffix: string, draft: Omit<KnowledgeGapItem, 'id' | 'workspaceId' | 'detectedAt' | 'status'>) => {
      const id = `gap_${workspaceId}_${keySuffix.replace(/[^a-z0-9_]/gi, '_').slice(0, 48)}`;
      const existing = existingById.get(id);
      if (existing && existing.status === 'RESOLVED') return;
      const gap: KnowledgeGapItem = {
        id,
        workspaceId,
        ...draft,
        status: 'OPEN',
        detectedAt: existing?.detectedAt || new Date(nowMs).toISOString(),
      };
      db.saveKnowledgeGap(gap);
      activeGaps.push(gap);
    };

    const evidenceList = db.listAllEvidenceForWorkspace(workspaceId);
    const competitors = db.getWarRoomCompetitors(workspaceId).filter(c => c.status === 'CONFIRMED');
    const rigNodes = db.listRigNodes(workspaceId);

    for (const comp of competitors) {
      const compNameLower = comp.name.toLowerCase();
      const pricingEvidence = evidenceList.filter(
        ev =>
          (ev.category || '').toLowerCase() === 'pricing' &&
          (comp.evidenceIds.includes(ev.id) ||
            ev.claim.toLowerCase().includes(compNameLower) ||
            ev.sourceUrl.toLowerCase().includes(extractDomain(comp.website)))
      );

      if (pricingEvidence.length === 0) {
        const compNode = rigNodes.find(
          n => n.entityType === 'COMPETITOR' && n.label.toLowerCase() === compNameLower
        );
        saveOrReuse(`pricing_${comp.id}`, {
          relatedEntityId: compNode?.id || comp.id,
          relatedEntityLabel: comp.name,
          topic: `Missing Verified Pricing for ${comp.name}`,
          gapDescription: `${comp.name} is tracked as an active competitor but has zero verified pricing evidence claims in this workspace.`,
          severity: 'HIGH',
          epistemicImpact: 'Pricing positioning comparisons and margin recommendations for this competitor are ungrounded.',
          recommendedVerificationQuery: `Fetch ${comp.website || comp.name} /pricing page and extract tier prices and seat limits.`,
        });
      }

      if (comp.lastCrawledAt) {
        const fresh = computeFreshnessScore(comp.lastCrawledAt, 'pricing', nowMs);
        if (fresh.isStale) {
          saveOrReuse(`stale_${comp.id}`, {
            relatedEntityId: comp.id,
            relatedEntityLabel: comp.name,
            topic: `Stale Intelligence Profile: ${comp.name} (${fresh.ageDays}d old)`,
            gapDescription: `Last verified signal for ${comp.name} is ${fresh.ageDays} days old (freshness score ${fresh.freshnessScore}/100).`,
            severity: 'MEDIUM',
            epistemicImpact: 'Recent pricing, packaging, or positioning changes may be missing from active strategy briefs.',
            recommendedVerificationQuery: `Re-scan ${comp.website} changelog, pricing, and product announcement feeds.`,
          });
        }
      }
    }

    const unresolvedConflicts = db.listConflictsForWorkspace(workspaceId).filter(c => c.status === 'UNRESOLVED');
    for (const conflict of unresolvedConflicts) {
      saveOrReuse(`conflict_${conflict.id}`, {
        relatedEntityId: conflict.id,
        relatedEntityLabel: conflict.category,
        topic: `Unresolved ${conflict.classification || 'Evidence'} Conflict`,
        gapDescription: conflict.description,
        severity: conflict.severity === 'HIGH' ? 'HIGH' : 'MEDIUM',
        epistemicImpact: 'Conflicting source claims reduce confidence in downstream strategic recommendations.',
        recommendedVerificationQuery: `Inspect conflicting URLs (${conflict.conflictingValues.map(v => extractDomain(v.sourceUrl)).join(' vs ')}) and verify authoritative source.`,
      });
    }

    const recs = db.getWarRoomRecommendations(workspaceId).filter(r => r.status === 'PROPOSED' && r.evidenceIds.length === 0);
    if (recs.length > 0) {
      saveOrReuse(`ungrounded_recs`, {
        topic: `${recs.length} Proposed Recommendation(s) Lack Evidence IDs`,
        gapDescription: `${recs.length} proposed strategic recommendation(s) currently have zero attached evidence IDs.`,
        severity: 'MEDIUM',
        epistemicImpact: 'Should be treated as unvalidated hypotheses until grounded in primary sources or validation experiments.',
        recommendedVerificationQuery: `Run targeted competitor & customer research job to attach verifiable evidence.`,
      });
    }

    return activeGaps;
  },

  /**
   * Resolves a knowledge gap manually when verified or researched.
   */
  resolveKnowledgeGap(workspaceId: string, gapId: string): KnowledgeGapItem {
    const gap = db.listKnowledgeGaps(workspaceId).find(g => g.id === gapId);
    if (!gap) throw new Error('Knowledge gap not found in workspace.');
    gap.status = 'RESOLVED';
    gap.resolvedAt = new Date().toISOString();
    return db.saveKnowledgeGap(gap);
  },

  /**
   * Runs full Evidence Intelligence Engine evaluation over a workspace.
   */
  evaluateWorkspaceEvidence(workspaceId: string, nowMs = Date.now()): EvidenceQualityEvaluation {
    const evidenceList = db.listAllEvidenceForWorkspace(workspaceId);
    const dedup = this.enrichAndDeduplicateEvidence(evidenceList, nowMs);
    for (const ev of evidenceList) {
      db.saveEvidence(ev);
    }

    const conflicts = db.listConflictsForWorkspace(workspaceId);
    const sourceProfiles = this.refreshSourceQualityProfiles(workspaceId, nowMs);
    const knowledgeGaps = this.detectKnowledgeGaps(workspaceId, nowMs);

    const total = evidenceList.length;
    const avgTrustScore =
      total === 0
        ? 0
        : Math.round(evidenceList.reduce((acc, ev) => acc + (ev.sourceTrustScore || 60), 0) / total);
    const avgFreshnessScore =
      total === 0
        ? 0
        : Math.round(evidenceList.reduce((acc, ev) => acc + (ev.freshnessScore || 60), 0) / total);

    return {
      totalEvidence: total,
      uniqueClaimsCount: dedup.uniqueEvidence.length,
      duplicatesCollapsedCount: dedup.duplicatesCollapsed.length,
      verifiedCount: evidenceList.filter(e => e.isVerified || e.reviewStatus === 'APPROVED').length,
      staleCount: evidenceList.filter(e => (e.freshnessScore ?? 100) < 45).length,
      avgTrustScore,
      avgFreshnessScore,
      conflictBreakdown: {
        concurrentContradictions: conflicts.filter(c => (c.classification || 'CONCURRENT_CONTRADICTION') === 'CONCURRENT_CONTRADICTION').length,
        temporalStateChanges: conflicts.filter(c => c.classification === 'TEMPORAL_STATE_CHANGE').length,
        ambiguousScopes: conflicts.filter(c => c.classification === 'AMBIGUOUS_SCOPE').length,
        resolvedCount: conflicts.filter(c => c.status !== 'UNRESOLVED').length,
      },
      knowledgeGaps,
      sourceProfiles,
    };
  },
};
