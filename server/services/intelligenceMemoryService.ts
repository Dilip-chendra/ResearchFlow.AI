import { db } from '../db/store';
import { computeTokenJaccard } from './evidenceIntelligenceEngine';
import { decisionLearningService } from './decisionLearningService';
import {
  CompetitorDossier,
  CustomerIntelligenceDossier,
  MarketSizingReport,
  WorkspaceMemorySummary,
} from '../../src/types';

export interface MemoryLookupResult {
  summary: WorkspaceMemorySummary;
  reusableCompetitors: CompetitorDossier[];
  reusableCustomerDossiers: CustomerIntelligenceDossier[];
  reusableMarketReports: MarketSizingReport[];
  decisionLessons: string[];
}

export class IntelligenceMemoryService {
  /**
   * Retrieves reusable workspace intelligence while enforcing tenant isolation and
   * excluding ephemeral/non-persistent providers (such as fred_api).
   */
  public lookupReusableMemory(
    workspaceId: string,
    queryText: string,
    maxAgeHours = 24
  ): MemoryLookupResult {
    const cutoffMs = Date.now() - maxAgeHours * 3600 * 1000;
    const allCompetitors = db.listCompetitorDossiers(workspaceId);
    const allCustomer = db.listCustomerDossiers(workspaceId);
    const allMarket = db.listMarketSizingReports(workspaceId);
    const allEvidence = db.listAllEvidenceForWorkspace(workspaceId);
    const rigNodes = db.listRigNodes(workspaceId);
    const tasks = db.listTasks(workspaceId);
    const changes = db.listChangeRadar(workspaceId);
    const decisionSummary = decisionLearningService.getWorkspaceDecisionSummary(workspaceId, queryText);

    const reusableMatches: WorkspaceMemorySummary['reusableMatches'] = [];
    const reusableCompetitors: CompetitorDossier[] = [];
    const reusableCustomerDossiers: CustomerIntelligenceDossier[] = [];
    const reusableMarketReports: MarketSizingReport[] = [];

    const qLower = queryText.toLowerCase();

    for (const comp of allCompetitors) {
      const updatedMs = new Date(comp.updatedAt).getTime();
      const sim = Math.max(
        computeTokenJaccard(queryText, `${comp.competitorName} ${comp.domain} ${comp.features.join(' ')}`),
        qLower.includes(comp.competitorName.toLowerCase()) || qLower.includes(comp.domain.toLowerCase()) ? 0.75 : 0
      );
      if (updatedMs >= cutoffMs && sim >= 0.15) {
        reusableCompetitors.push(comp);
        reusableMatches.push({
          kind: 'competitor_dossier',
          id: comp.id,
          title: `${comp.competitorName} (${comp.domain})`,
          updatedAt: comp.updatedAt,
          similarity: Math.round(sim * 100) / 100,
        });
      }
    }

    for (const cust of allCustomer) {
      const updatedMs = new Date(cust.updatedAt).getTime();
      const sim = computeTokenJaccard(queryText, `${cust.topic} ${cust.clusters.map((c) => c.theme).join(' ')}`);
      if (updatedMs >= cutoffMs && sim >= 0.18) {
        reusableCustomerDossiers.push(cust);
        reusableMatches.push({
          kind: 'customer_dossier',
          id: cust.id,
          title: cust.topic,
          updatedAt: cust.updatedAt,
          similarity: Math.round(sim * 100) / 100,
        });
      }
    }

    for (const mkt of allMarket) {
      const updatedMs = new Date(mkt.updatedAt).getTime();
      const sim = computeTokenJaccard(queryText, `${mkt.marketName} ${mkt.regionCodes.join(' ')}`);
      if (updatedMs >= cutoffMs && sim >= 0.18) {
        // Strictly strip any fred_api benchmark if ever present before memory reuse
        const safeBenchmarks = mkt.macroBenchmarks.filter(
          (b) => b.providerId !== 'fred_api' && b.aiUsagePolicy !== 'PROHIBITED_DETERMINISTIC_ONLY'
        );
        reusableMarketReports.push({ ...mkt, macroBenchmarks: safeBenchmarks });
        reusableMatches.push({
          kind: 'market_sizing',
          id: mkt.id,
          title: mkt.marketName,
          updatedAt: mkt.updatedAt,
          similarity: Math.round(sim * 100) / 100,
        });
      }
    }

    return {
      summary: {
        workspaceId,
        competitorDossiersCount: allCompetitors.length,
        customerDossiersCount: allCustomer.length,
        marketReportsCount: allMarket.length,
        evidenceCount: allEvidence.length,
        rigNodesCount: rigNodes.length,
        decisionOutcomesCount: decisionSummary.evaluatedDecisions,
        activeTasksCount: tasks.filter((t) => t.status !== 'COMPLETED').length,
        changeAlertsCount: changes.length,
        reusableMatches: reusableMatches.sort((a, b) => b.similarity - a.similarity).slice(0, 10),
      },
      reusableCompetitors,
      reusableCustomerDossiers,
      reusableMarketReports,
      decisionLessons: decisionSummary.activeFeedbackPrompts.slice(0, 4),
    };
  }
}

export const intelligenceMemoryService = new IntelligenceMemoryService();
