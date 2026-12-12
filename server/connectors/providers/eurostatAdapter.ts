import { z } from 'zod';
import {
  FreeProviderAdapter,
  FreeProviderManifest,
  ProviderQueryContext,
  UnifiedEvidenceObservation,
} from '../gateway/types';
import { buildObservation } from './evidenceHelper';

const eurostatSchema = z.object({
  capability: z.enum(['dataset_indicator']).default('dataset_indicator'),
  dataset: z.string().trim().min(3).max(60).default('isoc_sk_dskl_i21'),
  geo: z.string().trim().min(2).max(10).default('DE'),
  lastTimePeriod: z.number().int().min(1).max(6).default(2),
});

export class EurostatAdapter implements FreeProviderAdapter {
  public readonly manifest: FreeProviderManifest = {
    providerId: 'eurostat_api',
    name: 'Eurostat Official EU Statistics API',
    category: 'European Economic & Digital Adoption Indicators',
    protocol: 'SDMX',
    priority: 'P1',
    zeroCostClassification: 'VERIFIED_FREE_PUBLIC',
    commercialUseApproved: true,
    commercialUseNotes:
      'Public European Commission Dissemination API under EC Reuse Notice (commercial use permitted with source attribution, <= 3 RPS).',
    licenseTag: 'European Commission Reuse Notice (Attribution)',
    attributionRequired: true,
    attributionTemplate: 'Source: Eurostat (European Commission Official Statistics)',
    creditCardRequired: false,
    requiresKey: false,
    requiredEnvVars: [],
    allowedDomains: ['ec.europa.eu'],
    docsUrl: 'https://wikis.ec.europa.eu/display/EUROSTATHELP/API+Statistics',
    capabilities: ['dataset_indicator'],
    mappedFeatures: ['UNDERSTAND', 'DECIDE'],
    ratePolicy: {
      maxPerSecond: 2,
      dailyLimit: 3000,
      monthlyLimit: 60000,
      cacheTtlSeconds: 24 * 3600,
      maxPayloadBytes: 1024 * 1024,
      requestTimeoutMs: 12_000,
      sharedPublicCachePermitted: true,
    },
  };

  public readonly inputSchema = eurostatSchema;

  public isConfigured(): boolean {
    return true;
  }

  public async buildRequest(params: Record<string, any>) {
    const dataset = encodeURIComponent(String(params.dataset || 'isoc_sk_dskl_i21'));
    const geo = encodeURIComponent(String(params.geo || 'DE').toUpperCase());
    const last = Math.min(6, Math.max(1, Number(params.lastTimePeriod || 2)));
    return {
      url: `https://ec.europa.eu/eurostat/api/dissemination/statistics/1.0/data/${dataset}?lang=EN&lastTimePeriod=${last}&geo=${geo}`,
      headers: {
        Accept: 'application/json',
      },
    };
  }

  public normalizeResponse(rawPayload: any, requestUrl: string, ctx: ProviderQueryContext) {
    const dataset = String(ctx.params.dataset || 'isoc_sk_dskl_i21');
    const geo = String(ctx.params.geo || 'DE').toUpperCase();
    const label = String(rawPayload?.label || `Eurostat Dataset ${dataset}`);
    const updated = typeof rawPayload?.updated === 'string' ? rawPayload.updated.slice(0, 10) : undefined;
    const values = rawPayload?.value && typeof rawPayload.value === 'object' ? rawPayload.value : {};
    const entries = Object.entries(values).filter(([, v]) => typeof v === 'number');
    const timeCategories = rawPayload?.dimension?.time?.category?.label || {};
    const timeKeys = Object.values(timeCategories).map((x) => String(x));
    const observations: UnifiedEvidenceObservation[] = [];

    if (entries.length > 0) {
      const sampleNums = entries.slice(0, 4).map(([, v]) => Number(v));
      const latestVal = sampleNums[sampleNums.length - 1];
      observations.push(
        buildObservation({
          manifest: this.manifest,
          ctx,
          sourceUrl: `https://ec.europa.eu/eurostat/databrowser/view/${encodeURIComponent(dataset)}/default/table?lang=en`,
          sourceTitle: `${label} (${geo})`,
          sourcePublicationDate: updated,
          entityIdentity: geo,
          category: 'Positioning',
          confidence: 'HIGH',
          claim: `Eurostat "${label}" (${geo}) reports ${entries.length} official observation point(s); latest sampled value = ${latestVal}.`,
          supportingText: `Time periods: [${timeKeys.slice(-3).join(', ') || 'latest'}] · Query: ${requestUrl}`,
          numericalValue: latestVal,
          originalUnits: 'eurostat_unit',
          dataFreshness: updated || 'Latest EU statistical release',
          confidenceBasis: 'OFFICIAL_STATISTICS',
          confidenceMethodology: 'Eurostat JSON-stat 2.0 Dissemination API',
        })
      );
    }

    return {
      observations,
      rawSummary: {
        dataset,
        geo,
        observationPoints: entries.length,
        updated,
      },
    };
  }
}

export const eurostatAdapter = new EurostatAdapter();
