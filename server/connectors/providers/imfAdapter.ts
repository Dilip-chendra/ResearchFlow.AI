import { z } from 'zod';
import {
  FreeProviderAdapter,
  FreeProviderManifest,
  ProviderQueryContext,
  UnifiedEvidenceObservation,
} from '../gateway/types';
import { buildObservation } from './evidenceHelper';

const imfSchema = z.object({
  capability: z.enum(['weo_indicator']).default('weo_indicator'),
  indicator: z.string().trim().min(2).max(40).default('NGDP_RPCH'),
  countries: z.array(z.string().trim().length(3)).min(1).max(6).default(['USA', 'IND', 'DEU']),
  startYear: z.number().int().min(2000).max(2035).default(2022),
  endYear: z.number().int().min(2000).max(2035).default(2026),
});

const INDICATOR_LABELS: Record<string, { label: string; units: string }> = {
  NGDP_RPCH: { label: 'Real GDP Growth (Annual % Change)', units: '%' },
  NGDPD: { label: 'Nominal GDP (Billions USD)', units: 'USD_BILLIONS' },
  PCPIPCH: { label: 'Inflation Rate (Average Consumer Prices %)', units: '%' },
};

export class ImfAdapter implements FreeProviderAdapter {
  public readonly manifest: FreeProviderManifest = {
    providerId: 'imf_sdmx_api',
    name: 'IMF World Economic Outlook (DataMapper API)',
    category: 'International Macroeconomic & Growth Forecasts',
    protocol: 'SDMX',
    priority: 'P1',
    zeroCostClassification: 'VERIFIED_FREE_PUBLIC',
    commercialUseApproved: true,
    commercialUseNotes:
      'Public IMF DataMapper World Economic Outlook API (<= 10 req / 5s). Attribution required; projections must remain distinct from company metrics.',
    licenseTag: 'IMF Terms of Use (Public Attribution)',
    attributionRequired: true,
    attributionTemplate: 'Source: International Monetary Fund (IMF) World Economic Outlook DataMapper API',
    creditCardRequired: false,
    requiresKey: false,
    requiredEnvVars: [],
    allowedDomains: ['www.imf.org'],
    docsUrl: 'https://www.imf.org/external/datamapper/api/help',
    capabilities: ['weo_indicator'],
    mappedFeatures: ['UNDERSTAND', 'DECIDE'],
    ratePolicy: {
      maxPerSecond: 2,
      dailyLimit: 3000,
      monthlyLimit: 50000,
      cacheTtlSeconds: 24 * 3600,
      maxPayloadBytes: 2 * 1024 * 1024,
      requestTimeoutMs: 12_000,
      sharedPublicCachePermitted: true,
    },
  };

  public readonly inputSchema = imfSchema;

  public isConfigured(): boolean {
    return true;
  }

  public async buildRequest(params: Record<string, any>) {
    const indicator = encodeURIComponent(String(params.indicator || 'NGDP_RPCH').toUpperCase());
    return {
      url: `https://www.imf.org/external/datamapper/api/v1/${indicator}`,
      headers: {
        Accept: 'application/json',
      },
    };
  }

  public normalizeResponse(rawPayload: any, _requestUrl: string, ctx: ProviderQueryContext) {
    const indicator = String(ctx.params.indicator || 'NGDP_RPCH').toUpperCase();
    const meta = INDICATOR_LABELS[indicator] || { label: `IMF Indicator ${indicator}`, units: 'value' };
    const countries: string[] = Array.isArray(ctx.params.countries)
      ? ctx.params.countries.map((c: string) => c.toUpperCase())
      : ['USA', 'IND'];
    const startYear = Number(ctx.params.startYear || 2022);
    const endYear = Number(ctx.params.endYear || 2026);

    const seriesByCountry = rawPayload?.values?.[indicator] || {};
    const observations: UnifiedEvidenceObservation[] = [];

    for (const country of countries) {
      const yearMap = seriesByCountry?.[country];
      if (!yearMap || typeof yearMap !== 'object') continue;
      const matchingYears = Object.keys(yearMap)
        .filter((y) => {
          const n = Number(y);
          return Number.isFinite(n) && n >= startYear && n <= endYear && typeof yearMap[y] === 'number';
        })
        .sort((a, b) => Number(b) - Number(a));

      if (matchingYears.length === 0) continue;
      const latestYear = matchingYears[0];
      const latestVal = Number(yearMap[latestYear]);
      const seriesSummary = matchingYears
        .slice(0, 5)
        .map((y) => `${y}: ${yearMap[y]}${meta.units === '%' ? '%' : ''}`)
        .join(', ');

      observations.push(
        buildObservation({
          manifest: this.manifest,
          ctx,
          sourceUrl: `https://www.imf.org/external/datamapper/${indicator}/ADVEC/${country}`,
          sourceTitle: `IMF WEO ${meta.label} (${country})`,
          sourcePublicationDate: `${latestYear}-01-01`,
          entityIdentity: country,
          category: 'Positioning',
          confidence: 'HIGH',
          claim: `IMF WEO ${meta.label} for ${country} in ${latestYear}: ${latestVal}${meta.units === '%' ? '%' : ` ${meta.units}`}.`,
          supportingText: `Series window (${country}): ${seriesSummary}`,
          numericalValue: latestVal,
          originalUnits: meta.units,
          dataFreshness: `WEO ${latestYear}`,
          confidenceBasis: 'OFFICIAL_STATISTICS',
          confidenceMethodology: 'IMF DataMapper WEO official statistical API (zero LLM inference)',
        })
      );
    }

    return {
      observations,
      rawSummary: {
        indicator,
        countriesMatched: observations.map((o) => o.entityIdentity),
      },
    };
  }
}

export const imfAdapter = new ImfAdapter();
