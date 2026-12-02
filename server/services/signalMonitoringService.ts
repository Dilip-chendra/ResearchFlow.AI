import crypto from 'crypto';
import { db } from '../db/store';
import {
  CompetitiveChangeItem,
  ResearchSchedule,
  ResearchJob,
  Evidence,
  ChangeSignificance,
  ConfidenceLevel,
  ResearchCategory,
  NotificationItem,
  RankedSignalItem,
} from '../types';
import { researchService } from './researchService';
import { intelligenceGraphService } from './intelligenceGraphService';
import {
  classifySourceAuthority,
  computeFreshnessScore,
  computeTokenJaccard,
  extractDomain,
} from './evidenceIntelligenceEngine';
import { logger } from '../utils/logger';

export interface SignalDetectionInput {
  workspaceId: string;
  sourceUrl: string;
  sourceTitle: string;
  category: ResearchCategory;
  previousSnippet?: string;
  currentSnippet: string;
}

export interface SignalEvaluationResult {
  hasMeaningfulChange: boolean;
  changeItem?: CompetitiveChangeItem;
  reason?: string;
}

export class SignalMonitoringService {
  /**
   * Evaluates text delta between two crawls or research runs for a target source.
   * Differentiates true strategic shifts from cosmetic whitespace/boilerplate noise.
   */
  public evaluateChange(input: SignalDetectionInput): SignalEvaluationResult {
    const { workspaceId, sourceUrl, sourceTitle, category, previousSnippet, currentSnippet } = input;

    if (!previousSnippet || previousSnippet.trim() === currentSnippet.trim()) {
      return { hasMeaningfulChange: false, reason: 'Zero delta observed' };
    }

    const prevClean = this.normalizeContent(previousSnippet);
    const currClean = this.normalizeContent(currentSnippet);

    if (prevClean === currClean) {
      return { hasMeaningfulChange: false, reason: 'Cosmetic or formatting noise only' };
    }

    // Identify change type and significance
    const { changeType, significance, description, suggestedAction } = this.classifyChange(
      prevClean,
      currClean,
      category
    );

    if (significance === 'NOISE') {
      return { hasMeaningfulChange: false, reason: 'Change evaluated as low-impact noise' };
    }

    const changeItem: CompetitiveChangeItem = {
      id: `chg_${Date.now()}_${crypto.randomBytes(4).toString('hex')}`,
      workspaceId,
      sourceUrl,
      sourceTitle,
      category,
      changeType,
      beforeSnippet: previousSnippet.slice(0, 300),
      afterSnippet: currentSnippet.slice(0, 300),
      changeDescription: description,
      significance,
      confidence: 'HIGH' as ConfidenceLevel,
      detectedAt: new Date().toISOString(),
      suggestedAction,
      isActioned: false,
    };

    db.saveChangeItem(changeItem);
    try {
      intelligenceGraphService.ingestCompetitiveChange(workspaceId, changeItem);
    } catch (err: any) {
      logger.warn('[SIE] RIG ingestion hook failed:', err?.message || err);
    }

    // Create system notification for high/critical significance
    if (significance === 'HIGH' || significance === 'CRITICAL') {
      db.createNotification({
        workspaceId,
        title: `🚨 ${significance} Competitor Move Detected: ${sourceTitle}`,
        message: description,
        type: 'CONFLICT_DETECTED',
        isRead: false,
        linkUrl: `/war-room`,
        metadata: { changeId: changeItem.id, sourceUrl, changeType },
      });
    }

    db.recordAudit({
      workspaceId,
      eventType: 'competitor_change_detected',
      summary: `Detected ${significance} ${changeType} change on ${sourceTitle}`,
      details: { changeId: changeItem.id, sourceUrl, changeType, significance },
    });

    return {
      hasMeaningfulChange: true,
      changeItem,
    };
  }

  /**
   * Executes an automated continuous monitoring scan for a registered schedule.
   */
  public async executeScheduledScan(scheduleId: string, workspaceId: string): Promise<{
    job: ResearchJob;
    changesDetected: CompetitiveChangeItem[];
  }> {
    const schedule = db.getSchedule(scheduleId, workspaceId);
    if (!schedule) throw new Error(`Schedule ${scheduleId} not found in workspace.`);

    logger.info(`[SIGNAL_MONITOR] Executing scheduled continuous intelligence scan: ${schedule.name}`);

    // Capture previous evidence snapshots
    const previousEvidenceList = db.listAllEvidenceForWorkspace(workspaceId);
    const previousEvidenceByUrl = new Map<string, Evidence>();
    for (const ev of previousEvidenceList) {
      if (!previousEvidenceByUrl.has(ev.sourceUrl)) {
        previousEvidenceByUrl.set(ev.sourceUrl, ev);
      }
    }

    // Run active research job
    const job = researchService.createJob(
      {
        businessName: schedule.businessName,
        businessDescription: schedule.businessDescription,
        campaignObjective: schedule.campaignObjective,
        targetAudience: schedule.targetAudience,
        competitorUrls: schedule.sourceUrls,
      },
      workspaceId
    );

    const completedJob = await researchService.runJob(job.id, workspaceId);

    // Update schedule lastRunAt and nextRunAt
    const nextRun = this.computeNextRunDate(schedule.frequency);
    db.saveSchedule({
      ...schedule,
      lastRunAt: new Date().toISOString(),
      nextRunAt: nextRun.toISOString(),
      lastJobId: completedJob.id,
      updatedAt: new Date().toISOString(),
    });

    // Extract new evidence and detect deltas
    const newEvidenceList = db.listEvidence(completedJob.id);
    const changesDetected: CompetitiveChangeItem[] = [];

    for (const newEv of newEvidenceList) {
      const prevEv = previousEvidenceByUrl.get(newEv.sourceUrl);
      if (prevEv && prevEv.supportingText) {
        const evalResult = this.evaluateChange({
          workspaceId,
          sourceUrl: newEv.sourceUrl,
          sourceTitle: newEv.sourceTitle || newEv.sourceUrl,
          category: newEv.category,
          previousSnippet: prevEv.supportingText,
          currentSnippet: newEv.supportingText,
        });

        if (evalResult.hasMeaningfulChange && evalResult.changeItem) {
          changesDetected.push(evalResult.changeItem);
        }
      }
    }

    logger.info(
      `[SIGNAL_MONITOR] Completed scheduled scan ${schedule.name}: ${changesDetected.length} meaningful shift(s) identified.`
    );

    return { job: completedJob, changesDetected };
  }

  /**
   * Normalizes content removing non-substantive boilerplate noise (copyright years, cookie banners, updated dates).
   */
  private normalizeContent(text: string): string {
    return text
      .toLowerCase()
      .replace(/(©|copyright)\s*\d{4}[^.\n]*/gi, '')
      .replace(/all rights reserved/gi, '')
      .replace(/last updated:\s*[a-z0-9,\s]+/gi, '')
      .replace(/cookie\s*(preferences|policy|consent|settings)[^.\n]*/gi, '')
      .replace(/\s+/g, ' ')
      .trim();
  }

  /**
   * Ranks monitored competitive changes in a workspace by Novelty, Source Quality,
   * Evidence Strength, Recency, and Objective Relevance while flagging low-signal noise.
   */
  public rankWorkspaceSignals(workspaceId: string, nowMs = Date.now()): RankedSignalItem[] {
    const items = db.listChangeRadar(workspaceId);
    const marketModel = db.getMarketModel(workspaceId);
    const gaps = db.getProductGaps(workspaceId);
    const objectiveContext = [
      marketModel?.marketCategory || '',
      marketModel?.strategicGoal || '',
      marketModel?.targetCustomers || '',
      ...gaps.map(g => g.featureName),
    ]
      .join(' ')
      .trim();

    const seenByDomainType = new Map<string, number>();

    return items
      .map(item => {
        const compLabel = item.sourceTitle.split(/[:|-]/)[0]?.trim() || extractDomain(item.sourceUrl);
        const key = `${compLabel.toLowerCase()}::${item.changeType}`;
        const repeatCount = seenByDomainType.get(key) || 0;
        seenByDomainType.set(key, repeatCount + 1);

        const auth = classifySourceAuthority(item.sourceUrl);
        const fresh = computeFreshnessScore(item.detectedAt, 'pricing', nowMs);

        const snippetText = `${item.afterSnippet || ''}`;
        const hasConcreteChange =
          /\$\d+|%|\b(pricing|enterprise|soc-2|free tier|ai|copilot|launch|deprecated|pro plan|trial)\b/i.test(snippetText) &&
          this.normalizeContent(item.beforeSnippet || '') !== this.normalizeContent(item.afterSnippet || '');

        const noveltyScore = Math.max(20, Math.min(100, hasConcreteChange ? 90 - repeatCount * 18 : 35 - repeatCount * 15));
        const sourceQualityScore = auth.baseTrustScore;
        const evidenceStrengthScore = item.afterSnippet && item.afterSnippet.length > 35 ? (hasConcreteChange ? 88 : 52) : 35;
        const recencyScore = fresh.freshnessScore;

        const sim = objectiveContext ? computeTokenJaccard(objectiveContext, `${item.sourceTitle} ${item.changeDescription}`) : 0.25;
        const typeBoost = item.changeType === 'PRICING' ? 35 : item.changeType === 'FEATURE' ? 25 : 10;
        const objectiveRelevanceScore = Math.min(100, Math.round(40 + sim * 80 + typeBoost * 0.5));

        const compositeRankScore = Math.round(
          noveltyScore * 0.25 +
            sourceQualityScore * 0.2 +
            evidenceStrengthScore * 0.2 +
            recencyScore * 0.15 +
            objectiveRelevanceScore * 0.2
        );

        const isNoiseFiltered =
          (!hasConcreteChange && (item.significance === 'LOW' || item.significance === 'NOISE')) ||
          item.significance === 'NOISE';

        return {
          id: item.id,
          title: item.changeDescription,
          competitorName: compLabel,
          changeType: item.changeType,
          significance: item.significance,
          noveltyScore,
          sourceQualityScore,
          evidenceStrengthScore,
          recencyScore,
          objectiveRelevanceScore,
          compositeRankScore,
          isNoiseFiltered,
          detectedAt: item.detectedAt,
          sourceUrl: item.sourceUrl,
        } satisfies RankedSignalItem;
      })
      .sort((a, b) => {
        if (a.isNoiseFiltered !== b.isNoiseFiltered) return a.isNoiseFiltered ? 1 : -1;
        return b.compositeRankScore - a.compositeRankScore;
      });
  }

  /**
   * Classifies the semantic nature and urgency of a detected change.
   */
  private classifyChange(
    prev: string,
    curr: string,
    category: ResearchCategory
  ): {
    changeType: 'PRICING' | 'FEATURE' | 'POSITIONING' | 'CTA' | 'MESSAGING' | 'CONTENT';
    significance: ChangeSignificance;
    description: string;
    suggestedAction: string;
  } {
    // 1. Pricing Changes
    const priceRegex = /(\$\d+(\.\d{2})?|\b\d+\s*(usd|inr|eur|gbp|mo|month|yr|year)\b|free trial|freemium)/i;
    if (priceRegex.test(prev) || priceRegex.test(curr) || category === 'MARKET_OFFERING') {
      const prevPrice = prev.match(/\$\d+(\.\d+)?/)?.[0];
      const currPrice = curr.match(/\$\d+(\.\d+)?/)?.[0];

      if (prevPrice && currPrice && prevPrice !== currPrice) {
        return {
          changeType: 'PRICING',
          significance: 'CRITICAL',
          description: `Direct pricing revision: shifted from ${prevPrice} to ${currPrice}.`,
          suggestedAction: 'Update comparative pricing matrix in Market War Room and review positioning.',
        };
      }
      if (/free trial|14-day|30-day/i.test(curr) && !/free trial|14-day|30-day/i.test(prev)) {
        return {
          changeType: 'PRICING',
          significance: 'HIGH',
          description: 'Introduced self-serve free trial or modified onboarding gating.',
          suggestedAction: 'Deploy high-intent search ad highlighting instant time-to-value.',
        };
      }
    }

    // 2. Enterprise / Positioning Shifts
    if (/(enterprise|soc-2|hipaa|gdpr|security|sso|saml)/i.test(curr) && !/(enterprise|soc-2|hipaa|gdpr|security|sso|saml)/i.test(prev)) {
      return {
        changeType: 'POSITIONING',
        significance: 'HIGH',
        description: 'Upmarket expansion detected: Added enterprise compliance / security certifications.',
        suggestedAction: 'Strengthen security differentiators in sales battlecards.',
      };
    }

    // 3. New Capability / Feature Announcement
    if (/(ai|copilot|autonomous|agent|workflow|integration|api|v2|beta)/i.test(curr)) {
      return {
        changeType: 'FEATURE',
        significance: 'MEDIUM',
        description: 'Product feature or technological capability update observed on primary landing page.',
        suggestedAction: 'Audit feature gap analysis in War Room and assess competitive parity.',
      };
    }

    return {
      changeType: 'MESSAGING',
      significance: 'LOW',
      description: 'Copy and value proposition messaging update.',
      suggestedAction: 'Monitor customer sentiment to determine whether positioning resonates.',
    };
  }

  private computeNextRunDate(freq: string): Date {
    const d = new Date();
    switch (freq) {
      case 'DAILY':
        d.setDate(d.getDate() + 1);
        break;
      case 'WEEKLY':
        d.setDate(d.getDate() + 7);
        break;
      case 'BIWEEKLY':
        d.setDate(d.getDate() + 14);
        break;
      case 'MONTHLY':
      default:
        d.setDate(d.getDate() + 30);
        break;
    }
    return d;
  }
}

export const signalMonitoringService = new SignalMonitoringService();
