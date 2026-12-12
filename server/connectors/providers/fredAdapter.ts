import { z } from 'zod';
import { FreeProviderAdapter, FreeProviderManifest, ProviderQueryContext, UnifiedEvidenceObservation } from '../gateway/types';
import { buildObservation } from './evidenceHelper';

// Known copyrighted third-party series prefixes/patterns in FRED restricted from commercial AI/SaaS resale
const RESTRICTED_COPYRIGHTED_SERIES = new Set([
  'CSUSHPINSA', 'SPCS20RSA', 'DJIA', 'SP500', 'NASDAQCOM', 'WILL5000IND',
  'VIXCLS', 'UMCSENT', 'BAMLH0A0HYM2', 'BAMLH0A0HYM2EY',
]);
const RESTRICTED_COPYRIGHT_TEXT_REGEX =
  /copyright|all rights reserved|proprietary|permission.*required|s&p dow jones|standard\s*&\s*poor|moody'?s|dow jones|ice\s*bofa|msci|wilshire|zillow|university of michigan|oecd|nikkei|ftse|cboe/i;

const fredSchema = z.object({
  capability: z.enum(['series_observations', 'series_search']).default('series_observations'),
  seriesId: z.string().trim().min(1).max(60).default('GDP'),
  query: z.string().trim().max(140).optional(),
  limit: z.number().int().min(1).max(24).default(8),
});

export class FredAdapter implements FreeProviderAdapter {
  public readonly manifest: FreeProviderManifest = {
    providerId: 'fred_api',
    name: 'FRED (Federal Reserve Economic Data)',
    category: 'U.S. & Macroeconomic Time Series',
    protocol: 'REST',
    priority: 'P0',
    zeroCostClassification: 'VERIFIED_FREE_AUTHENTICATED',
    commercialUseApproved: true,
    commercialUseNotes: 'Public U.S. Fed macroeconomic series approved for deterministic display only; St. Louis Fed ToS prohibit persistent DB caching, third-party copyrighted series, and ANY AI/ML/LLM model training or AI prompt ingestion.',
    licenseTag: 'Federal Reserve / Deterministic Display Only (No AI / No Persistent Cache)',
    attributionRequired: true,
    attributionTemplate: 'Source: Federal Reserve Bank of St. Louis (FRED) — Deterministic Official Series',
    creditCardRequired: false,
    requiresKey: true,
    requiredEnvVars: ['FRED_API_KEY'],
    allowedDomains: ['api.stlouisfed.org'],
    docsUrl: 'https://fred.stlouisfed.org/docs/api/fred/',
    capabilities: ['series_observations', 'series_search'],
    mappedFeatures: ['UNDERSTAND', 'DECIDE'],
    ratePolicy: {
      maxPerSecond: 2,
      dailyLimit: 5000,
      monthlyLimit: 100000,
      cacheTtlSeconds: 0,
      negativeCacheTtlSeconds: 0,
      maxPayloadBytes: 256 * 1024,
      requestTimeoutMs: 10_000,
      sharedPublicCachePermitted: false,
    },
  };

  public readonly inputSchema = fredSchema;

  public isConfigured(): boolean {
    const k = (process.env.FRED_API_KEY || '').trim();
    return k.length > 8;
  }

  public async buildRequest(params: Record<string, any>, ctx: ProviderQueryContext) {
    const cap = params.capability || ctx.capability || 'series_observations';
    if (cap !== 'series_search') {
      const seriesId = String(params.seriesId || 'GDP').toUpperCase();
      if (RESTRICTED_COPYRIGHTED_SERIES.has(seriesId)) {
        throw new Error(`FRED series "${seriesId}" belongs to a third-party copyright holder and is excluded under commercial licensing guardrails.`);
      }
    }

    const apiKey = (process.env.FRED_API_KEY || '').trim();
    if (!apiKey) {
      throw new Error('FRED_API_KEY is required to query Federal Reserve Economic Data.');
    }

    if (cap === 'series_search') {
      const q = encodeURIComponent(String(params.query || params.seriesId || 'inflation'));
      return {
        url: `https://api.stlouisfed.org/fred/series/search?search_text=${q}&api_key=${encodeURIComponent(apiKey)}&file_type=json&limit=${params.limit || 8}`,
      };
    }

    const seriesId = String(params.seriesId || 'GDP').toUpperCase();
    return {
      url: `https://api.stlouisfed.org/fred/series/observations?series_id=${encodeURIComponent(seriesId)}&sort_order=desc&limit=${params.limit || 8}&api_key=${encodeURIComponent(apiKey)}&file_type=json`,
    };
  }

  public normalizeResponse(rawPayload: any, _requestUrl: string, ctx: ProviderQueryContext) {
    const cap = ctx.params.capability || ctx.capability || 'series_observations';
    const observations: UnifiedEvidenceObservation[] = [];

    if (cap === 'series_search' && Array.isArray(rawPayload?.seriess)) {
      for (const s of rawPayload.seriess.slice(0, 12)) {
        const sid = String(s.id || '').toUpperCase();
        const combinedMeta = `${sid} ${s.title || ''} ${s.notes || ''}`;
        if (RESTRICTED_COPYRIGHTED_SERIES.has(sid) || RESTRICTED_COPYRIGHT_TEXT_REGEX.test(combinedMeta)) continue;
        observations.push(
          buildObservation({
            manifest: this.manifest,
            ctx,
            sourceUrl: `https://fred.stlouisfed.org/series/${s.id}`,
            sourceTitle: `FRED Series: ${s.title} (${s.id})`,
            sourcePublicationDate: s.observation_end,
            entityIdentity: s.id,
            geographicScope: 'USA',
            category: 'Positioning',
            claim: `FRED ${s.id}: ${s.title} (${s.frequency_short || s.frequency}, units: ${s.units || 'Index'}, updated ${s.observation_end}).`,
            supportingText: String(s.notes || s.title || '').slice(0, 380),
            originalUnits: s.units || s.units_short || 'Index',
            confidenceBasis: 'OFFICIAL_STATISTICS',
            confidenceMethodology: 'Official FRED series directory search (third-party copyrighted notes filtered)',
          })
        );
      }
      return { observations, rawSummary: { count: observations.length } };
    }

    const obsList = Array.isArray(rawPayload?.observations) ? rawPayload.observations : [];
    const seriesId = String(ctx.params.seriesId || 'GDP').toUpperCase();
    if (RESTRICTED_COPYRIGHTED_SERIES.has(seriesId)) {
      return { observations: [], rawSummary: { seriesId, excluded: 'THIRD_PARTY_COPYRIGHT' } };
    }
    const unitLabel = String(rawPayload?.units || ctx.params.units || (seriesId.includes('CPI') ? 'Index 1982-1984=100' : seriesId === 'GDP' ? 'Billions of USD' : 'Reported Units'));
    for (const pt of obsList.slice(0, 6)) {
      if (!pt.value || pt.value === '.') continue;
      const valNum = Number(pt.value);
      observations.push(
        buildObservation({
          manifest: this.manifest,
          ctx,
          sourceUrl: `https://fred.stlouisfed.org/series/${seriesId}`,
          sourceTitle: `FRED Series ${seriesId} (${pt.date})`,
          sourcePublicationDate: pt.date,
          entityIdentity: seriesId,
          geographicScope: 'USA',
          category: 'Positioning',
          claim: `FRED ${seriesId} on ${pt.date}: ${pt.value} ${unitLabel}`,
          supportingText: `Official Federal Reserve Bank of St. Louis observation for series ${seriesId} dated ${pt.date} (${unitLabel}). Deterministic display only.`,
          numericalValue: Number.isFinite(valNum) ? valNum : undefined,
          originalUnits: unitLabel,
          dataFreshness: `Observation ${pt.date}`,
          confidenceBasis: 'OFFICIAL_STATISTICS',
          confidenceMethodology: 'Direct FRED series quantitative observation',
        })
      );
    }

    return { observations, rawSummary: { seriesId, count: observations.length } };
  }
}

export const fredAdapter = new FredAdapter();
