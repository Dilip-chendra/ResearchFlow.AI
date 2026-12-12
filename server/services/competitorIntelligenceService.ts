import crypto from 'crypto';
import {
  CompetitorClaimItem,
  CompetitorComparisonMatrixRow,
  CompetitorDossier,
  CompetitorHistoricalSnapshot,
  CompetitorOpportunityItem,
  CompetitorPricingTier,
  ExecutionTask,
} from '../../src/types';
import { db } from '../db/store';
import { validateSafeUrl, safeFetchWithRedirectGuard } from '../crawler/ssrfGuard';
import { inspectRobotsTxt } from '../crawler/sitemapParser';
import { extractCompetitorSignalsFromHtml } from '../crawler/competitorExtractor';
import { universalProviderGateway } from '../connectors/gateway/providerGateway';
import { intelligenceGraphService } from './intelligenceGraphService';
import { temporalAnalyticsService } from './temporalAnalyticsService';
import { logger } from '../utils/logger';

export interface AnalyzeCompetitorInput {
  workspaceId: string;
  competitorName: string;
  domainOrUrl: string;
  includeWayback?: boolean;
  htmlOverrides?: Array<{ url: string; html: string }>; // For deterministic offline/unit testing
}

function normalizeUrlInput(raw: string): string {
  const trimmed = raw.trim();
  if (/^https?:\/\//i.test(trimmed)) return trimmed;
  return `https://${trimmed}`;
}

function computeMonthlyUsdEstimate(tier: CompetitorPricingTier, fxToUsd: Record<string, number>): number | undefined {
  if (tier.billingCycle === 'FREE' || tier.numericAmount === 0) return 0;
  if (tier.numericAmount === undefined || !Number.isFinite(tier.numericAmount)) return undefined;
  const cur = (tier.currency || 'USD').toUpperCase();
  const usdRate = cur === 'USD' ? 1 : fxToUsd[cur] || 1;
  const usdAmt = tier.numericAmount * usdRate;
  const monthly = tier.billingCycle === 'ANNUAL' ? usdAmt / 12 : usdAmt;
  return Number(monthly.toFixed(2));
}

function buildDeterministicOpportunities(
  competitorName: string,
  domain: string,
  tiers: CompetitorPricingTier[],
  weaknesses: CompetitorClaimItem[],
  features: string[]
): CompetitorOpportunityItem[] {
  const opportunities: CompetitorOpportunityItem[] = [];
  const primaryUrl = `https://${domain}`;

  if (tiers.some((t) => t.contactSales)) {
    const gated = tiers.find((t) => t.contactSales)!;
    opportunities.push({
      title: `Publish upfront pricing vs ${competitorName}'s "${gated.tierName}" Contact Sales gate`,
      rationale: `${competitorName} gates "${gated.tierName}" behind custom sales quotes (${gated.sourceUrl}). Self-serve buyers favor transparent comparisons.`,
      category: 'Pricing',
      priority: 'HIGH',
      evidenceSourceUrl: gated.sourceUrl,
      recommendedAction: `Add a side-by-side ROI & transparent pricing calculator targeting teams evaluating ${competitorName}.`,
    });
  }

  if (!tiers.some((t) => t.billingCycle === 'FREE') && tiers.length > 0) {
    opportunities.push({
      title: `Capture evaluation traffic with zero-friction sandbox vs paid-only ${competitorName}`,
      rationale: `Extracted pricing schedule for ${competitorName} did not advertise a public free tier.`,
      category: 'Distribution',
      priority: 'MEDIUM',
      evidenceSourceUrl: tiers[0].sourceUrl,
      recommendedAction: `Launch an interactive zero-card sandbox comparison page for ${competitorName} switchers.`,
    });
  }

  for (const w of weaknesses.slice(0, 2)) {
    if (opportunities.length >= 4) break;
    opportunities.push({
      title: `Counter-position on ${competitorName} structural gap`,
      rationale: w.claim,
      category: 'Positioning',
      priority: 'HIGH',
      evidenceSourceUrl: w.sourceUrl,
      recommendedAction: `Publish an evidence-backed comparison battlecard citing "${w.snippet.slice(0, 100)}".`,
    });
  }

  if (opportunities.length === 0) {
    opportunities.push({
      title: `Track & differentiate against ${competitorName} (${features.length} extracted capabilities)`,
      rationale: `Baseline dossier established for ${domain}. Periodic snapshots will alert on pricing or positioning shifts.`,
      category: 'Product Gap',
      priority: 'LOW',
      evidenceSourceUrl: primaryUrl,
      recommendedAction: `Upload customer call notes or trigger Wayback tracking to deepen competitive battlecard.`,
    });
  }

  return opportunities.slice(0, 5);
}

class CompetitorIntelligenceService {
  public async analyzeCompetitor(input: AnalyzeCompetitorInput): Promise<CompetitorDossier> {
    const { workspaceId, competitorName, domainOrUrl, includeWayback = true, htmlOverrides } = input;
    const cleanName = competitorName.trim();
    const rawUrl = normalizeUrlInput(domainOrUrl);
    const limitations: string[] = [];
    const attributions: CompetitorDossier['attributions'] = [];
    const sourcePagesAnalyzed: CompetitorDossier['sourcePagesAnalyzed'] = [];

    let canonicalUrl = rawUrl;
    let domain = '';

    if (!htmlOverrides?.length) {
      const check = await validateSafeUrl(rawUrl);
      if (!check.isValid || !check.sanitizedUrl) {
        throw new Error(check.reason || 'Competitor URL rejected by security SSRF validation.');
      }
      canonicalUrl = check.sanitizedUrl;
      domain = new URL(canonicalUrl).hostname.replace(/^www\./i, '');
    } else {
      domain = new URL(rawUrl).hostname.replace(/^www\./i, '');
    }

    const origin = new URL(canonicalUrl).origin;
    const candidateUrls = Array.from(
      new Set([
        canonicalUrl,
        `${origin}/pricing`,
        `${origin}/features`,
        `${origin}/product`,
      ])
    ).slice(0, 4);

    // 1. Official website extraction (respecting robots.txt, concurrency 2, timeout 8s)
    const extractedPages: ReturnType<typeof extractCompetitorSignalsFromHtml>[] = [];
    if (htmlOverrides?.length) {
      for (const item of htmlOverrides) {
        const parsed = extractCompetitorSignalsFromHtml(item.html, item.url);
        extractedPages.push(parsed);
        sourcePagesAnalyzed.push({
          url: item.url,
          httpStatus: 200,
          contentHash: parsed.contentHash,
          retrievedAt: new Date().toISOString(),
        });
      }
    } else {
      const robots = await inspectRobotsTxt(canonicalUrl).catch(() => ({ isAllowed: true, crawlDelayMs: 0 }));
      if (!robots.isAllowed) {
        limitations.push(
          `Automated crawling is disallowed by ${domain}/robots.txt (respected strictly). Upload competitor brochures or pricing PDFs for analysis.`
        );
      } else {
        for (let i = 0; i < candidateUrls.length; i += 2) {
          const batch = candidateUrls.slice(i, i + 2);
          const batchRes = await Promise.all(
            batch.map(async (targetUrl) => {
              try {
                const resp = await safeFetchWithRedirectGuard(targetUrl, {
                  timeoutMs: 8_000,
                  maxBytes: 512 * 1024,
                  headers: {
                    'User-Agent': process.env.RF_PUBLIC_APP_USER_AGENT || 'ResearchFlowAI/1.0 (mailto:contact@researchflow.ai)',
                    Accept: 'text/html,application/xhtml+xml',
                  },
                });
                const nowIso = new Date().toISOString();
                if (!resp.ok) {
                  if (resp.status === 403 || resp.status === 429) {
                    limitations.push(
                      `${targetUrl} returned HTTP ${resp.status} (automated bot restriction at $0; not bypassed).`
                    );
                  }
                  return null;
                }
                const ctype = (resp.headers.get('content-type') || '').toLowerCase();
                if (!ctype.includes('html') && !ctype.includes('text')) return null;
                const html = await resp.text();
                const parsed = extractCompetitorSignalsFromHtml(html, targetUrl);
                sourcePagesAnalyzed.push({
                  url: targetUrl,
                  httpStatus: resp.status,
                  contentHash: parsed.contentHash,
                  retrievedAt: nowIso,
                });
                return parsed;
              } catch (err: any) {
                limitations.push(`Could not fetch ${targetUrl}: ${err?.message || 'request failed'}`);
                return null;
              }
            })
          );
          for (const p of batchRes) {
            if (p) extractedPages.push(p);
          }
        }
      }
    }

    // 2. Parallel Free Identity & Historical Observations (skip network calls when offline unit overrides supplied)
    const identityResolution: CompetitorDossier['identityResolution'] = {};
    const waybackSnapshots: CompetitorHistoricalSnapshot[] = [];

    if (!htmlOverrides?.length) {
      const [wikiRes, gleifRes, waybackRes] = await Promise.allSettled([
        universalProviderGateway.execute('wikidata_sparql_api', {
          workspaceId,
          capability: 'company_resolution',
          params: { query: cleanName },
        }),
        universalProviderGateway.execute('gleif_lei_api', {
          workspaceId,
          capability: 'lei_search',
          params: { companyName: cleanName },
        }),
        includeWayback
          ? universalProviderGateway.execute('internet_archive_wayback', {
              workspaceId,
              capability: 'cdx_snapshots',
              params: { url: `${domain}/pricing`, limit: 6 },
            })
          : Promise.resolve(null),
      ]);

      if (wikiRes.status === 'fulfilled' && wikiRes.value?.ok && wikiRes.value.observations.length > 0) {
        const obs = wikiRes.value.observations[0];
        identityResolution.officialSummary = obs.claim;
        const qidMatch = obs.sourceUrl.match(/(Q\d+)/i);
        if (qidMatch) identityResolution.wikidataQid = qidMatch[1].toUpperCase();
        attributions.push({
          providerId: 'wikidata_sparql_api',
          licenseTag: 'CC0 1.0 Public Domain',
          attributionText: obs.attribution,
          retrievedAt: new Date().toISOString(),
        });
      }

      if (gleifRes.status === 'fulfilled' && gleifRes.value?.ok && gleifRes.value.observations.length > 0) {
        const obs = gleifRes.value.observations[0];
        const leiMatch = obs.claim.match(/LEI\s+([A-Z0-9]{20})/i);
        if (leiMatch) identityResolution.gleifLei = leiMatch[1].toUpperCase();
        attributions.push({
          providerId: 'gleif_lei_api',
          licenseTag: 'CC0 1.0 Open Data',
          attributionText: obs.attribution,
          retrievedAt: new Date().toISOString(),
        });
      }

      if (waybackRes.status === 'fulfilled' && waybackRes.value?.ok) {
        const snaps = (waybackRes.value.rawSummary?.snapshots || []) as Array<any>;
        for (const s of snaps) {
          waybackSnapshots.push({
            capturedAt: s.date || new Date().toISOString(),
            source: 'WAYBACK_CDX',
            url: s.originalUrl || `${origin}/pricing`,
            archiveUrl: s.archiveUrl,
            contentHash: s.digest,
            pricingTierCount: 0,
            summary: `Wayback HTTP 200 capture indexed (${s.date})`,
          });
        }
        if (snaps.length > 0) {
          attributions.push({
            providerId: 'internet_archive_wayback',
            licenseTag: 'Internet Archive Public Index',
            attributionText: 'Source: Internet Archive Wayback Machine (web.archive.org)',
            retrievedAt: new Date().toISOString(),
          });
        }
      }
    }

    // 3. Aggregate extracted data & normalize currencies cleanly
    const productsOffered = Array.from(new Set(extractedPages.flatMap((p) => p.productsOffered))).slice(0, 10);
    const features = Array.from(new Set(extractedPages.flatMap((p) => p.features))).slice(0, 18);
    const targetSegments = Array.from(new Set(extractedPages.flatMap((p) => p.targetSegments))).slice(0, 8);
    const positioningHeadlines = Array.from(new Set(extractedPages.flatMap((p) => p.positioningHeadlines))).slice(0, 8);

    const rawTiers = extractedPages.flatMap((p) => p.pricingTiers);
    const dedupTiers: CompetitorPricingTier[] = [];
    const tierSeen = new Set<string>();
    for (const t of rawTiers) {
      const k = `${t.tierName.toLowerCase()}::${t.priceText.toLowerCase()}`;
      if (tierSeen.has(k)) continue;
      tierSeen.add(k);
      dedupTiers.push({ ...t });
    }

    // Optional FX lookup via free Frankfurter API only if non-USD numeric tier detected & online
    const fxRatesToUsd: Record<string, number> = { USD: 1, EUR: 1.08, GBP: 1.27, INR: 0.012 };
    const nonUsdCodes = Array.from(
      new Set(
        dedupTiers
          .map((t) => (t.currency || 'USD').toUpperCase())
          .filter((c) => c !== 'USD' && ['EUR', 'GBP', 'INR', 'CAD', 'AUD', 'JPY'].includes(c))
      )
    );
    if (nonUsdCodes.length > 0 && !htmlOverrides?.length) {
      try {
        const fx = await universalProviderGateway.execute('frankfurter_api', {
          workspaceId,
          capability: 'latest_rates',
          params: { base: 'USD', targets: nonUsdCodes },
        });
        if (fx.ok && fx.rawSummary?.rates) {
          for (const [code, perUsd] of Object.entries(fx.rawSummary.rates as Record<string, number>)) {
            if (typeof perUsd === 'number' && perUsd > 0) fxRatesToUsd[code] = 1 / perUsd;
          }
          attributions.push({
            providerId: 'frankfurter_api',
            licenseTag: 'ECB Reference Rates (Public)',
            attributionText: 'FX rates normalized via Frankfurter / European Central Bank',
            retrievedAt: new Date().toISOString(),
          });
        }
      } catch {
        // Fallback ratios already populated
      }
    }

    const pricingTiers: CompetitorPricingTier[] = dedupTiers.map((t) => ({
      ...t,
      normalizedMonthlyUsd: computeMonthlyUsdEstimate(t, fxRatesToUsd),
    }));

    const paidAmounts = pricingTiers
      .map((t) => t.normalizedMonthlyUsd)
      .filter((n): n is number => typeof n === 'number' && n > 0);
    const hasFreeTier = pricingTiers.some((t) => t.billingCycle === 'FREE' || t.numericAmount === 0);
    const transparentPricing = pricingTiers.some((t) => typeof t.normalizedMonthlyUsd === 'number' && !t.contactSales);
    const pricingAvailable = pricingTiers.length > 0;
    const pricingModel: CompetitorDossier['pricingModel'] = !pricingAvailable
      ? 'UNAVAILABLE'
      : hasFreeTier && paidAmounts.length > 0
        ? 'FREEMIUM'
        : paidAmounts.length > 0
          ? 'TIERED_SAAS'
          : pricingTiers.some((t) => t.contactSales)
            ? 'ENTERPRISE_CUSTOM'
            : 'UNAVAILABLE';

    if (!pricingAvailable) {
      limitations.push(
        `No machine-readable public pricing tiers detected across ${candidateUrls.length} official paths on ${domain}. No pricing figures were fabricated.`
      );
    }

    const strengths: CompetitorClaimItem[] = extractedPages
      .flatMap((p) => p.strengths)
      .slice(0, 6)
      .map((s) => ({ ...s, confidence: 'HIGH' as const }));
    const weaknessesOrGaps: CompetitorClaimItem[] = extractedPages
      .flatMap((p) => p.weaknessesOrGaps)
      .slice(0, 6)
      .map((w) => ({ ...w, confidence: 'MEDIUM' as const }));

    const opportunities = buildDeterministicOpportunities(cleanName, domain, pricingTiers, weaknessesOrGaps, features);

    // 4. Preserve existing dossier ID & append workspace historical crawl snapshot diff
    const existingList = db.listCompetitorDossiers(workspaceId);
    const existing = existingList.find((d) => d.domain.toLowerCase() === domain.toLowerCase());
    const combinedHash = crypto
      .createHash('sha256')
      .update(sourcePagesAnalyzed.map((p) => p.contentHash).join('|') || domain)
      .digest('hex');

    const prevCrawls = (existing?.historicalSnapshots || []).filter((s) => s.source === 'WEBSITE_CRAWL');
    const lastCrawlHash = prevCrawls[0]?.contentHash;
    const changedSincePrevious = Boolean(lastCrawlHash && lastCrawlHash !== combinedHash);

    const latestCrawlSnapshot: CompetitorHistoricalSnapshot = {
      capturedAt: new Date().toISOString(),
      source: 'WEBSITE_CRAWL',
      url: canonicalUrl,
      contentHash: combinedHash,
      pricingTierCount: pricingTiers.length,
      summary: `${sourcePagesAnalyzed.length} page(s) extracted (${pricingTiers.length} pricing tier(s), ${features.length} features)`,
      changedSincePrevious,
    };

    const existingArchiveUrls = new Set(
      (existing?.historicalSnapshots || []).map((s) => s.archiveUrl || `${s.source}:${s.capturedAt}`)
    );
    const mergedHistory: CompetitorHistoricalSnapshot[] = [
      latestCrawlSnapshot,
      ...(existing?.historicalSnapshots || []),
      ...waybackSnapshots.filter((w) => !existingArchiveUrls.has(w.archiveUrl || w.capturedAt)),
    ].slice(0, 20);

    const nowIso = new Date().toISOString();
    const dossier: CompetitorDossier = {
      id: existing?.id || `comp_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      workspaceId,
      competitorName: cleanName,
      domain,
      canonicalUrl,
      identityResolution,
      productsOffered,
      pricingModel,
      pricingAvailable,
      hasFreeTier,
      transparentPricing,
      startingMonthlyUsd: paidAmounts.length > 0 ? Math.min(...paidAmounts) : hasFreeTier ? 0 : undefined,
      pricingTiers,
      features,
      targetSegments,
      positioningHeadlines,
      strengths,
      weaknessesOrGaps,
      opportunities,
      historicalSnapshots: mergedHistory,
      attributions,
      limitations: Array.from(new Set(limitations)),
      sourcePagesAnalyzed,
      retrievalCostUsd: 0,
      createdAt: existing?.createdAt || nowIso,
      updatedAt: nowIso,
    };

    db.saveCompetitorDossier(dossier);
    // Record compact structured temporal observations & diff vs prior dossier snapshot
    await temporalAnalyticsService.recordCompetitorEvolutionDiff(workspaceId, existing, dossier).catch((err: any) => {
      logger.warn('[PHASE4] Competitor temporal diff warning:', err?.message || err);
    });
    if (
      identityResolution.gleifLei ||
      identityResolution.wikidataQid ||
      identityResolution.secCik
    ) {
      try {
        intelligenceGraphService.linkExternalIdentitySpine(workspaceId, cleanName, {
          gleifLei: identityResolution.gleifLei,
          wikidataQid: identityResolution.wikidataQid,
          secCik: identityResolution.secCik,
          sourceUrl: canonicalUrl,
          entityType: 'COMPETITOR',
        });
      } catch (err: any) {
        logger.warn('[PHASE2A] External identity spine link warning:', err?.message || err);
      }
    }
    logger.info(
      `[PHASE2A] Analyzed competitor ${cleanName} (${domain}) for ws=${workspaceId}: ${pricingTiers.length} tiers, ${features.length} features, cost=$0`
    );
    return dossier;
  }

  public getComparisonMatrix(workspaceId: string): CompetitorComparisonMatrixRow[] {
    return db.listCompetitorDossiers(workspaceId).map((d) => ({
      competitorId: d.id,
      competitorName: d.competitorName,
      domain: d.domain,
      pricingModel: d.pricingModel,
      hasFreeTier: d.hasFreeTier,
      transparentPricing: d.transparentPricing,
      startingMonthlyUsd: d.startingMonthlyUsd,
      tierCount: d.pricingTiers.length,
      topFeatures: d.features.slice(0, 5),
      targetSegments: d.targetSegments,
      topStrength: d.strengths[0]?.claim,
      topWeakness: d.weaknessesOrGaps[0]?.claim,
      waybackSnapshotsCount: d.historicalSnapshots.filter((s) => s.source === 'WAYBACK_CDX').length,
      updatedAt: d.updatedAt,
    }));
  }

  public createTaskFromOpportunity(
    workspaceId: string,
    dossierId: string,
    opportunityIndex: number
  ): ExecutionTask {
    const dossier = db.getCompetitorDossier(dossierId, workspaceId);
    if (!dossier) {
      throw new Error('Competitor dossier not found in workspace.');
    }
    const opp = dossier.opportunities[opportunityIndex];
    if (!opp) {
      throw new Error('Opportunity index not found in competitor dossier.');
    }

    const task: ExecutionTask = {
      id: `task_${Date.now()}_${crypto.randomBytes(3).toString('hex')}`,
      workspaceId,
      researchJobId: '',
      title: opp.title,
      description: opp.rationale,
      specificProblem: opp.rationale,
      recommendedAction: opp.recommendedAction,
      evidenceReference: opp.evidenceSourceUrl,
      relatedCompetitorOrOpportunity: dossier.competitorName,
      priority: opp.priority,
      category: opp.category === 'Product Gap' ? 'Product' : opp.category === 'Pricing' ? 'Pricing' : 'Positioning',
      status: 'TODO',
      createdAt: new Date().toISOString(),
    };
    return db.saveTask(task);
  }
}

export const competitorIntelligenceService = new CompetitorIntelligenceService();
