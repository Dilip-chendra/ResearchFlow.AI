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
  SourceReliabilityLedgerEntry,
} from '../types';
import { db } from '../db/store';
import { neonAdapter } from '../db/neonAdapter';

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
    .replace(/\.(?=\s|$)/g, ' ') // Strip sentence-ending periods while keeping decimals (e.g., 4.5, $49.99)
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

export function classifySourceAuthority(url?: string, claimType?: string, confidenceBasis?: string): {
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
  if (
    confidenceBasis === 'REGULATORY_FILING' ||
    confidenceBasis === 'OFFICIAL_STATISTICS' ||
    /(^|\.|\/)(sec\.gov|data\.worldbank\.org|worldbank\.org|fred\.stlouisfed\.org|gleif\.org|frankfurter\.dev|openalex\.org|arxiv\.org)/.test(lower)
  ) {
    return {
      sourceType: 'PRICING_OR_DOCS',
      baseTrustScore: confidenceBasis === 'REGULATORY_FILING' || lower.includes('sec.gov') || lower.includes('gleif.org') ? 98 : 96,
    };
  }
  if (/(wikidata\.org|github\.com)/.test(lower)) {
    return { sourceType: 'FIRST_PARTY_VENDOR', baseTrustScore: 84 };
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

export function isSyndicatedWireDomain(url?: string): boolean {
  const d = extractDomain(url);
  return /(prnewswire\.com|businesswire\.com|globenewswire\.com|accesswire\.com|einpresswire\.com|finance\.yahoo\.com|marketwatch\.com)/.test(d);
}

export interface DeduplicationOutcome {
  uniqueEvidence: Evidence[];
  duplicatesCollapsed: { duplicateId: string; canonicalId: string; reason: string }[];
  syndicatedClonesSuppressed: number;
}

export const evidenceIntelligenceEngine = {
  /**
   * Annotates Evidence records with canonical hashes, source trust heuristics, and freshness decay,
   * and links near-duplicate claims without erasing provenance.
   */
  enrichAndDeduplicateEvidence(evidenceList: Evidence[], nowMs = Date.now()): DeduplicationOutcome {
    const canonicalByHash = new Map<string, Evidence>();
    const uniqueByCategory = new Map<string, Array<{ ev: Evidence; tokens: Set<string>; nums: string }>>();
    const uniqueEvidence: Evidence[] = [];
    const duplicatesCollapsed: { duplicateId: string; canonicalId: string; reason: string }[] = [];
    let syndicatedClonesSuppressed = 0;

    const ordered = [...evidenceList].sort((a, b) => {
      const trustA = Math.max(a.sourceTrustScore || 0, classifySourceAuthority(a.sourceUrl, a.claimType, a.confidenceBasis).baseTrustScore) + (a.isVerified ? 10 : 0);
      const trustB = Math.max(b.sourceTrustScore || 0, classifySourceAuthority(b.sourceUrl, b.claimType, b.confidenceBasis).baseTrustScore) + (b.isVerified ? 10 : 0);
      if (trustB !== trustA) return trustB - trustA;
      return new Date(b.retrievedAt).getTime() - new Date(a.retrievedAt).getTime();
    });

    for (const item of ordered) {
      const auth = classifySourceAuthority(item.sourceUrl, item.claimType, item.confidenceBasis);
      const effectivePubDate =
        item.sourcePublicationDate && Number.isFinite(Date.parse(item.sourcePublicationDate))
          ? item.sourcePublicationDate
          : item.retrievedAt;
      const fresh = computeFreshnessScore(effectivePubDate, item.category, nowMs);
      const hash = computeCanonicalHash(item.category, item.claim);

      item.canonicalHash = hash;
      item.sourceTrustScore = Math.max(item.sourceTrustScore || 0, auth.baseTrustScore);
      item.freshnessScore = fresh.freshnessScore;

      const exactMatch = canonicalByHash.get(hash);
      if (exactMatch && exactMatch.id !== item.id) {
        const domainA = extractDomain(exactMatch.sourceUrl);
        const domainB = extractDomain(item.sourceUrl);
        const isWireClone =
          domainA !== domainB && (isSyndicatedWireDomain(item.sourceUrl) || isSyndicatedWireDomain(exactMatch.sourceUrl));
        if (isWireClone) syndicatedClonesSuppressed++;
        item.duplicateOfId = exactMatch.id;
        duplicatesCollapsed.push({
          duplicateId: item.id,
          canonicalId: exactMatch.id,
          reason: isWireClone
            ? `Syndicated wire/press clone suppressed across domains (${domainB} mirrors ${domainA})`
            : `Exact normalized claim token hash match (${hash})`,
        });
        continue;
      }

      // Check fuzzy semantic overlap against kept canonical evidence in the SAME category using pre-tokenized sets
      const itemTokens = new Set(tokenizeNormalized(item.claim));
      const itemNums = (item.claim.match(/\$?\d+(?:[.,]\d+)?/g) || []).join(',');
      const catBucket = uniqueByCategory.get(item.category) || [];

      let nearDuplicate: Evidence | undefined;
      let bestSim = 0;
      for (const candidate of catBucket) {
        if (candidate.nums !== itemNums) continue;
        if (itemTokens.size === 0 && candidate.tokens.size === 0) {
          bestSim = 1;
          nearDuplicate = candidate.ev;
          break;
        }
        if (itemTokens.size === 0 || candidate.tokens.size === 0) continue;
        let intersection = 0;
        const [smaller, larger] =
          itemTokens.size <= candidate.tokens.size
            ? [itemTokens, candidate.tokens]
            : [candidate.tokens, itemTokens];
        for (const t of smaller) {
          if (larger.has(t)) intersection++;
        }
        const union = itemTokens.size + candidate.tokens.size - intersection;
        const sim = union === 0 ? 0 : intersection / union;
        if (sim >= 0.78 && sim > bestSim) {
          bestSim = sim;
          nearDuplicate = candidate.ev;
        }
      }

      if (nearDuplicate) {
        const domDup = extractDomain(item.sourceUrl);
        const domOrig = extractDomain(nearDuplicate.sourceUrl);
        const isCrossSiteMirror = domDup !== domOrig && bestSim >= 0.85;
        if (isCrossSiteMirror || isSyndicatedWireDomain(item.sourceUrl)) syndicatedClonesSuppressed++;
        item.duplicateOfId = nearDuplicate.id;
        duplicatesCollapsed.push({
          duplicateId: item.id,
          canonicalId: nearDuplicate.id,
          reason: isCrossSiteMirror
            ? `Syndicated mirror overlap ${Math.round(bestSim * 100)}% (${domDup} repeats ${domOrig})`
            : `Token Jaccard overlap ${Math.round(bestSim * 100)}% in category "${item.category}"`,
        });
        continue;
      }

      item.duplicateOfId = undefined;
      canonicalByHash.set(hash, item);
      catBucket.push({ ev: item, tokens: itemTokens, nums: itemNums });
      uniqueByCategory.set(item.category, catBucket);
      uniqueEvidence.push(item);
    }

    return { uniqueEvidence, duplicatesCollapsed, syndicatedClonesSuppressed };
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

      // Persist Phase 4 SourceReliabilityLedgerEntry without conflating separate metrics into one opaque score
      const correctionsForDomain = db
        .listWorkspaceCorrections(workspaceId, 'FACT_OVERRIDE')
        .filter((c) => String(c.payload?.domain || c.targetKey).includes(domain)).length;
      const syndicatedForDomain = evidenceList.filter(
        (e) => extractDomain(e.sourceUrl) === domain && Boolean(e.duplicateOfId) && isSyndicatedWireDomain(e.sourceUrl)
      ).length;
      const freshnessScore = Math.max(10, Math.round(100 - Math.min(90, avgAgeDays * 0.8)));
      const ledgerEntry: SourceReliabilityLedgerEntry = {
        id: `rel_${workspaceId}_${domain.replace(/[^a-z0-9]/g, '_')}`,
        workspaceId,
        domainOrProvider: domain,
        sourceType: bucket.sourceType,
        reachabilityScore: 100,
        freshnessScore,
        contradictionCount: conflictCount,
        correctionCount: correctionsForDomain,
        verifiedClaimsCount: verified,
        syndicatedCloneCount: syndicatedForDomain,
        compositeReliabilityScore: adjustedTrust,
        licenseTag: isSyndicatedWireDomain(domain) ? 'Syndicated Press Wire' : 'Public Source / Attribution Tracked',
        lastCheckedAt: new Date(nowMs).toISOString(),
        updatedAt: new Date(nowMs).toISOString(),
      };
      db.upsertSourceReliability(ledgerEntry);
      const sql = (neonAdapter as any).sql;
      if (sql && neonAdapter.isAvailable()) {
        Promise.resolve(
          sql.transaction([
            sql`SELECT set_config('app.current_workspace_id', ${workspaceId}, true)`,
            sql`
              INSERT INTO evidence_source_reliability (
                id, workspace_id, domain_or_provider, source_type, reachability_score, freshness_score,
                contradiction_count, correction_count, verified_claims_count, syndicated_clone_count,
                composite_reliability_score, license_tag, last_checked_at, updated_at
              ) VALUES (
                ${ledgerEntry.id}, ${workspaceId}, ${domain}, ${bucket.sourceType}, 100, ${freshnessScore},
                ${conflictCount}, ${correctionsForDomain}, ${verified}, ${syndicatedForDomain},
                ${adjustedTrust}, ${ledgerEntry.licenseTag}, NOW(), NOW()
              )
              ON CONFLICT (workspace_id, domain_or_provider) DO UPDATE SET
                freshness_score = EXCLUDED.freshness_score,
                contradiction_count = EXCLUDED.contradiction_count,
                correction_count = EXCLUDED.correction_count,
                verified_claims_count = EXCLUDED.verified_claims_count,
                syndicated_clone_count = EXCLUDED.syndicated_clone_count,
                composite_reliability_score = EXCLUDED.composite_reliability_score,
                updated_at = NOW()
            `,
          ])
        ).catch(() => {});
      }
    }

    return profiles.sort((a, b) => b.baseTrustScore - a.baseTrustScore);
  },

  /**
   * Evaluates claim verification heuristics on a curated synthetic benchmark dataset (not real-world production recall).
   */
  runClaimVerificationEvaluation(): {
    evaluatedCases: number;
    passedCases: number;
    exactMatchRate: number;
    scopeDisclaimer: string;
    cases: Array<{ caseId: string; expected: string; observed: string; passed: boolean }>;
  } {
    const cases: Array<{ caseId: string; expected: string; observed: string; passed: boolean }> = [];

    const c1 = classifyConflictVsTemporalShift({
      valueA: '$49/mo Pro plan',
      valueB: '$79/mo Pro plan',
      sourceUrlA: 'https://vendor.example/pricing',
      sourceUrlB: 'https://vendor.example/pricing',
      retrievedAtA: '2026-01-01T00:00:00Z',
      retrievedAtB: '2026-02-01T00:00:00Z',
    });
    cases.push({
      caseId: 'temporal_price_change_31d',
      expected: 'TEMPORAL_STATE_CHANGE',
      observed: c1.classification,
      passed: c1.classification === 'TEMPORAL_STATE_CHANGE',
    });

    const c2 = classifyConflictVsTemporalShift({
      valueA: 'SSO costs $79/seat',
      valueB: 'SSO costs $39/seat',
      sourceUrlA: 'https://vendor.example/pricing',
      sourceUrlB: 'https://help.vendor.example/sso',
      retrievedAtA: '2026-02-01T00:00:00Z',
      retrievedAtB: '2026-02-01T01:00:00Z',
    });
    cases.push({
      caseId: 'concurrent_contradiction_same_day',
      expected: 'CONCURRENT_CONTRADICTION',
      observed: c2.classification,
      passed: c2.classification === 'CONCURRENT_CONTRADICTION',
    });

    const c3 = classifyConflictVsTemporalShift({
      valueA: 'Free trial starter $15',
      valueB: 'Custom annual enterprise seat $120',
      sourceUrlA: 'https://vendor.example/pricing',
      sourceUrlB: 'https://g2.com/products/vendor',
      retrievedAtA: '2026-02-01T00:00:00Z',
      retrievedAtB: '2026-02-01T01:00:00Z',
    });
    cases.push({
      caseId: 'mixed_tier_ambiguous_scope',
      expected: 'AMBIGUOUS_SCOPE',
      observed: c3.classification,
      passed: c3.classification === 'AMBIGUOUS_SCOPE',
    });

    const secAuth = classifySourceAuthority('https://data.sec.gov/api/xbrl/companyfacts/CIK0000320193.json', 'OBSERVED_CLAIM', 'REGULATORY_FILING');
    cases.push({
      caseId: 'sec_edgar_authority_rank',
      expected: '>=95',
      observed: String(secAuth.baseTrustScore),
      passed: secAuth.baseTrustScore >= 95,
    });

    const aiAuth = classifySourceAuthority('https://vendor.example', 'INFERRED_SYNTHESIS');
    cases.push({
      caseId: 'ai_inference_bounded_trust',
      expected: '<60',
      observed: String(aiAuth.baseTrustScore),
      passed: aiAuth.baseTrustScore < 60,
    });

    const synOut = this.enrichAndDeduplicateEvidence([
      {
        id: 'ev_orig',
        researchJobId: 'j1',
        workspaceId: 'ws_eval',
        sourceId: 's1',
        category: 'pricing',
        claim: 'Acme Cloud raised Pro plan price from $49 to $79 per seat monthly.',
        supportingText: 'Acme Cloud raised Pro plan price from $49 to $79 per seat monthly.',
        sourceUrl: 'https://acme.example/blog/pricing-update',
        sourceTitle: 'Acme Blog',
        retrievedAt: '2026-02-10T00:00:00Z',
        isVerified: true,
        confidence: 'HIGH',
        evidenceType: 'PRICING',
      },
      {
        id: 'ev_wire',
        researchJobId: 'j1',
        workspaceId: 'ws_eval',
        sourceId: 's2',
        category: 'pricing',
        claim: 'Acme Cloud raised Pro plan price from $49 to $79 per seat monthly.',
        supportingText: 'Acme Cloud raised Pro plan price from $49 to $79 per seat monthly.',
        sourceUrl: 'https://www.prnewswire.com/news-releases/acme-cloud-pricing.html',
        sourceTitle: 'PRNewswire Mirror',
        retrievedAt: '2026-02-10T01:00:00Z',
        isVerified: false,
        confidence: 'MEDIUM',
        evidenceType: 'PRICING',
      },
    ]);
    cases.push({
      caseId: 'syndicated_pr_clone_suppressed',
      expected: '1_suppressed',
      observed: `${synOut.syndicatedClonesSuppressed}_suppressed`,
      passed: synOut.syndicatedClonesSuppressed === 1 && synOut.uniqueEvidence.length === 1,
    });

    // Extended 12 additional curated cases (total = 18 deterministic evaluation cases)
    const cTempSameHost = classifyConflictVsTemporalShift({
      valueA: 'Free plan includes 5 seats',
      valueB: 'Free plan capped at 2 seats',
      sourceUrlA: 'https://competitor.io/pricing',
      sourceUrlB: 'https://competitor.io/pricing',
      retrievedAtA: '2026-01-01T00:00:00Z',
      retrievedAtB: '2026-01-02T00:00:00Z',
    });
    cases.push({
      caseId: 'same_domain_18h_temporal_shift',
      expected: 'TEMPORAL_STATE_CHANGE',
      observed: cTempSameHost.classification,
      passed: cTempSameHost.classification === 'TEMPORAL_STATE_CHANGE',
    });

    const bwOut = this.enrichAndDeduplicateEvidence([
      {
        id: 'ev_bw_1',
        researchJobId: 'j1',
        workspaceId: 'ws_eval',
        sourceId: 's1',
        category: 'company',
        claim: 'Nimbus Corp expanded European cloud regions with Frankfurt availability zone.',
        supportingText: 'Nimbus Corp expanded European cloud regions with Frankfurt availability zone.',
        sourceUrl: 'https://nimbus.example/press/frankfurt',
        sourceTitle: 'Nimbus Press',
        retrievedAt: '2026-02-12T00:00:00Z',
        isVerified: true,
        confidence: 'HIGH',
        evidenceType: 'GENERAL',
      },
      {
        id: 'ev_bw_2',
        researchJobId: 'j1',
        workspaceId: 'ws_eval',
        sourceId: 's2',
        category: 'company',
        claim: 'Nimbus Corp expanded European cloud regions with Frankfurt availability zone.',
        supportingText: 'Nimbus Corp expanded European cloud regions with Frankfurt availability zone.',
        sourceUrl: 'https://www.businesswire.com/news/home/nimbus-frankfurt',
        sourceTitle: 'BusinessWire',
        retrievedAt: '2026-02-12T02:00:00Z',
        isVerified: false,
        confidence: 'MEDIUM',
        evidenceType: 'GENERAL',
      },
    ]);
    cases.push({
      caseId: 'businesswire_syndicated_clone',
      expected: '1_suppressed',
      observed: `${bwOut.syndicatedClonesSuppressed}_suppressed`,
      passed: bwOut.syndicatedClonesSuppressed === 1,
    });

    const staleCheck = computeFreshnessScore('2025-01-01T00:00:00Z', 'pricing', new Date('2026-02-01T00:00:00Z').getTime());
    cases.push({
      caseId: 'stale_pricing_13_months',
      expected: 'isStale=true',
      observed: `isStale=${staleCheck.isStale}`,
      passed: staleCheck.isStale && staleCheck.freshnessScore < 45,
    });

    const freshCheck = computeFreshnessScore('2026-01-29T00:00:00Z', 'pricing', new Date('2026-02-01T00:00:00Z').getTime());
    cases.push({
      caseId: 'fresh_pricing_3_days',
      expected: 'isStale=false',
      observed: `isStale=${freshCheck.isStale}`,
      passed: !freshCheck.isStale && freshCheck.freshnessScore >= 90,
    });

    const wbAuth = classifySourceAuthority('https://data.worldbank.org/indicator/NY.GDP.MKTP.KD.ZG', 'OBSERVED_CLAIM', 'OFFICIAL_STATISTICS');
    cases.push({
      caseId: 'world_bank_official_stats_rank',
      expected: '>=95',
      observed: String(wbAuth.baseTrustScore),
      passed: wbAuth.baseTrustScore >= 95,
    });

    const socialAuth = classifySourceAuthority('https://news.ycombinator.com/item?id=999');
    cases.push({
      caseId: 'social_hn_bounded_trust',
      expected: '<65',
      observed: String(socialAuth.baseTrustScore),
      passed: socialAuth.baseTrustScore < 65,
    });

    const pricingDocsAuth = classifySourceAuthority('https://stripe.com/pricing');
    cases.push({
      caseId: 'first_party_pricing_page_trust',
      expected: '>=85',
      observed: String(pricingDocsAuth.baseTrustScore),
      passed: pricingDocsAuth.baseTrustScore >= 85,
    });

    const missingAuth = classifySourceAuthority(undefined);
    cases.push({
      caseId: 'missing_source_url_low_trust',
      expected: '<=50',
      observed: String(missingAuth.baseTrustScore),
      passed: missingAuth.baseTrustScore <= 50,
    });

    const numMismatch = this.enrichAndDeduplicateEvidence([
      {
        id: 'ev_num_1',
        researchJobId: 'j1',
        workspaceId: 'ws_eval',
        sourceId: 's1',
        category: 'pricing',
        claim: 'CloudRunner Enterprise tier starts at $199/mo billed annually',
        supportingText: '$199/mo',
        sourceUrl: 'https://cloudrunner.io/pricing',
        sourceTitle: 'CloudRunner',
        retrievedAt: '2026-02-12T00:00:00Z',
        isVerified: true,
        confidence: 'HIGH',
        evidenceType: 'PRICING',
      },
      {
        id: 'ev_num_2',
        researchJobId: 'j1',
        workspaceId: 'ws_eval',
        sourceId: 's2',
        category: 'pricing',
        claim: 'CloudRunner Enterprise tier starts at $299/mo billed annually',
        supportingText: '$299/mo',
        sourceUrl: 'https://g2.com/products/cloudrunner',
        sourceTitle: 'G2',
        retrievedAt: '2026-02-12T00:00:00Z',
        isVerified: false,
        confidence: 'MEDIUM',
        evidenceType: 'PRICING',
      },
    ]);
    cases.push({
      caseId: 'distinct_numeric_prices_preserved',
      expected: '2_unique',
      observed: `${numMismatch.uniqueEvidence.length}_unique`,
      passed: numMismatch.uniqueEvidence.length === 2,
    });

    const nearParaphrase = this.enrichAndDeduplicateEvidence([
      {
        id: 'ev_para_1',
        researchJobId: 'j1',
        workspaceId: 'ws_eval',
        sourceId: 's1',
        category: 'features',
        claim: 'Platform supports SAML SSO authentication and immutable workspace audit logs.',
        supportingText: 'SAML SSO and immutable audit logs',
        sourceUrl: 'https://vendor.io/security',
        sourceTitle: 'Vendor Security',
        retrievedAt: '2026-02-12T00:00:00Z',
        isVerified: true,
        confidence: 'HIGH',
        evidenceType: 'FEATURE',
      },
      {
        id: 'ev_para_2',
        researchJobId: 'j1',
        workspaceId: 'ws_eval',
        sourceId: 's2',
        category: 'features',
        claim: 'Vendor platform supports SAML SSO authentication and immutable workspace audit logs',
        supportingText: 'SAML SSO authentication & immutable workspace audit logs',
        sourceUrl: 'https://vendor.io/docs/sso',
        sourceTitle: 'Vendor Docs',
        retrievedAt: '2026-02-12T01:00:00Z',
        isVerified: true,
        confidence: 'HIGH',
        evidenceType: 'FEATURE',
      },
    ]);
    cases.push({
      caseId: 'near_identical_feature_collapsed',
      expected: '1_unique',
      observed: `${nearParaphrase.uniqueEvidence.length}_unique`,
      passed: nearParaphrase.uniqueEvidence.length === 1,
    });

    const reviewAuth = classifySourceAuthority('https://www.g2.com/products/linear/reviews');
    cases.push({
      caseId: 'user_review_platform_trust_band',
      expected: '60..75',
      observed: String(reviewAuth.baseTrustScore),
      passed: reviewAuth.baseTrustScore >= 60 && reviewAuth.baseTrustScore <= 75,
    });

    const cAnnualVsMonthly = classifyConflictVsTemporalShift({
      valueA: 'Starter annual billing at $19/seat',
      valueB: 'Enterprise custom seat contract at $149/seat',
      sourceUrlA: 'https://acme.io/pricing',
      sourceUrlB: 'https://capterra.com/p/acme',
      retrievedAtA: '2026-02-12T00:00:00Z',
      retrievedAtB: '2026-02-12T01:00:00Z',
    });
    cases.push({
      caseId: 'starter_vs_enterprise_ambiguous_scope',
      expected: 'AMBIGUOUS_SCOPE',
      observed: cAnnualVsMonthly.classification,
      passed: cAnnualVsMonthly.classification === 'AMBIGUOUS_SCOPE',
    });

    const passedCases = cases.filter((c) => c.passed).length;
    return {
      evaluatedCases: cases.length,
      passedCases,
      exactMatchRate: Number((passedCases / cases.length).toFixed(2)),
      scopeDisclaimer:
        `Deterministic internal verification test set (${cases.length} curated synthetic cases covering temporal shifts, contradictions, ambiguous scopes, syndicated mirrors, staleness, and source authority). Real-world accuracy depends on live source coverage and human verification.`,
      cases,
    };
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
