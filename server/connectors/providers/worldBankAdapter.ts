import { z } from 'zod';
import { FreeProviderAdapter, FreeProviderManifest, ProviderQueryContext, UnifiedEvidenceObservation } from '../gateway/types';
import { buildObservation } from './evidenceHelper';

export const WORLD_BANK_INDICATORS = {
  GDP_USD: 'NY.GDP.MKTP.CD',
  POPULATION: 'SP.POP.TOTL',
  GDP_PER_CAPITA_USD: 'NY.GDP.PCAP.CD',
  GDP_GROWTH_PCT: 'NY.GDP.MKTP.KD.ZG',
  INTERNET_PENETRATION_PCT: 'IT.NET.USER.ZS',
  INFLATION_CPI_PCT: 'FP.CPI.TOTL.ZG',
} as const;

const worldBankSchema = z.object({
  capability: z.enum(['macro_indicator', 'country_discovery', 'indicator_discovery']).default('macro_indicator'),
  countryCode: z.string().trim().min(2).max(10).default('USA'),
  indicator: z.string().trim().min(3).max(60).default(WORLD_BANK_INDICATORS.GDP_USD),
  searchQuery: z.string().trim().max(120).optional(),
  mrv: z.number().int().min(1).max(20).default(5),
});

export class WorldBankAdapter implements FreeProviderAdapter {
  public readonly manifest: FreeProviderManifest = {
    providerId: 'world_bank_api',
    name: 'World Bank Indicators API v2',
    category: 'Macroeconomic & Geographic Intelligence',
    protocol: 'REST',
    priority: 'P0',
    zeroCostClassification: 'VERIFIED_FREE_PUBLIC',
    commercialUseApproved: true,
    commercialUseNotes: 'CC BY 4.0 open international statistics with World Bank attribution.',
    licenseTag: 'CC BY 4.0',
    attributionRequired: true,
    attributionTemplate: 'Source: World Bank Open Data Indicators API v2 (CC BY 4.0)',
    creditCardRequired: false,
    requiresKey: false,
    requiredEnvVars: [],
    allowedDomains: ['api.worldbank.org'],
    docsUrl: 'https://datahelpdesk.worldbank.org/knowledgebase/topics/125589',
    capabilities: ['macro_indicator', 'country_discovery', 'indicator_discovery'],
    mappedFeatures: ['UNDERSTAND', 'DECIDE'],
    ratePolicy: {
      maxPerSecond: 5,
      dailyLimit: 5000,
      monthlyLimit: 100000,
      cacheTtlSeconds: 7 * 24 * 3600,
      maxPayloadBytes: 512 * 1024,
      requestTimeoutMs: 10_000,
      sharedPublicCachePermitted: true,
    },
  };

  public readonly inputSchema = worldBankSchema;

  public isConfigured(): boolean {
    return true;
  }

  public async buildRequest(params: Record<string, any>, ctx: ProviderQueryContext) {
    const cap = params.capability || ctx.capability || 'macro_indicator';
    if (cap === 'country_discovery') {
      return {
        url: `https://api.worldbank.org/v2/country?format=json&per_page=320`,
      };
    }
    if (cap === 'indicator_discovery') {
      return {
        url: `https://api.worldbank.org/v2/indicator?format=json&per_page=500&source=2`,
      };
    }
    const cc = encodeURIComponent(String(params.countryCode || 'USA').toUpperCase());
    const ind = encodeURIComponent(String(params.indicator || WORLD_BANK_INDICATORS.GDP_USD));
    const mrv = Number(params.mrv || 5);
    const currentYear = new Date().getUTCFullYear();
    const startYear = Math.max(2000, currentYear - Math.max(8, mrv + 5));
    const perPage = Math.min(25, Math.max(mrv * 2, 10));
    return {
      // Bounded date window + per_page avoids World Bank API v2's slow 65-year reverse mrv scan
      url: `https://api.worldbank.org/v2/country/${cc}/indicator/${ind}?format=json&date=${startYear}:${currentYear}&per_page=${perPage}`,
    };
  }

  public normalizeResponse(rawPayload: any, requestUrl: string, ctx: ProviderQueryContext) {
    const cap = ctx.params.capability || ctx.capability || 'macro_indicator';
    const observations: UnifiedEvidenceObservation[] = [];

    if (Array.isArray(rawPayload) && rawPayload[0]?.message) {
      return {
        observations,
        rawSummary: { upstreamError: rawPayload[0].message },
      };
    }
    if (!Array.isArray(rawPayload) || rawPayload.length < 2 || !Array.isArray(rawPayload[1])) {
      return { observations, rawSummary: { empty: true, rawType: typeof rawPayload } };
    }

    const rows = rawPayload[1] as any[];

    if (cap === 'country_discovery') {
      const q = String(ctx.params.searchQuery || '').toLowerCase();
      const filtered = rows
        .filter((r) => r && r.region?.value !== 'Aggregates')
        .filter((r) => !q || String(r.name || '').toLowerCase().includes(q) || String(r.id || '').toLowerCase() === q)
        .slice(0, 12);

      for (const c of filtered) {
        observations.push(
          buildObservation({
            manifest: this.manifest,
            ctx,
            sourceUrl: `https://data.worldbank.org/country/${c.id}`,
            sourceTitle: `World Bank Country Profile: ${c.name} (${c.id})`,
            entityIdentity: c.name,
            geographicScope: c.id,
            category: 'Audience',
            claim: `${c.name} (${c.id}): Region ${c.region?.value || 'N/A'}, Income Group ${c.incomeLevel?.value || 'N/A'}, Capital ${c.capitalCity || 'N/A'}.`,
            supportingText: JSON.stringify({
              iso2: c.iso2Code,
              iso3: c.id,
              region: c.region?.value,
              incomeLevel: c.incomeLevel?.value,
            }),
            confidenceBasis: 'OFFICIAL_STATISTICS',
            confidenceMethodology: 'Direct World Bank country metadata catalog',
          })
        );
      }
      return { observations, rawSummary: { count: filtered.length, requestUrl } };
    }

    if (cap === 'indicator_discovery') {
      const q = String(ctx.params.searchQuery || '').toLowerCase();
      const filtered = rows
        .filter((r) => !q || String(r.name || '').toLowerCase().includes(q) || String(r.id || '').toLowerCase().includes(q))
        .slice(0, 12);
      for (const ind of filtered) {
        observations.push(
          buildObservation({
            manifest: this.manifest,
            ctx,
            sourceUrl: `https://data.worldbank.org/indicator/${ind.id}`,
            sourceTitle: `World Bank Indicator: ${ind.name} (${ind.id})`,
            entityIdentity: ind.id,
            category: 'Product',
            claim: `${ind.name} [${ind.id}] — ${String(ind.sourceNote || '').slice(0, 220)}`,
            supportingText: String(ind.sourceNote || ind.name || '').slice(0, 500),
            confidenceBasis: 'OFFICIAL_STATISTICS',
            confidenceMethodology: 'World Bank WDI indicator definition catalog',
          })
        );
      }
      return { observations, rawSummary: { count: filtered.length } };
    }

    // macro_indicator series
    const validPoints = rows.filter((r) => r && r.value !== null && r.value !== undefined);
    const latest = validPoints[0];
    const indCode = String(ctx.params.indicator || '');
    const unitLabel =
      indCode.includes('.ZS') || indCode.includes('.ZG')
        ? '%'
        : indCode.includes('.CD') || indCode.includes('.KD') || indCode.includes('.CN')
          ? 'USD'
          : indCode.includes('.PP')
            ? 'Intl$'
            : indCode === 'SP.POP.TOTL'
              ? 'People'
              : 'Index/Units';

    for (const pt of validPoints.slice(0, 6)) {
      const valNum = Number(pt.value);
      const formattedVal =
        unitLabel === 'USD'
          ? `$${valNum >= 1e12 ? `${(valNum / 1e12).toFixed(2)}T` : valNum >= 1e9 ? `${(valNum / 1e9).toFixed(2)}B` : valNum.toLocaleString('en-US')}`
          : unitLabel === '%'
            ? `${valNum.toFixed(2)}%`
            : valNum.toLocaleString('en-US');

      observations.push(
        buildObservation({
          manifest: this.manifest,
          ctx,
          sourceUrl: `https://data.worldbank.org/indicator/${pt.indicator?.id}?locations=${pt.countryiso3code || ctx.params.countryCode}`,
          sourceTitle: `World Bank: ${pt.country?.value || ctx.params.countryCode} — ${pt.indicator?.value || pt.indicator?.id}`,
          sourcePublicationDate: String(pt.date),
          entityIdentity: pt.country?.value || ctx.params.countryCode,
          geographicScope: pt.countryiso3code || pt.country?.id || ctx.params.countryCode,
          category: 'Positioning',
          claim: `${pt.country?.value || ctx.params.countryCode} ${pt.indicator?.value || ctx.params.indicator} (${pt.date}): ${formattedVal}`,
          supportingText: `World Bank official series ${pt.indicator?.id} for ${pt.country?.value} in year ${pt.date} reported raw value ${pt.value} (${unitLabel}).`,
          numericalValue: Number.isFinite(valNum) ? valNum : undefined,
          originalUnits: unitLabel,
          originalCurrency: unitLabel === 'USD' ? 'USD' : undefined,
          normalizedValue: formattedVal,
          dataFreshness: `Year ${pt.date} (Official WDI)`,
          confidenceBasis: 'OFFICIAL_STATISTICS',
          confidenceMethodology: 'Direct World Bank Indicators v2 quantitative observation (no LLM estimation)',
        })
      );
    }

    return {
      observations,
      rawSummary: {
        indicatorId: ctx.params.indicator,
        countryCode: ctx.params.countryCode,
        latestYear: latest?.date,
        latestValue: latest?.value,
        seriesLength: validPoints.length,
      },
    };
  }
}

export const worldBankAdapter = new WorldBankAdapter();
