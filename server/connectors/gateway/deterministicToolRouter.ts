import crypto from 'crypto';
import { universalProviderGateway } from './providerGateway';
import { Evidence, KnowledgeGapItem, ResearchSource } from '../../types';
import { ProviderExecutionResult, UnifiedEvidenceObservation } from './types';
import { logger } from '../../utils/logger';
import { db } from '../../db/store';
import './../providers';

export type ResearchRoutingObjective =
  | 'COUNTRY_MARKET_ANALYSIS'
  | 'PUBLIC_COMPANY_ANALYSIS'
  | 'TECHNOLOGY_INTELLIGENCE'
  | 'COMPETITOR_MONITORING'
  | 'AUTO';

export interface DeterministicRoutePlan {
  objectiveType: Exclude<ResearchRoutingObjective, 'AUTO'>;
  selectedProviders: string[];
  unavailableCapabilities: Array<{ capability: string; reason: string; status: 'UNAVAILABLE_AT_ZERO_COST' }>;
  steps: Array<{
    providerId: string;
    capability: string;
    params: Record<string, any>;
    rationale: string;
  }>;
}

export interface DeterministicEnrichmentResult {
  plan: DeterministicRoutePlan;
  providerResults: ProviderExecutionResult[];
  observations: UnifiedEvidenceObservation[];
  unavailableGaps: KnowledgeGapItem[];
  totalExternalRequests: number;
  cachedRequests: number;
  monetarySpendUsd: 0;
}

const RESTRICTED_PRIVATE_PATTERNS: Array<{ regex: RegExp; capability: string; reason: string }> = [
  {
    regex: /linkedin\.com|headcount|employee count|attrition/i,
    capability: 'LinkedIn & Private Workforce Analytics',
    reason: 'UNAVAILABLE_AT_ZERO_COST: Unauthorized LinkedIn scraping & paid workforce APIs are blocked under strict $0 policy.',
  },
  {
    regex: /similarweb|semrush|ahrefs|monthly visitors|organic traffic|domain authority/i,
    capability: 'Private Web Traffic & SEO Panel Analytics',
    reason: 'UNAVAILABLE_AT_ZERO_COST: Paid SEO/traffic analytics panels (Similarweb/Semrush/Pom Labs) are blocked; use Wayback diffs or user CSV uploads.',
  },
  {
    regex: /ad spend|advertising expenditure|meta ads|facebook ads|tiktok ads/i,
    capability: 'Paid Ad Spend Intelligence',
    reason: 'UNAVAILABLE_AT_ZERO_COST: Paid ad intelligence scrapers are prohibited under the $0 external API policy.',
  },
  {
    regex: /conversion rate|private churn|internal arr/i,
    capability: 'Private Internal Telemetry',
    reason: 'UNAVAILABLE_AT_ZERO_COST: Private company financials unavailable publicly unless disclosed in SEC filings or uploaded by user.',
  },
];

const COUNTRY_NAME_TO_ISO3: Array<{ regex: RegExp; iso3: string; currency: string }> = [
  { regex: /\b(india|indian|bharat|inr)\b/i, iso3: 'IND', currency: 'INR' },
  { regex: /\b(united states|u\.s\.|usa|us market|america)\b/i, iso3: 'USA', currency: 'USD' },
  { regex: /\b(uk|united kingdom|britain|british|gbp)\b/i, iso3: 'GBR', currency: 'GBP' },
  { regex: /\b(germany|deutschland|eur)\b/i, iso3: 'DEU', currency: 'EUR' },
  { regex: /\b(europe|european union|eurozone)\b/i, iso3: 'EUU', currency: 'EUR' },
  { regex: /\b(singapore|sgd)\b/i, iso3: 'SGP', currency: 'SGD' },
  { regex: /\b(canada|cad)\b/i, iso3: 'CAN', currency: 'CAD' },
  { regex: /\b(australia|aud)\b/i, iso3: 'AUS', currency: 'AUD' },
];

export function mapObservationToEvidence(
  obs: UnifiedEvidenceObservation,
  jobId: string,
  sourceId: string,
  workspaceId?: string
): Evidence {
  // Scope deterministic provider evidence IDs per job/workspace so two tenants researching
  // the same URL or ticker never collide on app_evidence.id / trigger Postgres RLS rejections.
  const scopedHash = crypto
    .createHash('sha1')
    .update(`${workspaceId || obs.workspaceId}::${jobId}::${obs.evidenceId}`)
    .digest('hex')
    .slice(0, 10);
  return {
    id: `ev_${obs.providerId}_${scopedHash}`,
    researchJobId: jobId,
    workspaceId: workspaceId || obs.workspaceId,
    sourceId,
    category: obs.category,
    claim: obs.claim,
    supportingText: `${obs.supportingText} [${obs.attribution}]`,
    sourceUrl: obs.sourceUrl,
    sourceTitle: obs.sourceTitle,
    retrievedAt: obs.retrievalTimestamp,
    createdAt: obs.retrievalTimestamp,
    evidenceType: obs.evidenceType,
    confidence: obs.confidence,
    normalizedValue: obs.normalizedValue,
    isVerified: obs.confidenceBasis === 'REGULATORY_FILING' || obs.confidenceBasis === 'OFFICIAL_STATISTICS',
    verificationStatus:
      obs.confidenceBasis === 'REGULATORY_FILING' || obs.confidenceBasis === 'OFFICIAL_STATISTICS'
        ? 'SOURCE_SUPPORTED'
        : 'SOURCE_RETRIEVED',
    verificationRationale: `${obs.confidenceMethodology} | License: ${obs.licenseRestrictions}`,
    contentIntegritySha256: obs.contentHash,
    claimType: 'VERBATIM_FACT',
    reviewStatus: 'PENDING',
    providerId: obs.providerId,
    licenseTag: obs.licenseRestrictions,
    attributionText: obs.attribution,
    confidenceBasis: obs.confidenceBasis,
    retrievalCostUsd: 0,
    entityIdentity: obs.entityIdentity,
    geographicScope: obs.geographicScope,
    sourcePublicationDate: obs.sourcePublicationDate,
    originalUnits: obs.originalUnits,
    originalCurrency: obs.originalCurrency,
    numericalValue: obs.numericalValue,
    dataFreshness: obs.dataFreshness,
    contentHash: obs.contentHash,
    confidenceMethodology: obs.confidenceMethodology,
    sourceTrustScore:
      obs.confidenceBasis === 'REGULATORY_FILING'
        ? 98
        : obs.confidenceBasis === 'OFFICIAL_STATISTICS'
          ? 96
          : 85,
  };
}

export class DeterministicToolRouter {
  /**
   * Builds the smallest sufficient deterministic plan of free providers for the given research objective.
   * Zero LLM tokens consumed during planning.
   */
  public buildPlan(params: {
    businessName: string;
    objective: string;
    description?: string;
    urls?: string[];
    ticker?: string;
    cik?: string;
    countryCode?: string;
    objectiveType?: ResearchRoutingObjective;
    researchDepth?: 'quick' | 'detailed' | 'deep';
  }): DeterministicRoutePlan {
    const combinedText = `${params.businessName} ${params.objective} ${params.description || ''} ${(params.urls || []).join(' ')}`;

    const unavailableCapabilities: DeterministicRoutePlan['unavailableCapabilities'] = [];
    for (const rule of RESTRICTED_PRIVATE_PATTERNS) {
      if (rule.regex.test(combinedText)) {
        unavailableCapabilities.push({
          capability: rule.capability,
          reason: rule.reason,
          status: 'UNAVAILABLE_AT_ZERO_COST',
        });
      }
    }

    const matchedCountries = COUNTRY_NAME_TO_ISO3.filter((c) => c.regex.test(combinedText));
    const hasFeedUrl = (params.urls || []).find((u) => /\.(xml|rss|atom)(\?|$)|\/feed\/?$|\/rss\/?$/i.test(u));

    let resolvedType: Exclude<ResearchRoutingObjective, 'AUTO'> =
      params.objectiveType && params.objectiveType !== 'AUTO' ? params.objectiveType : 'COMPETITOR_MONITORING';

    if (!params.objectiveType || params.objectiveType === 'AUTO') {
      const hasUrls = (params.urls || []).length > 0;
      const isExplicitMacro = /\b(gdp|macroeconomic|macro|inflation|country market size|economy|population|currency|fx rate|foreign exchange)\b/i.test(combinedText);
      const isExplicitPublicCo = /\b(sec|10-k|20-f|filing|public company|cik|ticker|revenue|gleif|lei)\b/i.test(combinedText) || Boolean(params.ticker || params.cik);
      const isTech = /\b(github|open source|sdk|developer|arxiv|patent|research paper|openalex|api)\b/i.test(combinedText);

      if (isExplicitPublicCo) {
        resolvedType = 'PUBLIC_COMPANY_ANALYSIS';
      } else if (isExplicitMacro && !hasUrls) {
        resolvedType = 'COUNTRY_MARKET_ANALYSIS';
      } else if (isTech) {
        resolvedType = 'TECHNOLOGY_INTELLIGENCE';
      } else if (isExplicitMacro) {
        resolvedType = 'COUNTRY_MARKET_ANALYSIS';
      }
    }

    const steps: DeterministicRoutePlan['steps'] = [];
    const primaryTopic = (params.businessName || params.objective || 'software').split(/[,\-:|]/)[0].trim().slice(0, 80);

    if (resolvedType === 'COUNTRY_MARKET_ANALYSIS') {
      const cc = (params.countryCode || matchedCountries[0]?.iso3 || 'USA').toUpperCase();
      const baseCurrency = matchedCountries[0]?.currency || 'USD';
      const fxTargets = ['USD', 'EUR', 'GBP', 'INR'].filter((c) => c !== baseCurrency);
      steps.push(
        {
          providerId: 'world_bank_api',
          capability: 'macro_indicator',
          params: { capability: 'macro_indicator', countryCode: cc, indicator: 'NY.GDP.MKTP.CD', mrv: 3 },
          rationale: `Retrieve official World Bank GDP baseline for ${cc}`,
        },
        {
          providerId: 'world_bank_api',
          capability: 'macro_indicator',
          params: { capability: 'macro_indicator', countryCode: cc, indicator: 'SP.POP.TOTL', mrv: 3 },
          rationale: `Retrieve official World Bank population for ${cc}`,
        },
        {
          providerId: 'frankfurter_api',
          capability: 'latest_rates',
          params: { capability: 'latest_rates', base: baseCurrency, targets: fxTargets },
          rationale: 'Normalize regional FX pricing deterministically via ECB reference rates',
        },
        {
          providerId: 'wikidata_sparql_api',
          capability: 'company_resolution',
          params: { capability: 'company_resolution', query: primaryTopic },
          rationale: 'Resolve canonical company/entity context in Wikidata CC0 graph',
        }
      );
      if (process.env.FRED_API_KEY) {
        steps.push({
          providerId: 'fred_api',
          capability: 'series_observations',
          params: { capability: 'series_observations', seriesId: 'CPIAUCSL', limit: 4 },
          rationale: 'Retrieve U.S. CPI inflation trend from Federal Reserve Economic Data (FRED)',
        });
      }
    } else if (resolvedType === 'PUBLIC_COMPANY_ANALYSIS') {
      if (params.cik) {
        steps.push(
          {
            providerId: 'sec_edgar_api',
            capability: 'company_submissions',
            params: { capability: 'company_submissions', cik: params.cik },
            rationale: 'Retrieve official SEC EDGAR filings & corporate profile',
          },
          {
            providerId: 'sec_edgar_api',
            capability: 'company_facts',
            params: { capability: 'company_facts', cik: params.cik },
            rationale: 'Extract audited US-GAAP revenue & R&D facts from SEC XBRL',
          }
        );
      } else {
        steps.push({
          providerId: 'sec_edgar_api',
          capability: 'ticker_lookup',
          params: {
            capability: 'ticker_lookup',
            ticker: params.ticker,
            companyQuery: !params.ticker ? primaryTopic : undefined,
          },
          rationale: 'Resolve public SEC CIK & official ticker mapping via SEC EDGAR',
        });
      }
      steps.push(
        {
          providerId: 'gleif_lei_api',
          capability: 'lei_search',
          params: { capability: 'lei_search', companyName: primaryTopic },
          rationale: 'Verify global Legal Entity Identifier (LEI) & jurisdiction',
        },
        {
          providerId: 'wikidata_sparql_api',
          capability: 'company_resolution',
          params: { capability: 'company_resolution', query: primaryTopic },
          rationale: 'Enrich entity metadata via Wikidata CC0 knowledge base',
        }
      );
      if (hasFeedUrl) {
        steps.push({
          providerId: 'rss_atom_feeds',
          capability: 'parse_feed',
          params: { capability: 'parse_feed', feedUrl: hasFeedUrl, entityName: primaryTopic, maxItems: 6 },
          rationale: 'Retrieve official company RSS/Atom investor or release announcements',
        });
      }
    } else if (resolvedType === 'TECHNOLOGY_INTELLIGENCE') {
      steps.push(
        {
          providerId: 'github_rest_api',
          capability: 'repo_search',
          params: { capability: 'repo_search', query: primaryTopic, perPage: 5 },
          rationale: 'Assess open-source ecosystem & developer adoption via GitHub REST API v3',
        },
        {
          providerId: 'openalex_api',
          capability: 'search_works',
          params: { capability: 'search_works', query: primaryTopic, perPage: 5 },
          rationale: 'Discover peer-reviewed R&D literature via OpenAlex CC0 API',
        },
        {
          providerId: 'hacker_news_api',
          capability: 'search_discussions',
          params: { capability: 'search_discussions', query: primaryTopic, hitsPerPage: 6 },
          rationale: 'Surface developer pain-points & technical discussions on Hacker News',
        }
      );
      if (hasFeedUrl) {
        steps.push({
          providerId: 'rss_atom_feeds',
          capability: 'parse_feed',
          params: { capability: 'parse_feed', feedUrl: hasFeedUrl, entityName: primaryTopic, maxItems: 5 },
          rationale: 'Ingest engineering or release Atom/RSS feed',
        });
      }
    } else {
      // COMPETITOR_MONITORING (scaled by researchDepth: quick = 1 primary step, detailed = 2-3 steps, deep = multi-angle expansion)
      steps.push(
        {
          providerId: 'gleif_lei_api',
          capability: 'lei_search',
          params: { capability: 'lei_search', companyName: primaryTopic },
          rationale: 'Disambiguate legal entity & jurisdiction',
        },
        {
          providerId: 'hacker_news_api',
          capability: 'search_discussions',
          params: {
            capability: 'search_discussions',
            query: primaryTopic,
            hitsPerPage: params.researchDepth === 'deep' ? 8 : params.researchDepth === 'quick' ? 3 : 5,
          },
          rationale: 'Gather open buyer/developer perception signals',
        }
      );
      if (hasFeedUrl) {
        steps.push({
          providerId: 'rss_atom_feeds',
          capability: 'parse_feed',
          params: { capability: 'parse_feed', feedUrl: hasFeedUrl, entityName: primaryTopic, maxItems: 6 },
          rationale: 'Monitor official RSS/Atom product release notes',
        });
      }
    }

    if (params.researchDepth === 'deep') {
      const existingProviders = new Set(steps.map((s) => s.providerId));
      if (!existingProviders.has('wikidata_sparql_api')) {
        steps.push({
          providerId: 'wikidata_sparql_api',
          capability: 'company_resolution',
          params: { capability: 'company_resolution', query: primaryTopic },
          rationale: 'Deep cross-source entity linking via Wikidata knowledge graph',
        });
      }
      if (!existingProviders.has('openalex_api')) {
        steps.push({
          providerId: 'openalex_api',
          capability: 'search_works',
          params: { capability: 'search_works', query: primaryTopic, perPage: 4 },
          rationale: 'Deep domain R&D and trend triangulation via OpenAlex',
        });
      }
      if (!existingProviders.has('hacker_news_api')) {
        steps.push({
          providerId: 'hacker_news_api',
          capability: 'search_discussions',
          params: { capability: 'search_discussions', query: primaryTopic, hitsPerPage: 6 },
          rationale: 'Deep practitioner & buyer sentiment checks on Hacker News',
        });
      }
    }

    const depthMaxSteps =
      params.researchDepth === 'quick' ? 2 : params.researchDepth === 'deep' ? 8 : 5;
    const boundedSteps = steps.slice(0, depthMaxSteps);

    return {
      objectiveType: resolvedType,
      selectedProviders: Array.from(new Set(boundedSteps.map((s) => s.providerId))),
      unavailableCapabilities,
      steps: boundedSteps,
    };
  }

  /**
   * Executes the deterministic routing plan via UniversalProviderGateway.
   * Returns partial results gracefully if any upstream free provider is throttled or offline.
   */
  public async enrichResearchContext(params: {
    workspaceId: string;
    userId?: string;
    researchJobId?: string;
    businessName: string;
    objective: string;
    description?: string;
    urls?: string[];
    ticker?: string;
    cik?: string;
    countryCode?: string;
    objectiveType?: ResearchRoutingObjective;
    researchDepth?: 'quick' | 'detailed' | 'deep';
    signal?: AbortSignal;
  }): Promise<DeterministicEnrichmentResult> {
    const plan = this.buildPlan(params);
    const providerResults: ProviderExecutionResult[] = [];
    const observations: UnifiedEvidenceObservation[] = [];
    const unavailableGaps: KnowledgeGapItem[] = plan.unavailableCapabilities.map((gap, idx) => ({
      id: `gap_zero_${Date.now()}_${idx}`,
      workspaceId: params.workspaceId,
      relatedEntityId: params.researchJobId,
      relatedEntityLabel: params.businessName,
      topic: `UNAVAILABLE_AT_ZERO_COST: ${gap.capability}`,
      gapDescription: gap.reason,
      severity: 'MEDIUM',
      epistemicImpact: 'Cannot verify private/paid analytics without paid contracts or user-uploaded exports.',
      recommendedVerificationQuery: 'Upload user-owned CSV export or rely on verified public sovereign filings.',
      status: 'OPEN',
      detectedAt: new Date().toISOString(),
    }));

    // Run independent first-wave steps concurrently (propagating stage AbortSignal so timed-out requests abort cleanly)
    const waveResults = await Promise.allSettled(
      plan.steps.map((step) =>
        universalProviderGateway.execute(step.providerId, {
          workspaceId: params.workspaceId,
          userId: params.userId,
          researchJobId: params.researchJobId,
          capability: step.capability,
          params: step.params,
          allowStaleCache: true,
          signal: params.signal,
        })
      )
    );

    let resolvedSecCik = params.cik;
    for (let i = 0; i < waveResults.length; i++) {
      const step = plan.steps[i];
      const settled = waveResults[i];
      if (settled.status === 'fulfilled') {
        const res = settled.value;
        providerResults.push(res);
        if (res.ok && res.observations.length > 0) {
          observations.push(...res.observations);
          if (!resolvedSecCik && step.providerId === 'sec_edgar_api' && step.capability === 'ticker_lookup') {
            const topMatch = res.rawSummary?.matches?.[0];
            if (topMatch?.cik && (params.ticker || res.observations[0]?.confidence === 'HIGH')) {
              resolvedSecCik = topMatch.cik;
            }
          }
        } else if (!res.ok) {
          unavailableGaps.push({
            id: `gap_prov_${Date.now()}_${i}`,
            workspaceId: params.workspaceId,
            relatedEntityId: params.researchJobId,
            relatedEntityLabel: params.businessName,
            topic: `PROVIDER_UNAVAILABLE: ${step.providerId}`,
            gapDescription: `${step.providerId} (${step.capability}) returned ${res.errorCode || 'ERROR'}: ${res.error || 'Unavailable'}.`,
            severity: 'LOW',
            epistemicImpact: 'External public signal unavailable for this step; no fabricated fallback generated.',
            recommendedVerificationQuery: 'Retry once cooldown clears or verify manually.',
            status: 'OPEN',
            detectedAt: new Date().toISOString(),
          });
        }
      } else {
        logger.warn(`[TOOL_ROUTER] Step ${step.providerId} rejected: ${settled.reason?.message || settled.reason}`);
      }
    }

    // Automatic CIK -> SEC Submissions & XBRL Facts chaining when ticker_lookup resolves a high-confidence match
    if (resolvedSecCik && !params.cik && plan.objectiveType === 'PUBLIC_COMPANY_ANALYSIS') {
      const chained = await Promise.allSettled([
        universalProviderGateway.execute('sec_edgar_api', {
          workspaceId: params.workspaceId,
          userId: params.userId,
          researchJobId: params.researchJobId,
          capability: 'company_submissions',
          params: { capability: 'company_submissions', cik: resolvedSecCik },
          allowStaleCache: true,
        }),
        universalProviderGateway.execute('sec_edgar_api', {
          workspaceId: params.workspaceId,
          userId: params.userId,
          researchJobId: params.researchJobId,
          capability: 'company_facts',
          params: { capability: 'company_facts', cik: resolvedSecCik },
          allowStaleCache: true,
        }),
      ]);
      for (const ch of chained) {
        if (ch.status === 'fulfilled') {
          providerResults.push(ch.value);
          if (ch.value.ok && ch.value.observations.length > 0) {
            observations.push(...ch.value.observations);
          }
        }
      }
    }

    // Explicit private-company disclosure when no SEC filing matches public identity
    if (
      plan.objectiveType === 'PUBLIC_COMPANY_ANALYSIS' &&
      !resolvedSecCik &&
      !observations.some((o) => o.providerId === 'sec_edgar_api')
    ) {
      unavailableGaps.push({
        id: `gap_private_${Date.now()}`,
        workspaceId: params.workspaceId,
        relatedEntityId: params.researchJobId,
        relatedEntityLabel: params.businessName,
        topic: 'PRIVATE_OR_UNLISTED_ENTITY',
        gapDescription: `No verified SEC EDGAR public issuer CIK matched "${params.businessName}". Private financials and private headcount remain unverified under $0 policy.`,
        severity: 'MEDIUM',
        epistemicImpact: 'Revenue, burn rate, and internal ARR are not publicly disclosed in SEC filings.',
        recommendedVerificationQuery: 'Provide audited investor disclosures or user-owned CSV uploads.',
        status: 'OPEN',
        detectedAt: new Date().toISOString(),
      });
    }

    for (const gap of unavailableGaps) {
      db.saveKnowledgeGap(gap);
    }

    return {
      plan,
      providerResults,
      observations,
      unavailableGaps,
      totalExternalRequests: providerResults.filter((r) => !r.cached).length,
      cachedRequests: providerResults.filter((r) => r.cached).length,
      monetarySpendUsd: 0,
    };
  }
}

export const deterministicToolRouter = new DeterministicToolRouter();
