import crypto from 'crypto';
import { db } from '../db/store';
import { dataGovernanceService } from './dataGovernanceService';
import { computeDeterministicCagrPct, computeDeterministicYoyPct, roundMoney } from './marketSizingService';
import {
  CompetitorDossier,
  CompetitorEvolutionEvent,
  CompetitorEvolutionSummary,
  CustomerIntelligenceDossier,
  MarketEvolutionAnalysis,
  MarketTimeSeriesPoint,
  PainCategoryTrendItem,
  PredictiveEarlyWarningSignal,
  TemporalObservationRecord,
} from '../../src/types';

export function normalizePainCategoryKey(theme: string): string {
  const lower = (theme || '').toLowerCase();
  if (/pric|seat|bill/.test(lower)) return 'pricing_billing';
  if (/perf|reliab|latenc/.test(lower)) return 'reliability_latency';
  if (/integrat|api|migrat/.test(lower)) return 'integration_migration';
  if (/onboard|ux|learn|complex/.test(lower)) return 'onboarding_ux';
  if (/secur|govern|privac/.test(lower)) return 'security_governance';
  return 'general_demand';
}

export const temporalAnalyticsService = {
  /**
   * Computes concrete structured differences between two observed snapshots of a competitor
   * and records compact normalized temporal observations (excluding copyrighted bulk HTML).
   */
  async recordCompetitorEvolutionDiff(
    workspaceId: string,
    previous: CompetitorDossier | undefined,
    current: CompetitorDossier
  ): Promise<CompetitorEvolutionEvent[]> {
    const canonicalEntityId = `comp:${current.domain.toLowerCase()}`;
    const events: CompetitorEvolutionEvent[] = [];
    const nowIso = current.updatedAt || new Date().toISOString();

    // Always record current compact baseline state observation (deduped via content_sha256)
    await dataGovernanceService.recordTemporalObservation({
      workspaceId,
      entityNodeId: current.id,
      entityType: 'COMPETITOR',
      canonicalEntityId,
      observationType: 'pricing_schedule',
      normalizedValue: {
        pricingModel: current.pricingModel,
        hasFreeTier: current.hasFreeTier,
        startingMonthlyUsd: current.startingMonthlyUsd ?? null,
        tiers: current.pricingTiers.map((t) => ({
          tierName: t.tierName,
          numericAmount: t.numericAmount ?? null,
          normalizedMonthlyUsd: t.normalizedMonthlyUsd ?? null,
          billingCycle: t.billingCycle,
          contactSales: t.contactSales,
        })),
      },
      summaryText: `${current.competitorName}: ${current.pricingModel}, tiers=${current.pricingTiers.length}, entry=${current.startingMonthlyUsd !== undefined ? `$${current.startingMonthlyUsd}/mo` : 'undisclosed'}`,
      sourceProviderId: 'competitor_extractor',
      sourceUrl: current.canonicalUrl,
      observedAt: nowIso,
      currency: 'USD',
      confidenceBasis: 'DIRECT_PRIMARY_EXCERPT',
      extractionMethod: 'CHEERIO_HTML_STRUCTURED_EXTRACT',
      epistemicLabel: 'OBSERVED_FACT',
      licenseTag: 'Public Website Crawl (robots-compliant)',
    });

    await dataGovernanceService.recordTemporalObservation({
      workspaceId,
      entityNodeId: current.id,
      entityType: 'COMPETITOR',
      canonicalEntityId,
      observationType: 'capability_and_positioning',
      normalizedValue: {
        features: current.features.slice(0, 20),
        positioningHeadlines: current.positioningHeadlines.slice(0, 6),
        targetSegments: current.targetSegments.slice(0, 8),
      },
      summaryText: `${current.competitorName}: ${current.features.length} features, headline="${current.positioningHeadlines[0] || 'n/a'}"`,
      sourceProviderId: 'competitor_extractor',
      sourceUrl: current.canonicalUrl,
      observedAt: nowIso,
      confidenceBasis: 'DIRECT_PRIMARY_EXCERPT',
      extractionMethod: 'CHEERIO_HTML_STRUCTURED_EXTRACT',
      epistemicLabel: 'OBSERVED_FACT',
      licenseTag: 'Public Website Crawl (robots-compliant)',
    });

    if (!previous) {
      return events;
    }

    const pushEvent = async (ev: Omit<CompetitorEvolutionEvent, 'id' | 'epistemicLabel'>) => {
      const id = `cev_${crypto.createHash('sha1').update(`${workspaceId}:${ev.competitorId}:${ev.moveKind}:${ev.observedFact}`).digest('hex').slice(0, 12)}`;
      const fullEv: CompetitorEvolutionEvent = { ...ev, id, epistemicLabel: 'ANALYTICAL_INFERENCE' };
      events.push(fullEv);
      await dataGovernanceService.recordTemporalObservation({
        workspaceId,
        entityNodeId: current.id,
        entityType: 'PRICING_CHANGE',
        canonicalEntityId,
        observationType: 'competitor_evolution_move',
        normalizedValue: {
          moveKind: ev.moveKind,
          observedFact: ev.observedFact,
          analyticalInterpretation: ev.analyticalInterpretation,
          alternativeExplanations: ev.alternativeExplanations,
        },
        summaryText: `[${ev.moveKind}] ${ev.observedFact}`,
        sourceProviderId: 'competitor_evolution_diff',
        sourceUrl: ev.sourceUrl,
        observedAt: ev.observedAt,
        confidenceBasis: 'DIRECT_PRIMARY_EXCERPT',
        extractionMethod: 'SNAPSHOT_DIFF_DETERMINISTIC',
        epistemicLabel: 'ANALYTICAL_INFERENCE',
        licenseTag: 'Workspace Derived Analytics',
      });
    };

    // 1. Freemium shift
    if (previous.hasFreeTier && !current.hasFreeTier && current.pricingAvailable) {
      await pushEvent({
        competitorId: current.id,
        competitorName: current.competitorName,
        moveKind: 'FREEMIUM_REMOVED',
        observedAt: nowIso,
        sourceUrl: current.canonicalUrl,
        observedFact: `${current.competitorName} advertised a free tier on ${previous.updatedAt.slice(0, 10)}, which was absent in the ${nowIso.slice(0, 10)} snapshot.`,
        analyticalInterpretation: 'Possible transition away from zero-cost self-serve acquisition toward paid qualification.',
        uncertaintyStatement: 'HTML extraction might omit free tiers behind interactive pricing toggles or regional geo-routing.',
        alternativeExplanations: [
          'Free plan relocated to separate signup/docs URL not included in pricing scan.',
          'Temporary pricing page A/B experiment.',
        ],
      });
    } else if (!previous.hasFreeTier && current.hasFreeTier) {
      await pushEvent({
        competitorId: current.id,
        competitorName: current.competitorName,
        moveKind: 'FREEMIUM_ADDED',
        observedAt: nowIso,
        sourceUrl: current.canonicalUrl,
        observedFact: `${current.competitorName} added a public $0/free tier in the ${nowIso.slice(0, 10)} snapshot.`,
        analyticalInterpretation: 'Likely bottom-up PLG push to increase top-of-funnel developer or SMB adoption.',
        uncertaintyStatement: 'Feature usage caps inside the new free tier require deeper docs inspection.',
        alternativeExplanations: ['Rebranding an existing trial banner as "Free Tier".'],
      });
    }

    // 2. Starting price increase / decrease & enterprise gating
    if (
      typeof previous.startingMonthlyUsd === 'number' &&
      typeof current.startingMonthlyUsd === 'number' &&
      previous.startingMonthlyUsd > 0 &&
      Math.abs(current.startingMonthlyUsd - previous.startingMonthlyUsd) >= 1
    ) {
      const pct = Math.round(
        ((current.startingMonthlyUsd - previous.startingMonthlyUsd) / previous.startingMonthlyUsd) * 100
      );
      await pushEvent({
        competitorId: current.id,
        competitorName: current.competitorName,
        moveKind: pct > 0 ? 'PRICE_INCREASE' : 'PRICE_DECREASE',
        observedAt: nowIso,
        sourceUrl: current.canonicalUrl,
        observedFact: `Entry monthly USD price moved from $${previous.startingMonthlyUsd}/mo to $${current.startingMonthlyUsd}/mo (${pct > 0 ? '+' : ''}${pct}%).`,
        analyticalInterpretation:
          pct > 0
            ? 'Upward price movement creates an immediate transparent-pricing switcher wedge for cost-sensitive mid-market buyers.'
            : 'Price compression signals intensified competitive discounting in core entry plans.',
        uncertaintyStatement: 'Billing-unit normalization assumes monthly seat parity between both snapshots.',
        alternativeExplanations: [
          'Switch between monthly default toggle and annual amortized display on the pricing page.',
          'Bundling new add-on credits into the entry plan.',
        ],
      });
    }

    const prevContactCount = previous.pricingTiers.filter((t) => t.contactSales).length;
    const currContactCount = current.pricingTiers.filter((t) => t.contactSales).length;
    if (currContactCount > prevContactCount) {
      await pushEvent({
        competitorId: current.id,
        competitorName: current.competitorName,
        moveKind: 'ENTERPRISE_GATED',
        observedAt: nowIso,
        sourceUrl: current.canonicalUrl,
        observedFact: `Contact-Sales gated tier count rose from ${prevContactCount} to ${currContactCount}.`,
        analyticalInterpretation: 'Competitor may be moving upmarket to qualify larger annual contracts via sales discovery.',
        uncertaintyStatement: 'Public tier limits may still be negotiated downward during procurement.',
        alternativeExplanations: ['Replaced public enterprise list price with custom quote CTA for margin flexibility.'],
      });
    }

    // 3. Added / removed tiers
    const prevNames = new Set(previous.pricingTiers.map((t) => t.tierName.toLowerCase()));
    const currNames = new Set(current.pricingTiers.map((t) => t.tierName.toLowerCase()));
    const addedTiers = current.pricingTiers.filter((t) => !prevNames.has(t.tierName.toLowerCase()));
    const removedTiers = previous.pricingTiers.filter((t) => !currNames.has(t.tierName.toLowerCase()));
    if (addedTiers.length > 0) {
      await pushEvent({
        competitorId: current.id,
        competitorName: current.competitorName,
        moveKind: 'TIER_ADDED',
        observedAt: nowIso,
        sourceUrl: current.canonicalUrl,
        observedFact: `Added tier label(s): ${addedTiers.map((t) => t.tierName).join(', ')}.`,
        analyticalInterpretation: 'Packaging segmentation adjustment targeting an unmet buyer tier.',
        uncertaintyStatement: 'Could reflect tier renaming rather than net-new packaging.',
        alternativeExplanations: removedTiers.length > 0 ? ['Renamed legacy tier structure without net scope change.'] : ['Introduced mid-tier expansion bridge.'],
      });
    }
    if (removedTiers.length > 0 && addedTiers.length === 0) {
      await pushEvent({
        competitorId: current.id,
        competitorName: current.competitorName,
        moveKind: 'TIER_REMOVED',
        observedAt: nowIso,
        sourceUrl: current.canonicalUrl,
        observedFact: `Tier label(s) removed since previous crawl: ${removedTiers.map((t) => t.tierName).join(', ')}.`,
        analyticalInterpretation: 'Simplification of pricing page or sunsetting of legacy plan.',
        uncertaintyStatement: 'Removed tiers often remain grandfathered for existing customers.',
        alternativeExplanations: ['Consolidated SKU matrix cleanly.'],
      });
    }

    // 4. Feature expansion & positioning shift
    const prevFeatSet = new Set(previous.features.map((f) => f.toLowerCase()));
    const newFeatures = current.features.filter((f) => !prevFeatSet.has(f.toLowerCase()));
    if (newFeatures.length >= 1) {
      await pushEvent({
        competitorId: current.id,
        competitorName: current.competitorName,
        moveKind: 'FEATURE_EXPANSION',
        observedAt: nowIso,
        sourceUrl: current.canonicalUrl,
        observedFact: `${newFeatures.length} newly advertised capability phrase(s): ${newFeatures.slice(0, 4).join('; ')}.`,
        analyticalInterpretation: 'Product surface expansion detected across tracked vendor pages.',
        uncertaintyStatement: 'Homepage copy additions may highlight existing capabilities rather than net-new releases.',
        alternativeExplanations: ['Copy refresh promoting pre-existing features.'],
      });
    }

    const prevHero = (previous.positioningHeadlines[0] || '').trim();
    const currHero = (current.positioningHeadlines[0] || '').trim();
    if (prevHero && currHero && prevHero.toLowerCase() !== currHero.toLowerCase()) {
      await pushEvent({
        competitorId: current.id,
        competitorName: current.competitorName,
        moveKind: 'POSITIONING_SHIFT',
        observedAt: nowIso,
        sourceUrl: current.canonicalUrl,
        observedFact: `Primary positioning headline changed from "${prevHero.slice(0, 90)}" to "${currHero.slice(0, 90)}".`,
        analyticalInterpretation: 'Messaging pivot toward new ICP value proposition or category framing.',
        uncertaintyStatement: 'Campaign A/B tests occasionally swap hero H1 copy temporarily.',
        alternativeExplanations: ['Seasonal launch campaign headline test.'],
      });
    }

    return events;
  },

  getCompetitorEvolutionSummary(workspaceId: string, competitorId?: string): CompetitorEvolutionSummary[] {
    const dossiers = db
      .listCompetitorDossiers(workspaceId)
      .filter((d) => !competitorId || d.id === competitorId);
    const obsList = db.listTemporalObservations(workspaceId, {
      observationType: 'competitor_evolution_move',
      limit: 300,
    });

    return dossiers.map((d) => {
      const canonicalEntityId = `comp:${d.domain.toLowerCase()}`;
      const matchedObs = obsList.filter((o) => o.canonicalEntityId === canonicalEntityId);
      const events: CompetitorEvolutionEvent[] = matchedObs.map((o) => ({
        id: o.id,
        competitorId: d.id,
        competitorName: d.competitorName,
        moveKind: o.normalizedValue.moveKind || 'POSITIONING_SHIFT',
        observedAt: o.observedAt,
        effectiveDate: o.effectiveDate,
        sourceUrl: o.sourceUrl || d.canonicalUrl,
        observedFact: o.normalizedValue.observedFact || o.summaryText,
        analyticalInterpretation: o.normalizedValue.analyticalInterpretation || 'Observed pricing or positioning delta.',
        uncertaintyStatement: 'Subject to HTML structure parity and public pricing visibility.',
        alternativeExplanations: Array.isArray(o.normalizedValue.alternativeExplanations)
          ? o.normalizedValue.alternativeExplanations
          : [],
        epistemicLabel: o.epistemicLabel,
      }));

      const missingDataCaveats: string[] = [];
      if (d.historicalSnapshots.length < 2 && events.length === 0) {
        missingDataCaveats.push(
          `Only ${d.historicalSnapshots.length} baseline snapshot exists for ${d.domain}; run an additional scan later or enable Wayback CDX snapshots to build historical trend lines (zero fabricated history).`
        );
      }

      const times = [
        ...d.historicalSnapshots.map((s) => s.capturedAt),
        ...events.map((e) => e.observedAt),
      ].sort();

      return {
        competitorId: d.id,
        competitorName: d.competitorName,
        domain: d.domain,
        snapshotsCount: d.historicalSnapshots.length,
        earliestObservedAt: times[0],
        latestObservedAt: times[times.length - 1],
        events,
        missingDataCaveats,
      };
    });
  },

  /**
   * Records anonymized pain-cluster observations into temporal storage so longitudinal trends compound cleanly.
   */
  async recordCustomerDemandObservations(
    workspaceId: string,
    dossier: CustomerIntelligenceDossier
  ): Promise<void> {
    for (const cluster of dossier.clusters) {
      const categoryKey = normalizePainCategoryKey(cluster.theme);
      await dataGovernanceService.recordTemporalObservation({
        workspaceId,
        entityNodeId: cluster.id,
        entityType: 'PAIN_PROBLEM',
        canonicalEntityId: `pain:${categoryKey}`,
        observationType: 'customer_pain_cluster',
        normalizedValue: {
          categoryKey,
          theme: cluster.theme,
          topic: dossier.topic,
          mentionCount: cluster.mentionCount,
          severity: cluster.severity,
          providers: cluster.providers,
          representativeClaim: cluster.representativeClaims[0]?.text || '',
        },
        summaryText: `${cluster.theme}: ${cluster.mentionCount} anonymized mentions (${cluster.severity}) across ${cluster.providers.join(', ')}`,
        sourceProviderId: cluster.providers[0] || 'stackexchange_api',
        sourceUrl: cluster.representativeClaims[0]?.sourceUrl,
        observedAt: dossier.updatedAt,
        confidenceBasis: 'COMMUNITY_SIGNAL',
        extractionMethod: 'DETERMINISTIC_KEYWORD_CLUSTERING',
        epistemicLabel: 'OBSERVED_FACT',
        licenseTag: 'Anonymized Community Signal / CC BY-SA 4.0',
      });
    }
  },

  /**
   * Computes time-windowed longitudinal frequency shifts across normalized anonymized customer pain categories.
   */
  getCustomerPainEvolution(workspaceId: string, windowDays = 14): PainCategoryTrendItem[] {
    const obs = db.listTemporalObservations(workspaceId, {
      observationType: 'customer_pain_cluster',
      limit: 400,
    });
    if (obs.length === 0) return [];

    const nowMs = Date.now();
    const recentCutoff = nowMs - windowDays * 86400 * 1000;
    const priorCutoff = nowMs - windowDays * 2 * 86400 * 1000;

    const groups = new Map<string, TemporalObservationRecord[]>();
    for (const item of obs) {
      const key = String(item.normalizedValue.categoryKey || 'general_demand');
      const arr = groups.get(key) || [];
      arr.push(item);
      groups.set(key, arr);
    }

    const trends: PainCategoryTrendItem[] = [];
    for (const [categoryKey, list] of groups.entries()) {
      const sorted = [...list].sort((a, b) => new Date(b.observedAt).getTime() - new Date(a.observedAt).getTime());
      let recentCount = 0;
      let priorCount = 0;
      const providers = new Set<string>();
      for (const rec of sorted) {
        const ms = new Date(rec.observedAt).getTime();
        const count = Number(rec.normalizedValue.mentionCount || 1);
        for (const p of Array.isArray(rec.normalizedValue.providers) ? rec.normalizedValue.providers : [rec.sourceProviderId]) {
          providers.add(String(p));
        }
        if (ms >= recentCutoff) recentCount += count;
        else if (ms >= priorCutoff) priorCount += count;
      }

      // If all observations landed in recent window (common in rapid consecutive runs), compare latest vs earlier snapshots
      let direction: PainCategoryTrendItem['direction'] = 'INSUFFICIENT_HISTORY';
      let trendDeltaPct = 0;
      if (priorCount > 0) {
        trendDeltaPct = Math.round(((recentCount - priorCount) / priorCount) * 100);
        direction = trendDeltaPct >= 20 ? 'ACCELERATING' : trendDeltaPct <= -20 ? 'DECLINING' : 'STEADY';
      } else if (sorted.length >= 2) {
        const latestMentions = Number(sorted[0].normalizedValue.mentionCount || 1);
        const earliestMentions = Number(sorted[sorted.length - 1].normalizedValue.mentionCount || 1);
        recentCount = latestMentions;
        priorCount = earliestMentions;
        trendDeltaPct = Math.round(((latestMentions - earliestMentions) / Math.max(1, earliestMentions)) * 100);
        direction = trendDeltaPct >= 20 ? 'ACCELERATING' : trendDeltaPct <= -20 ? 'DECLINING' : 'STEADY';
      }

      trends.push({
        categoryKey,
        theme: String(sorted[0].normalizedValue.theme || categoryKey),
        totalMentions: sorted.reduce((s, r) => s + Number(r.normalizedValue.mentionCount || 1), 0),
        recentWindowCount: recentCount,
        priorWindowCount: priorCount,
        trendDeltaPct,
        direction,
        sourceDiversityCount: providers.size,
        sampleBiasNote: `Derived solely from ${providers.size} public technical/social source stream(s) with personal handles stripped; does not replace enterprise sales win/loss interviews.`,
      });
    }

    return trends.sort((a, b) => b.totalMentions - a.totalMentions);
  },

  /**
   * Deterministic Market Time-Series Evolution Engine (0 LLM tokens):
   * computes YoY, QoQ, CAGR, 3-point rolling average, volatility stdDev, and structural regime shifts.
   */
  computeMarketEvolutionAnalysis(
    indicatorTitle: string,
    rawPoints: MarketTimeSeriesPoint[],
    isEstimateBased = false
  ): MarketEvolutionAnalysis {
    const points = [...rawPoints]
      .filter((p) => Number.isFinite(p.value))
      .sort((a, b) => a.period.localeCompare(b.period));

    if (points.length === 0) {
      return {
        indicatorTitle,
        seriesLength: 0,
        yoyPct: null,
        qoqPct: null,
        cagrPct: null,
        rollingAverage3: null,
        volatilityStdDev: null,
        trendDirection: 'INSUFFICIENT_DATA',
        structuralShiftDetected: false,
        dataBasisNote: 'No quantitative time-series observations available yet.',
        points: [],
      };
    }

    const latest = points[points.length - 1];
    const prev = points.length >= 2 ? points[points.length - 2] : undefined;
    const first = points[0];

    const qoqPct = prev && prev.value > 0 ? computeDeterministicYoyPct(prev.value, latest.value) : null;
    // Use 4-period lag if quarterly strings present (e.g. 2025-Q1), otherwise earliest vs latest or prior
    const yoyIndex =
      points.length >= 5 && /q[1-4]/i.test(latest.period)
        ? points.length - 5
        : prev
          ? points.length - 2
          : -1;
    const yoyPct =
      yoyIndex >= 0 && points[yoyIndex].value > 0
        ? computeDeterministicYoyPct(points[yoyIndex].value, latest.value)
        : null;

    const cagrPct =
      points.length >= 2 && first.value > 0 && latest.value > 0
        ? computeDeterministicCagrPct(first.value, latest.value, Math.max(1, points.length - 1))
        : null;

    const tail3 = points.slice(-3);
    const rollingAverage3 = roundMoney(tail3.reduce((s, p) => s + p.value, 0) / tail3.length);

    // Step-to-step % deltas for volatility & structural shift detection
    const deltas: number[] = [];
    for (let i = 1; i < points.length; i++) {
      if (points[i - 1].value !== 0) {
        deltas.push(((points[i].value - points[i - 1].value) / Math.abs(points[i - 1].value)) * 100);
      }
    }
    const meanDelta = deltas.length > 0 ? deltas.reduce((a, b) => a + b, 0) / deltas.length : 0;
    const variance =
      deltas.length > 1
        ? deltas.reduce((s, d) => s + Math.pow(d - meanDelta, 2), 0) / deltas.length
        : 0;
    const volatilityStdDev = deltas.length > 1 ? roundMoney(Math.sqrt(variance)) : null;

    let trendDirection: MarketEvolutionAnalysis['trendDirection'] = 'INSUFFICIENT_DATA';
    if (points.length >= 2 && qoqPct !== null) {
      trendDirection = qoqPct > 2 ? 'UPWARD' : qoqPct < -2 ? 'DOWNWARD' : 'FLAT';
    }

    let structuralShiftDetected = false;
    let structuralShiftReason: string | undefined;
    if (deltas.length >= 3 && volatilityStdDev !== null && volatilityStdDev > 0) {
      const priorDeltas = deltas.slice(0, -1);
      const priorMean = priorDeltas.reduce((a, b) => a + b, 0) / priorDeltas.length;
      const latestDelta = deltas[deltas.length - 1];
      if (Math.abs(latestDelta - priorMean) >= Math.max(12, volatilityStdDev * 1.8)) {
        structuralShiftDetected = true;
        structuralShiftReason = `Latest period change (${roundMoney(latestDelta)}%) diverged sharply from prior historical mean (${roundMoney(priorMean)}%).`;
      }
    }

    return {
      indicatorTitle,
      seriesLength: points.length,
      latestPeriod: latest.period,
      latestValue: latest.value,
      yoyPct,
      qoqPct,
      cagrPct,
      rollingAverage3,
      volatilityStdDev,
      trendDirection,
      structuralShiftDetected,
      structuralShiftReason,
      dataBasisNote: isEstimateBased
        ? 'CALCULATED_ESTIMATE: Derived from workspace sizing assumptions; do not treat as official census statistics.'
        : 'OFFICIAL_STATISTICS / OBSERVED_SERIES: Computed deterministically from chronological indicator series.',
      points,
    };
  },

  /**
   * Generates transparent, clearly labeled predictive/early-warning signals (FORECAST or HYPOTHESIS, never OBSERVED_FACT).
   */
  generatePredictiveEarlyWarnings(workspaceId: string): PredictiveEarlyWarningSignal[] {
    const signals: PredictiveEarlyWarningSignal[] = [];
    const nowIso = new Date().toISOString();

    // 1. Competitor pricing instability warning
    const compSummaries = this.getCompetitorEvolutionSummary(workspaceId);
    for (const cs of compSummaries) {
      const pricingMoves = cs.events.filter((e) =>
        ['PRICE_INCREASE', 'PRICE_DECREASE', 'FREEMIUM_REMOVED', 'ENTERPRISE_GATED'].includes(e.moveKind)
      );
      if (pricingMoves.length >= 1) {
        signals.push({
          id: `pew_price_${cs.competitorId}`,
          workspaceId,
          signalType: 'PRICING_INSTABILITY',
          epistemicLabel: 'FORECAST',
          title: `Anticipate Active Packaging Adjustments from ${cs.competitorName}`,
          triggerCondition: `Detected ${pricingMoves.length} recent pricing/packaging shift(s) (${pricingMoves[0].moveKind}) for ${cs.competitorName}.`,
          directionalRange: 'Likely follow-on tier or limit adjustments over the next 30-60 days (qualitative heuristic).',
          uncertaintyNote: 'Heuristic early-warning indicator based on observed pricing page diffs; vendor internal roadmap is unobservable.',
          falsificationCriteria: `Zero additional pricing page changes across ${cs.domain} monitoring snapshots for 60 consecutive days.`,
          supportingObservationIds: pricingMoves.map((m) => m.id),
          createdAt: nowIso,
        });
      }
    }

    // 2. Customer pain acceleration warning
    const painTrends = this.getCustomerPainEvolution(workspaceId);
    for (const pt of painTrends) {
      if (pt.direction === 'ACCELERATING' && pt.totalMentions >= 2) {
        signals.push({
          id: `pew_pain_${pt.categoryKey}`,
          workspaceId,
          signalType: 'DEMAND_ACCELERATION',
          epistemicLabel: 'HYPOTHESIS',
          title: `Rising Buyer Friction in "${pt.theme}" (+${pt.trendDeltaPct}%)`,
          triggerCondition: `Observed anonymized mentions shifting from ${pt.priorWindowCount} to ${pt.recentWindowCount} across ${pt.sourceDiversityCount} public source(s).`,
          directionalRange: 'Elevated prospect sensitivity expected in evaluation conversations during next quarter.',
          uncertaintyNote: 'Derived from technical community feeds with small-sample volatility; validate in sales discovery calls.',
          falsificationCriteria: `Fewer than 20% of next 10 qualified discovery calls cite "${pt.theme}" as a blocking friction.`,
          supportingObservationIds: [],
          createdAt: nowIso,
        });
      }
    }

    // 3. Unresolved evidence conflict spike warning
    const unresolved = db.listConflictsForWorkspace(workspaceId).filter((c) => c.status === 'UNRESOLVED');
    if (unresolved.length >= 2) {
      signals.push({
        id: `pew_conflict_${workspaceId}`,
        workspaceId,
        signalType: 'CONFLICT_SPIKE',
        epistemicLabel: 'HYPOTHESIS',
        title: `Elevated Claim Contradiction Risk (${unresolved.length} Unresolved Conflicts)`,
        triggerCondition: `${unresolved.length} unresolved primary-vs-secondary source contradictions remain in workspace evidence.`,
        directionalRange: 'Strategy confidence degradation risk until primary source verification is completed.',
        uncertaintyNote: 'Contradictions may reflect legacy FAQ caches vs current pricing pages.',
        falsificationCriteria: 'Resolving all open workspace conflicts drops unresolved count below 2.',
        supportingObservationIds: [],
        createdAt: nowIso,
      });
    }

    return signals;
  },
};
