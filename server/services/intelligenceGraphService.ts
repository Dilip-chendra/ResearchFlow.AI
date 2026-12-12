import crypto from 'crypto';
import {
  CompetitiveChangeItem,
  CompetitorHistoryComparison,
  ConfidenceLevel,
  ConflictItem,
  Evidence,
  IntelligenceEdge,
  IntelligenceEntityNode,
  MarketObservation,
  RIGEntityType,
  RIGEpistemicStatus,
  RIGRelationType,
  StrategicDecision,
  WarRoomCompetitor,
} from '../types';
import { db } from '../db/store';
import {
  classifySourceAuthority,
  computeFreshnessScore,
  extractDomain,
} from './evidenceIntelligenceEngine';

function toConfidenceBand(score: number): ConfidenceLevel {
  if (score >= 75) return 'HIGH';
  if (score >= 45) return 'MEDIUM';
  return 'LOW';
}

export function normalizeCanonicalKey(entityType: RIGEntityType, rawLabel: string): string {
  let clean = (rawLabel || '').trim().toLowerCase();
  if (clean.startsWith('http')) {
    clean = extractDomain(clean);
  }
  if (entityType === 'COMPETITOR' || entityType === 'COMPANY') {
    clean = clean
      .replace(/^www\./, '')
      .replace(/\b(inc|llc|ltd|corp|co|gmbh|plc|ai|io)\b\.?/gi, '')
      .replace(/\.(com|io|ai|co|org|net|app|dev)$/i, '')
      .replace(/[^a-z0-9]+/g, '-')
      .replace(/^-+|-+$/g, '');
  } else {
    clean = clean.replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '').slice(0, 64);
  }
  return clean || crypto.createHash('sha1').update(rawLabel || entityType).digest('hex').slice(0, 12);
}

function stableId(prefix: string, workspaceId: string, parts: string[]): string {
  const hash = crypto.createHash('sha1').update(`${workspaceId}::${parts.join('::')}`).digest('hex').slice(0, 14);
  return `${prefix}_${hash}`;
}

function statesDiffer(a: any, b: any): boolean {
  if (a === undefined && b === undefined) return false;
  if (a === null && b === null) return false;
  const norm = (v: any) => (typeof v === 'object' ? JSON.stringify(v) : String(v ?? '').trim());
  return norm(a) !== norm(b) && norm(b).length > 0;
}

function resolveChangeActorName(chg: CompetitiveChangeItem): string {
  const fromTitle = chg.sourceTitle?.split(/[:|-]/)[0]?.trim();
  if (fromTitle && fromTitle.length >= 2 && fromTitle.length <= 48) return fromTitle;
  return extractDomain(chg.sourceUrl);
}

export interface UpsertNodeInput {
  workspaceId: string;
  entityType: RIGEntityType;
  label: string;
  summary?: string;
  attributes?: Record<string, any>;
  aliases?: string[];
  epistemicStatus?: RIGEpistemicStatus;
  confidenceScore?: number;
  observedAt?: string;
  verifiedAt?: string;
  sourceId?: string;
  sourceUrl?: string;
  sourceTitle?: string;
  evidenceId?: string;
  trackFieldsForHistory?: string[];
}

export const intelligenceGraphService = {
  /**
   * Resolves an existing node in the workspace by canonical key, alias, or website domain,
   * creating a new node or updating it and recording immutable TMM observations on meaningful state changes.
   */
  upsertNode(input: UpsertNodeInput): { node: IntelligenceEntityNode; newObservations: MarketObservation[] } {
    const nowIso = input.observedAt || new Date().toISOString();
    const canonicalKey = normalizeCanonicalKey(input.entityType, input.label);
    const labelLower = input.label.trim().toLowerCase();
    const domain = input.sourceUrl ? extractDomain(input.sourceUrl) : undefined;

    let existing = db.findRigNodeByCanonicalKey(input.workspaceId, input.entityType, canonicalKey);
    if (!existing) {
      // Alias / domain resolution fallback within workspace
      const candidates = db.listRigNodes(input.workspaceId, input.entityType);
      existing = candidates.find(n => {
        if (n.label.toLowerCase() === labelLower) return true;
        if (n.aliases.some(a => a.toLowerCase() === labelLower || normalizeCanonicalKey(input.entityType, a) === canonicalKey)) {
          return true;
        }
        if (domain && domain !== 'internal-inference' && typeof n.attributes?.website === 'string') {
          return extractDomain(n.attributes.website) === domain;
        }
        return false;
      });
    }

    const newObservations: MarketObservation[] = [];
    const nextConfidence = Math.max(15, Math.min(98, Math.round(input.confidenceScore ?? existing?.confidenceScore ?? 65)));
    const fresh = computeFreshnessScore(input.verifiedAt || nowIso);

    if (!existing) {
      const nodeId = stableId('node', input.workspaceId, [input.entityType, canonicalKey]);
      const node: IntelligenceEntityNode = {
        id: nodeId,
        workspaceId: input.workspaceId,
        entityType: input.entityType,
        canonicalKey,
        label: input.label.trim(),
        summary: (input.summary || input.label).trim(),
        attributes: { ...(input.attributes || {}) },
        epistemicStatus: input.epistemicStatus || 'FACT',
        confidenceScore: nextConfidence,
        confidenceBand: toConfidenceBand(nextConfidence),
        firstObservedAt: nowIso,
        lastObservedAt: nowIso,
        lastVerifiedAt: input.verifiedAt || nowIso,
        sourceIds: input.sourceId ? [input.sourceId] : [],
        evidenceIds: input.evidenceId ? [input.evidenceId] : [],
        aliases: Array.from(new Set([input.label.trim(), ...(input.aliases || [])])),
        observationCount: 1,
        freshnessScore: fresh.freshnessScore,
        isStale: fresh.isStale,
        version: 1,
        createdAt: nowIso,
        updatedAt: nowIso,
      };
      db.saveRigNode(node);

      if (['COMPANY', 'COMPETITOR', 'PRICING_CHANGE', 'PRODUCT_LAUNCH', 'DECISION', 'OUTCOME'].includes(input.entityType)) {
        const initObs = this.recordObservation({
          workspaceId: input.workspaceId,
          entityNodeId: node.id,
          entityLabel: node.label,
          entityType: node.entityType,
          fieldChanged: 'baseline_state',
          previousState: null,
          newState: node.attributes?.pricingModel || node.summary,
          changeSummary: `Initial ${input.entityType.toLowerCase().replace(/_/g, ' ')} state observed for ${node.label}.`,
          sourceId: input.sourceId,
          sourceUrl: input.sourceUrl,
          sourceTitle: input.sourceTitle,
          evidenceId: input.evidenceId,
          observedAt: nowIso,
          confidenceScore: nextConfidence,
          epistemicStatus: node.epistemicStatus,
        });
        newObservations.push(initObs);
      }

      return { node, newObservations };
    }

    const trackedFields = input.trackFieldsForHistory || ['pricingModel', 'positioningSummary', 'tier', 'status'];
    const incomingAttrs = input.attributes || {};
    let changed = false;

    for (const field of trackedFields) {
      if (incomingAttrs[field] !== undefined && statesDiffer(existing.attributes[field], incomingAttrs[field])) {
        const obs = this.recordObservation({
          workspaceId: input.workspaceId,
          entityNodeId: existing.id,
          entityLabel: existing.label,
          entityType: existing.entityType,
          fieldChanged: field,
          previousState: existing.attributes[field] ?? null,
          newState: incomingAttrs[field],
          changeSummary: `${existing.label} updated "${field}" from "${String(existing.attributes[field] ?? 'unset')}" to "${String(incomingAttrs[field])}".`,
          sourceId: input.sourceId,
          sourceUrl: input.sourceUrl,
          sourceTitle: input.sourceTitle,
          evidenceId: input.evidenceId,
          observedAt: nowIso,
          confidenceScore: nextConfidence,
          epistemicStatus: input.epistemicStatus || existing.epistemicStatus,
        });
        newObservations.push(obs);
        changed = true;
      }
    }

    if (input.summary && input.summary.trim().length > 10 && statesDiffer(existing.summary, input.summary.trim()) && existing.entityType !== 'COMPETITOR') {
      changed = true;
    }

    const updatedSourceIds = input.sourceId
      ? Array.from(new Set([...existing.sourceIds, input.sourceId]))
      : existing.sourceIds;
    const updatedEvidenceIds = input.evidenceId
      ? Array.from(new Set([...existing.evidenceIds, input.evidenceId]))
      : existing.evidenceIds;
    const updatedAliases = Array.from(new Set([...existing.aliases, input.label.trim(), ...(input.aliases || [])]));

    const updated: IntelligenceEntityNode = {
      ...existing,
      summary: input.summary && input.summary.trim().length >= existing.summary.length ? input.summary.trim() : existing.summary,
      attributes: { ...existing.attributes, ...incomingAttrs },
      confidenceScore: nextConfidence,
      confidenceBand: toConfidenceBand(nextConfidence),
      lastObservedAt: nowIso > existing.lastObservedAt ? nowIso : existing.lastObservedAt,
      lastVerifiedAt: input.verifiedAt && input.verifiedAt > existing.lastVerifiedAt ? input.verifiedAt : existing.lastVerifiedAt,
      sourceIds: updatedSourceIds,
      evidenceIds: updatedEvidenceIds,
      aliases: updatedAliases,
      observationCount: changed ? existing.observationCount + 1 : existing.observationCount,
      freshnessScore: fresh.freshnessScore,
      isStale: fresh.isStale,
      version: changed ? existing.version + 1 : existing.version,
      updatedAt: changed ? new Date().toISOString() : existing.updatedAt,
    };

    if (
      changed ||
      updatedSourceIds.length !== existing.sourceIds.length ||
      updatedEvidenceIds.length !== existing.evidenceIds.length ||
      updatedAliases.length !== existing.aliases.length
    ) {
      db.saveRigNode(updated);
    }

    return { node: updated, newObservations };
  },

  recordObservation(params: {
    workspaceId: string;
    entityNodeId: string;
    entityLabel: string;
    entityType: RIGEntityType;
    fieldChanged: string;
    previousState: any;
    newState: any;
    changeSummary: string;
    sourceId?: string;
    sourceUrl?: string;
    sourceTitle?: string;
    evidenceId?: string;
    observedAt?: string;
    publishedAt?: string;
    confidenceScore?: number;
    epistemicStatus?: RIGEpistemicStatus;
  }): MarketObservation {
    const recordedAt = params.observedAt || new Date().toISOString();
    const dedupKey = `${params.entityNodeId}::${params.fieldChanged}::${JSON.stringify(params.previousState)}::${JSON.stringify(params.newState)}`;
    const obsId = stableId('obs', params.workspaceId, [dedupKey]);
    const obs: MarketObservation = {
      id: obsId,
      workspaceId: params.workspaceId,
      entityNodeId: params.entityNodeId,
      entityLabel: params.entityLabel,
      entityType: params.entityType,
      fieldChanged: params.fieldChanged,
      previousState: params.previousState,
      newState: params.newState,
      changeSummary: params.changeSummary,
      sourceId: params.sourceId,
      sourceUrl: params.sourceUrl,
      sourceTitle: params.sourceTitle,
      evidenceId: params.evidenceId,
      firstObservedAt: recordedAt,
      publishedAt: params.publishedAt,
      lastVerifiedAt: recordedAt,
      confidenceScore: params.confidenceScore ?? 70,
      epistemicStatus: params.epistemicStatus || 'FACT',
      verificationState: params.evidenceId ? 'VERIFIED' : 'OBSERVED',
      recordedAt,
    };
    return db.saveTmmObservation(obs);
  },

  linkEntities(params: {
    workspaceId: string;
    sourceNodeId: string;
    targetNodeId: string;
    relationType: RIGRelationType;
    epistemicStatus?: RIGEpistemicStatus;
    confidenceScore?: number;
    weight?: number;
    supportingEvidenceIds?: string[];
    observationId?: string;
    metadata?: Record<string, any>;
    observedAt?: string;
  }): IntelligenceEdge {
    const edgeId = stableId('edge', params.workspaceId, [
      params.sourceNodeId,
      params.relationType,
      params.targetNodeId,
    ]);
    const nowIso = params.observedAt || new Date().toISOString();
    const existing = db.listRigEdges(params.workspaceId, params.sourceNodeId).find(e => e.id === edgeId);
    const mergedEvIds = Array.from(
      new Set([...(existing?.supportingEvidenceIds || []), ...(params.supportingEvidenceIds || [])])
    );

    const edge: IntelligenceEdge = {
      id: edgeId,
      workspaceId: params.workspaceId,
      sourceNodeId: params.sourceNodeId,
      targetNodeId: params.targetNodeId,
      relationType: params.relationType,
      weight: params.weight ?? existing?.weight ?? 0.8,
      epistemicStatus: params.epistemicStatus || existing?.epistemicStatus || 'FACT',
      confidenceScore: params.confidenceScore ?? existing?.confidenceScore ?? 75,
      supportingEvidenceIds: mergedEvIds,
      observationId: params.observationId || existing?.observationId,
      metadata: { ...(existing?.metadata || {}), ...(params.metadata || {}) },
      firstObservedAt: existing?.firstObservedAt || nowIso,
      lastObservedAt: nowIso > (existing?.lastObservedAt || '') ? nowIso : existing!.lastObservedAt,
      createdAt: existing?.createdAt || nowIso,
      updatedAt: existing ? existing.updatedAt : nowIso,
    };

    if (!existing || mergedEvIds.length !== existing.supportingEvidenceIds.length) {
      db.saveRigEdge(edge);
    }
    return edge;
  },

  syncWorkspaceToGraph(workspaceId: string): {
    nodesCount: number;
    edgesCount: number;
    observationsCount: number;
  } {
    const ws = db.getWorkspace(workspaceId);
    const companyProfile = db.getCompanyProfile(workspaceId);
    const marketModel = db.getMarketModel(workspaceId);
    const nowIso = new Date().toISOString();

    const companyName = companyProfile?.companyName || ws?.businessName || ws?.name || 'Primary Company';
    const { node: companyNode } = this.upsertNode({
      workspaceId,
      entityType: 'COMPANY',
      label: companyName,
      summary: companyProfile?.description || ws?.description || 'Primary workspace product',
      attributes: {
        industry: ws?.industry || marketModel?.marketCategory || 'B2B SaaS',
        website: companyProfile?.website,
      },
      epistemicStatus: 'FACT',
      confidenceScore: 90,
      observedAt: ws?.createdAt || nowIso,
    });

    if (marketModel?.marketCategory || ws?.industry) {
      const { node: marketNode } = this.upsertNode({
        workspaceId,
        entityType: 'MARKET',
        label: marketModel?.marketCategory || ws?.industry || 'Target Market',
        summary: `Strategic market focus for ${companyName}`,
        epistemicStatus: 'FACT',
        confidenceScore: 85,
      });
      this.linkEntities({
        workspaceId,
        sourceNodeId: companyNode.id,
        targetNodeId: marketNode.id,
        relationType: 'OPERATES_IN',
        epistemicStatus: 'FACT',
        confidenceScore: 88,
      });
    }

    if (marketModel?.targetCustomers || ws?.targetAudience) {
      const { node: segNode } = this.upsertNode({
        workspaceId,
        entityType: 'CUSTOMER_SEGMENT',
        label: (marketModel?.targetCustomers || ws?.targetAudience || 'Core Segment').slice(0, 60),
        summary: marketModel?.targetCustomers || ws?.targetAudience,
        epistemicStatus: 'FACT',
        confidenceScore: 80,
      });
      this.linkEntities({
        workspaceId,
        sourceNodeId: companyNode.id,
        targetNodeId: segNode.id,
        relationType: 'TARGETS_SEGMENT',
        epistemicStatus: 'FACT',
        confidenceScore: 82,
      });
    }

    const competitors = db.getWarRoomCompetitors(workspaceId);
    const compNodeById = new Map<string, IntelligenceEntityNode>();
    for (const comp of competitors) {
      const { node: compNode } = this.upsertNode({
        workspaceId,
        entityType: 'COMPETITOR',
        label: comp.name,
        summary: comp.positioningSummary,
        aliases: comp.website ? [comp.website, extractDomain(comp.website)] : [],
        attributes: {
          competitorId: comp.id,
          website: comp.website,
          tier: comp.tier,
          status: comp.status,
          pricingModel: comp.pricingModel,
          positioningSummary: comp.positioningSummary,
          strengths: comp.strengths,
          weaknesses: comp.weaknesses,
        },
        epistemicStatus: comp.evidenceIds.length > 0 ? 'FACT' : 'INFERENCE',
        confidenceScore: comp.sourceConfidence || (comp.evidenceIds.length > 0 ? 78 : 52),
        observedAt: comp.createdAt,
        verifiedAt: comp.lastCrawledAt || comp.updatedAt,
        sourceUrl: comp.website,
        trackFieldsForHistory: ['pricingModel', 'positioningSummary', 'tier', 'status'],
      });
      compNodeById.set(comp.id, compNode);
      this.linkEntities({
        workspaceId,
        sourceNodeId: companyNode.id,
        targetNodeId: compNode.id,
        relationType: 'COMPETES_WITH',
        supportingEvidenceIds: comp.evidenceIds,
        epistemicStatus: 'FACT',
        confidenceScore: comp.sourceConfidence || 75,
      });
    }

    const evidenceList = db.listAllEvidenceForWorkspace(workspaceId);
    const claimNodeByEvidenceId = new Map<string, IntelligenceEntityNode>();
    for (const ev of evidenceList) {
      const domain = extractDomain(ev.sourceUrl);
      const auth = classifySourceAuthority(ev.sourceUrl, ev.claimType);
      const { node: srcNode } = this.upsertNode({
        workspaceId,
        entityType: 'EVIDENCE_SOURCE',
        label: domain,
        summary: ev.sourceTitle || ev.sourceUrl,
        attributes: { url: ev.sourceUrl, sourceType: auth.sourceType, trustScore: auth.baseTrustScore },
        epistemicStatus: 'FACT',
        confidenceScore: auth.baseTrustScore,
        observedAt: ev.retrievedAt,
        sourceUrl: ev.sourceUrl,
      });

      const { node: claimNode } = this.upsertNode({
        workspaceId,
        entityType: 'CLAIM',
        label: ev.claim.slice(0, 72) + (ev.claim.length > 72 ? '...' : ''),
        summary: ev.claim,
        attributes: {
          category: ev.category,
          supportingText: ev.supportingText,
          canonicalHash: ev.canonicalHash,
          duplicateOfId: ev.duplicateOfId,
          reviewStatus: ev.reviewStatus,
        },
        epistemicStatus: ev.claimType === 'INFERRED_SYNTHESIS' ? 'INFERENCE' : 'FACT',
        confidenceScore: ev.confidence === 'HIGH' ? 88 : ev.confidence === 'MEDIUM' ? 68 : 42,
        observedAt: ev.retrievedAt,
        verifiedAt: ev.reviewedAt || ev.retrievedAt,
        sourceId: ev.sourceId,
        sourceUrl: ev.sourceUrl,
        evidenceId: ev.id,
      });
      claimNodeByEvidenceId.set(ev.id, claimNode);

      this.linkEntities({
        workspaceId,
        sourceNodeId: claimNode.id,
        targetNodeId: srcNode.id,
        relationType: 'SUPPORTED_BY',
        supportingEvidenceIds: [ev.id],
        epistemicStatus: 'FACT',
        confidenceScore: auth.baseTrustScore,
      });

      const claimLower = `${ev.claim} ${ev.sourceUrl}`.toLowerCase();
      for (const comp of competitors) {
        const compNode = compNodeById.get(comp.id);
        const compDomain = extractDomain(comp.website);
        if (
          compNode &&
          (comp.evidenceIds.includes(ev.id) ||
            claimLower.includes(comp.name.toLowerCase()) ||
            (compDomain !== 'unknown-domain' && claimLower.includes(compDomain)))
        ) {
          this.linkEntities({
            workspaceId,
            sourceNodeId: compNode.id,
            targetNodeId: claimNode.id,
            relationType: 'SUPPORTED_BY',
            supportingEvidenceIds: [ev.id],
            epistemicStatus: 'FACT',
            confidenceScore: auth.baseTrustScore,
          });
        }
      }
    }

    for (const conflict of db.listConflictsForWorkspace(workspaceId)) {
      if (conflict.conflictingValues.length >= 2) {
        const nA = claimNodeByEvidenceId.get(conflict.conflictingValues[0].evidenceId);
        const nB = claimNodeByEvidenceId.get(conflict.conflictingValues[1].evidenceId);
        if (nA && nB) {
          this.linkEntities({
            workspaceId,
            sourceNodeId: nA.id,
            targetNodeId: nB.id,
            relationType: conflict.classification === 'TEMPORAL_STATE_CHANGE' ? 'SUPERSEDES' : 'CONTRADICTS',
            metadata: { conflictId: conflict.id, classification: conflict.classification, status: conflict.status },
            epistemicStatus: 'FACT',
            confidenceScore: 85,
          });
        }
      }
    }

    for (const chg of db.listChangeRadar(workspaceId)) {
      const entityType: RIGEntityType =
        chg.changeType === 'PRICING'
          ? 'PRICING_CHANGE'
          : chg.changeType === 'FEATURE'
            ? 'PRODUCT_LAUNCH'
            : 'TECHNOLOGY_CHANGE';
      const actorName = resolveChangeActorName(chg);
      const { node: sigNode } = this.upsertNode({
        workspaceId,
        entityType,
        label: chg.changeDescription.slice(0, 72),
        summary: chg.changeDescription,
        attributes: {
          changeType: chg.changeType,
          significance: chg.significance,
          beforeSnippet: chg.beforeSnippet,
          afterSnippet: chg.afterSnippet,
          sourceUrl: chg.sourceUrl,
        },
        epistemicStatus: 'FACT',
        confidenceScore: chg.significance === 'CRITICAL' || chg.significance === 'HIGH' ? 84 : 70,
        observedAt: chg.detectedAt,
        sourceUrl: chg.sourceUrl,
      });

      const compNode = Array.from(compNodeById.values()).find(
        c => c.label.toLowerCase() === actorName.toLowerCase() || chg.sourceUrl.toLowerCase().includes(c.canonicalKey)
      );
      if (compNode) {
        this.linkEntities({
          workspaceId,
          sourceNodeId: compNode.id,
          targetNodeId: sigNode.id,
          relationType: 'EXPERIENCED_CHANGE',
          epistemicStatus: 'FACT',
          confidenceScore: 85,
        });
      }
    }

    for (const gap of db.getProductGaps(workspaceId)) {
      const { node: featNode } = this.upsertNode({
        workspaceId,
        entityType: 'FEATURE',
        label: gap.featureName,
        summary: `${gap.classification} (${gap.ourStatus}) — Priority ${gap.buildPriorityScore}`,
        attributes: { category: gap.category, ourStatus: gap.ourStatus, buildPriorityScore: gap.buildPriorityScore },
        epistemicStatus: gap.evidenceIds.length > 0 ? 'FACT' : 'INFERENCE',
        confidenceScore: Math.min(92, Math.max(45, gap.evidenceStrengthScore * 9)),
        observedAt: gap.createdAt,
      });
      this.linkEntities({
        workspaceId,
        sourceNodeId: companyNode.id,
        targetNodeId: featNode.id,
        relationType: 'HAS_FEATURE',
        metadata: { ourStatus: gap.ourStatus },
        supportingEvidenceIds: gap.evidenceIds,
        epistemicStatus: 'INFERENCE',
        confidenceScore: 72,
      });
    }

    for (const opp of db.getMarketOpportunities(workspaceId)) {
      const { node: oppNode } = this.upsertNode({
        workspaceId,
        entityType: 'OPPORTUNITY',
        label: opp.title,
        summary: opp.description,
        attributes: { category: opp.category, expectedImpact: opp.expectedImpact, targetSegment: opp.targetSegment },
        epistemicStatus: opp.evidenceIds.length > 0 ? 'INFERENCE' : 'HYPOTHESIS',
        confidenceScore: opp.confidenceScore,
        observedAt: opp.createdAt,
      });
      this.linkEntities({
        workspaceId,
        sourceNodeId: companyNode.id,
        targetNodeId: oppNode.id,
        relationType: 'DERIVES_OPPORTUNITY',
        supportingEvidenceIds: opp.evidenceIds,
        epistemicStatus: opp.evidenceIds.length > 0 ? 'INFERENCE' : 'HYPOTHESIS',
        confidenceScore: opp.confidenceScore,
      });
    }

    for (const threat of db.getMarketThreats(workspaceId)) {
      const { node: threatNode } = this.upsertNode({
        workspaceId,
        entityType: 'THREAT',
        label: threat.title,
        summary: threat.description,
        attributes: { threatLevel: threat.threatLevel },
        epistemicStatus: 'INFERENCE',
        confidenceScore: threat.threatLevel === 'CRITICAL' ? 85 : 70,
        observedAt: threat.createdAt,
      });
      const compNode = threat.competitorId ? compNodeById.get(threat.competitorId) : undefined;
      this.linkEntities({
        workspaceId,
        sourceNodeId: compNode?.id || companyNode.id,
        targetNodeId: threatNode.id,
        relationType: 'POSES_THREAT',
        epistemicStatus: 'INFERENCE',
        confidenceScore: 74,
      });
    }

    for (const dec of db.getStrategicDecisions(workspaceId)) {
      this.ingestDecisionLifecycle(workspaceId, dec, companyNode.id);
    }

    return {
      nodesCount: db.listRigNodes(workspaceId).length,
      edgesCount: db.listRigEdges(workspaceId).length,
      observationsCount: db.listTmmObservations(workspaceId).length,
    };
  },

  ingestCompetitorUpdate(
    workspaceId: string,
    competitor: WarRoomCompetitor,
    sourceUrl?: string,
    evidenceId?: string
  ): { node: IntelligenceEntityNode; newObservations: MarketObservation[] } {
    return this.upsertNode({
      workspaceId,
      entityType: 'COMPETITOR',
      label: competitor.name,
      summary: competitor.positioningSummary,
      aliases: competitor.website ? [competitor.website, extractDomain(competitor.website)] : [],
      attributes: {
        competitorId: competitor.id,
        website: competitor.website,
        tier: competitor.tier,
        status: competitor.status,
        pricingModel: competitor.pricingModel,
        positioningSummary: competitor.positioningSummary,
      },
      epistemicStatus: competitor.evidenceIds.length > 0 ? 'FACT' : 'INFERENCE',
      confidenceScore: competitor.sourceConfidence || 72,
      verifiedAt: competitor.lastCrawledAt || competitor.updatedAt,
      sourceUrl: sourceUrl || competitor.website,
      evidenceId,
      trackFieldsForHistory: ['pricingModel', 'positioningSummary', 'tier', 'status'],
    });
  },

  ingestCompetitiveChange(workspaceId: string, chg: CompetitiveChangeItem): MarketObservation {
    const entityType: RIGEntityType =
      chg.changeType === 'PRICING'
        ? 'PRICING_CHANGE'
        : chg.changeType === 'FEATURE'
          ? 'PRODUCT_LAUNCH'
          : 'TECHNOLOGY_CHANGE';
    const actorName = resolveChangeActorName(chg);
    const { node: sigNode } = this.upsertNode({
      workspaceId,
      entityType,
      label: chg.changeDescription.slice(0, 72),
      summary: chg.changeDescription,
      attributes: {
        changeType: chg.changeType,
        significance: chg.significance,
        beforeSnippet: chg.beforeSnippet,
        afterSnippet: chg.afterSnippet,
        sourceUrl: chg.sourceUrl,
      },
      epistemicStatus: 'FACT',
      confidenceScore: chg.significance === 'CRITICAL' ? 88 : chg.significance === 'HIGH' ? 80 : 68,
      observedAt: chg.detectedAt,
      sourceUrl: chg.sourceUrl,
    });

    const { node: compNode } = this.upsertNode({
      workspaceId,
      entityType: 'COMPETITOR',
      label: actorName,
      summary: `Monitored competitor ${actorName}`,
      sourceUrl: chg.sourceUrl,
      observedAt: chg.detectedAt,
    });

    this.linkEntities({
      workspaceId,
      sourceNodeId: compNode.id,
      targetNodeId: sigNode.id,
      relationType: 'EXPERIENCED_CHANGE',
      epistemicStatus: 'FACT',
      confidenceScore: 82,
      observedAt: chg.detectedAt,
    });

    return this.recordObservation({
      workspaceId,
      entityNodeId: compNode.id,
      entityLabel: compNode.label,
      entityType: 'COMPETITOR',
      fieldChanged: chg.changeType.toLowerCase(),
      previousState: chg.beforeSnippet || null,
      newState: chg.afterSnippet || chg.changeDescription,
      changeSummary: `${actorName} [${chg.changeType}]: ${chg.changeDescription}`,
      sourceUrl: chg.sourceUrl,
      observedAt: chg.detectedAt,
      confidenceScore: sigNode.confidenceScore,
      epistemicStatus: 'FACT',
    });
  },

  ingestDecisionLifecycle(workspaceId: string, dec: StrategicDecision, rootCompanyNodeId?: string): void {
    const { node: decNode } = this.upsertNode({
      workspaceId,
      entityType: 'DECISION',
      label: dec.title,
      summary: `${dec.decisionType}: ${dec.rationale}`,
      attributes: {
        decisionId: dec.id,
        decisionType: dec.decisionType,
        status: dec.status,
        targetOutcome: dec.targetOutcome,
      },
      epistemicStatus: 'FACT',
      confidenceScore: 90,
      observedAt: dec.decidedAt,
      trackFieldsForHistory: ['status'],
    });

    if (rootCompanyNodeId) {
      this.linkEntities({
        workspaceId,
        sourceNodeId: rootCompanyNodeId,
        targetNodeId: decNode.id,
        relationType: 'INFORMED_DECISION',
        epistemicStatus: 'FACT',
        confidenceScore: 85,
      });
    }

    if (dec.taskId || dec.campaignId || dec.experimentId) {
      const actionLabel = dec.campaignId
        ? `Campaign Execution (${dec.recommendationTitle || dec.title})`
        : `Execution Task (${dec.recommendationTitle || dec.title})`;
      const { node: actNode } = this.upsertNode({
        workspaceId,
        entityType: 'ACTION',
        label: actionLabel.slice(0, 72),
        summary: `Linked execution artifact (${dec.taskId || dec.campaignId || dec.experimentId})`,
        attributes: { taskId: dec.taskId, campaignId: dec.campaignId, experimentId: dec.experimentId },
        epistemicStatus: 'FACT',
        confidenceScore: 88,
        observedAt: dec.decidedAt,
      });
      this.linkEntities({
        workspaceId,
        sourceNodeId: decNode.id,
        targetNodeId: actNode.id,
        relationType: 'EXECUTED_ACTION',
        epistemicStatus: 'FACT',
        confidenceScore: 90,
      });

      if (dec.actualOutcome && dec.status !== 'PENDING_EVALUATION') {
        const { node: outNode } = this.upsertNode({
          workspaceId,
          entityType: 'OUTCOME',
          label: `Outcome [${dec.status}]: ${dec.title.slice(0, 48)}`,
          summary: dec.actualOutcome,
          attributes: { status: dec.status, learningNotes: dec.learningNotes, targetOutcome: dec.targetOutcome },
          epistemicStatus: 'FACT',
          confidenceScore: dec.status === 'SUCCESS' ? 92 : 85,
          observedAt: dec.outcomeEvaluatedAt || new Date().toISOString(),
        });
        this.linkEntities({
          workspaceId,
          sourceNodeId: actNode.id,
          targetNodeId: outNode.id,
          relationType: 'PRODUCED_OUTCOME',
          epistemicStatus: 'FACT',
          confidenceScore: 92,
        });
      }
    }
  },

  getSubgraph(workspaceId: string, centerNodeId?: string, depth = 2): {
    nodes: IntelligenceEntityNode[];
    edges: IntelligenceEdge[];
  } {
    const allNodes = db.listRigNodes(workspaceId);
    const allEdges = db.listRigEdges(workspaceId);

    if (!centerNodeId) {
      return { nodes: allNodes.slice(0, 80), edges: allEdges.slice(0, 140) };
    }

    const nodeById = new Map(allNodes.map(n => [n.id, n]));
    if (!nodeById.has(centerNodeId)) {
      return { nodes: [], edges: [] };
    }

    const visited = new Set<string>([centerNodeId]);
    let frontier = new Set<string>([centerNodeId]);

    for (let hop = 0; hop < Math.min(4, Math.max(1, depth)); hop++) {
      const next = new Set<string>();
      for (const edge of allEdges) {
        if (frontier.has(edge.sourceNodeId) && !visited.has(edge.targetNodeId)) {
          visited.add(edge.targetNodeId);
          next.add(edge.targetNodeId);
        }
        if (frontier.has(edge.targetNodeId) && !visited.has(edge.sourceNodeId)) {
          visited.add(edge.sourceNodeId);
          next.add(edge.sourceNodeId);
        }
      }
      frontier = next;
      if (frontier.size === 0) break;
    }

    return {
      nodes: Array.from(visited).map(id => nodeById.get(id)!).filter(Boolean),
      edges: allEdges.filter(e => visited.has(e.sourceNodeId) && visited.has(e.targetNodeId)),
    };
  },

  compareCompetitorHistory(
    workspaceId: string,
    competitorIdOrName: string,
    fromIso?: string,
    toIso?: string
  ): CompetitorHistoryComparison | null {
    const comp = db
      .getWarRoomCompetitors(workspaceId)
      .find(
        c =>
          c.id === competitorIdOrName ||
          c.name.toLowerCase() === competitorIdOrName.toLowerCase()
      );

    const nodes = db.listRigNodes(workspaceId, 'COMPETITOR');
    const compNode = nodes.find(
      n =>
        n.attributes?.competitorId === competitorIdOrName ||
        n.id === competitorIdOrName ||
        n.label.toLowerCase() === (comp?.name || competitorIdOrName).toLowerCase()
    );

    if (!comp && !compNode) return null;

    const allObs = compNode ? db.listTmmObservations(workspaceId, compNode.id, 100) : [];
    const chronological = [...allObs].sort(
      (a, b) => new Date(a.recordedAt).getTime() - new Date(b.recordedAt).getTime()
    );

    const filtered = chronological.filter(o => {
      if (fromIso && o.recordedAt < fromIso) return false;
      if (toIso && o.recordedAt > toIso) return false;
      return true;
    });

    const changedFields = filtered
      .filter(o => o.fieldChanged !== 'baseline_state')
      .map(o => ({
        field: o.fieldChanged,
        previousValue: o.previousState,
        currentValue: o.newState,
        observedAt: o.recordedAt,
        sourceUrl: o.sourceUrl,
        confidenceScore: o.confidenceScore,
      }));

    const targetName = comp?.name || compNode!.label;
    const recentMoves = db
      .getCompetitorMoves(workspaceId, 30)
      .filter(m => m.competitorName.toLowerCase() === targetName.toLowerCase());

    return {
      competitorId: comp?.id || compNode!.id,
      competitorName: targetName,
      entityNodeId: compNode?.id,
      fromTimestamp: fromIso || filtered[0]?.recordedAt || compNode?.firstObservedAt || new Date().toISOString(),
      toTimestamp: toIso || filtered[filtered.length - 1]?.recordedAt || compNode?.lastObservedAt || new Date().toISOString(),
      totalObservations: filtered.length,
      changedFields,
      recentMoves,
      timeline: [...filtered].reverse(),
    };
  },

  /**
   * Phase 2E: Canonical external spine resolution (LEI, CIK, Wikidata QID, UK Company No.).
   * Merges or links canonical external identifiers into a workspace-scoped RIG entity node without
   * cross-tenant mixing.
   */
  linkExternalIdentitySpine(
    workspaceId: string,
    label: string,
    spine: {
      gleifLei?: string;
      secCik?: string;
      wikidataQid?: string;
      ukCompanyNumber?: string;
      sourceUrl?: string;
      entityType?: RIGEntityType;
    }
  ): { node: IntelligenceEntityNode; matchedBySpine: boolean } {
    const nodes = db.listRigNodes(workspaceId);
    const targetCanonicalKey = normalizeCanonicalKey(spine.entityType || 'COMPETITOR', label);
    const labelLower = label.trim().toLowerCase();
    let existing = nodes.find((n) => {
      const attrs = n.attributes || {};
      return Boolean(
        (spine.gleifLei && attrs.gleifLei === spine.gleifLei) ||
          (spine.secCik && attrs.secCik === spine.secCik) ||
          (spine.wikidataQid && attrs.wikidataQid === spine.wikidataQid) ||
          (spine.ukCompanyNumber && attrs.ukCompanyNumber === spine.ukCompanyNumber) ||
          (n.entityType === (spine.entityType || 'COMPETITOR') &&
            (n.canonicalKey === targetCanonicalKey || n.label.toLowerCase() === labelLower))
      );
    });

    const aliases = [
      label,
      spine.gleifLei ? `LEI:${spine.gleifLei}` : '',
      spine.secCik ? `CIK:${spine.secCik}` : '',
      spine.wikidataQid ? `QID:${spine.wikidataQid}` : '',
      spine.ukCompanyNumber ? `UKCO:${spine.ukCompanyNumber}` : '',
    ].filter(Boolean);

    if (existing) {
      const exAttrs = existing.attributes || {};
      // Conservative anti-collision check: NEVER auto-merge if canonical external IDs contradict or domains clash
      const conflictingId =
        (spine.gleifLei && exAttrs.gleifLei && exAttrs.gleifLei !== spine.gleifLei) ||
        (spine.secCik && exAttrs.secCik && exAttrs.secCik !== spine.secCik) ||
        (spine.wikidataQid && exAttrs.wikidataQid && exAttrs.wikidataQid !== spine.wikidataQid) ||
        (spine.ukCompanyNumber && exAttrs.ukCompanyNumber && exAttrs.ukCompanyNumber !== spine.ukCompanyNumber);
      const exDomain = typeof exAttrs.website === 'string' ? extractDomain(exAttrs.website) : '';
      const inDomain = spine.sourceUrl ? extractDomain(spine.sourceUrl) : '';
      const domainClash = Boolean(
        exDomain &&
          inDomain &&
          exDomain !== inDomain &&
          !exDomain.endsWith(`.${inDomain}`) &&
          !inDomain.endsWith(`.${exDomain}`) &&
          exDomain !== 'gleif.org' &&
          inDomain !== 'gleif.org' &&
          exDomain !== 'wikidata.org' &&
          inDomain !== 'wikidata.org'
      );

      if (conflictingId || domainClash) {
        // Keep distinct entity to avoid false merge collision; require explicit user confirmation
        const disambiguatedLabel = inDomain ? `${label} (${inDomain})` : `${label} (${spine.gleifLei || spine.secCik || spine.wikidataQid})`;
        const { node } = this.upsertNode({
          workspaceId,
          entityType: spine.entityType || 'COMPETITOR',
          label: disambiguatedLabel,
          attributes: {
            ...(spine.gleifLei ? { gleifLei: spine.gleifLei } : {}),
            ...(spine.secCik ? { secCik: spine.secCik } : {}),
            ...(spine.wikidataQid ? { wikidataQid: spine.wikidataQid } : {}),
            ...(spine.ukCompanyNumber ? { ukCompanyNumber: spine.ukCompanyNumber } : {}),
            website: spine.sourceUrl,
            collisionDisambiguated: true,
          },
          aliases: [label],
          epistemicStatus: 'VERIFIED_EVIDENCE',
          confidenceScore: 84,
          sourceUrl: spine.sourceUrl,
          sourceTitle: 'Conservative Entity Disambiguation',
        });
        return { node, matchedBySpine: false };
      }

      const mergedAttrs = {
        ...exAttrs,
        ...(spine.gleifLei ? { gleifLei: spine.gleifLei } : {}),
        ...(spine.secCik ? { secCik: spine.secCik } : {}),
        ...(spine.wikidataQid ? { wikidataQid: spine.wikidataQid } : {}),
        ...(spine.ukCompanyNumber ? { ukCompanyNumber: spine.ukCompanyNumber } : {}),
      };
      const { node } = this.upsertNode({
        workspaceId,
        entityType: existing.entityType,
        label: existing.label,
        attributes: mergedAttrs,
        aliases,
        epistemicStatus: 'VERIFIED_EVIDENCE',
        confidenceScore: Math.max(existing.confidenceScore, 88),
        sourceUrl: spine.sourceUrl,
        sourceTitle: 'External Entity Spine Resolution',
        trackFieldsForHistory: ['gleifLei', 'secCik', 'wikidataQid', 'ukCompanyNumber'],
      });
      return { node, matchedBySpine: true };
    }

    const { node } = this.upsertNode({
      workspaceId,
      entityType: spine.entityType || 'COMPETITOR',
      label,
      attributes: {
        ...(spine.gleifLei ? { gleifLei: spine.gleifLei } : {}),
        ...(spine.secCik ? { secCik: spine.secCik } : {}),
        ...(spine.wikidataQid ? { wikidataQid: spine.wikidataQid } : {}),
        ...(spine.ukCompanyNumber ? { ukCompanyNumber: spine.ukCompanyNumber } : {}),
      },
      aliases,
      epistemicStatus: 'VERIFIED_EVIDENCE',
      confidenceScore: 86,
      sourceUrl: spine.sourceUrl,
      sourceTitle: 'External Entity Spine Resolution',
      trackFieldsForHistory: ['gleifLei', 'secCik', 'wikidataQid', 'ukCompanyNumber'],
    });
    return { node, matchedBySpine: false };
  },

  /**
   * User-confirmed human-in-the-loop correction for entity resolution (merge, split, alias, or fact override),
   * strictly workspace-isolated and recorded as an immutable correction audit entry.
   */
  applyWorkspaceEntityCorrection(
    workspaceId: string,
    input: {
      targetType: 'ENTITY_MERGE' | 'ENTITY_SPLIT' | 'ALIAS_ADD' | 'FACT_OVERRIDE';
      primaryNodeId: string;
      secondaryNodeId?: string;
      alias?: string;
      overrideSummary?: string;
      overrideAttributes?: Record<string, any>;
      userId?: string;
      notes?: string;
    }
  ): { updatedNode: IntelligenceEntityNode; correctionId: string } {
    const primary = db.listRigNodes(workspaceId).find((n) => n.id === input.primaryNodeId);
    if (!primary) {
      throw new Error('Target entity node not found in workspace.');
    }

    const nowIso = new Date().toISOString();
    let updatedNode: IntelligenceEntityNode = { ...primary };

    if (input.targetType === 'ALIAS_ADD' && input.alias?.trim()) {
      updatedNode.aliases = Array.from(new Set([...updatedNode.aliases, input.alias.trim()]));
      updatedNode.updatedAt = nowIso;
      db.saveRigNode(updatedNode);
    } else if (input.targetType === 'ENTITY_MERGE' && input.secondaryNodeId) {
      const secondary = db.listRigNodes(workspaceId).find((n) => n.id === input.secondaryNodeId);
      if (!secondary) throw new Error('Secondary node to merge not found in workspace.');
      updatedNode.aliases = Array.from(new Set([...updatedNode.aliases, secondary.label, ...secondary.aliases]));
      updatedNode.sourceIds = Array.from(new Set([...updatedNode.sourceIds, ...secondary.sourceIds]));
      updatedNode.evidenceIds = Array.from(new Set([...updatedNode.evidenceIds, ...secondary.evidenceIds]));
      updatedNode.attributes = { ...secondary.attributes, ...updatedNode.attributes };
      updatedNode.updatedAt = nowIso;
      db.saveRigNode(updatedNode);
      this.linkEntities({
        workspaceId,
        sourceNodeId: secondary.id,
        targetNodeId: updatedNode.id,
        relationType: 'DUPLICATE_OF',
        epistemicStatus: 'FACT',
        confidenceScore: 100,
      });
    } else if (input.targetType === 'FACT_OVERRIDE') {
      if (input.overrideSummary) updatedNode.summary = input.overrideSummary.trim();
      if (input.overrideAttributes) updatedNode.attributes = { ...updatedNode.attributes, ...input.overrideAttributes };
      updatedNode.epistemicStatus = 'FACT';
      updatedNode.updatedAt = nowIso;
      db.saveRigNode(updatedNode);
    }

    const corrId = `corr_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`;
    db.saveWorkspaceCorrection({
      id: corrId,
      workspaceId,
      targetType: input.targetType,
      targetKey: `${input.primaryNodeId}:${input.targetType}`,
      payload: {
        primaryNodeId: input.primaryNodeId,
        secondaryNodeId: input.secondaryNodeId || null,
        alias: input.alias || null,
        overrideSummary: input.overrideSummary || null,
        overrideAttributes: input.overrideAttributes || null,
      },
      createdByUserId: input.userId,
      notes: input.notes || 'User-confirmed RIG entity correction',
      createdAt: nowIso,
      updatedAt: nowIso,
    });

    this.recordObservation({
      workspaceId,
      entityNodeId: updatedNode.id,
      entityLabel: updatedNode.label,
      entityType: updatedNode.entityType,
      fieldChanged: 'user_correction',
      previousState: primary.summary,
      newState: updatedNode.summary,
      changeSummary: `User applied ${input.targetType} correction on "${updatedNode.label}".`,
      observedAt: nowIso,
      confidenceScore: 100,
      epistemicStatus: 'FACT',
    });

    return { updatedNode, correctionId: corrId };
  },
};
